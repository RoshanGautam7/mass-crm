// Module 7 check: reports and the dashboard. Run with: npm test
require('dotenv').config();
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const { createUser, giveAccess, makeRole } = require('./helpers/users');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'M7TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm7test' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M7 ' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'M7 ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M7 ' } } });
}

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  async function makeUser(tag, roleName, keys) {
    const role = keys
      ? await prisma.role.create({ data: { name: roleName, permissions: { create: (await prisma.permission.findMany({ where: { key: { in: keys } } })).map((p) => ({ permissionId: p.id })) } } })
      : await prisma.role.findUnique({ where: { name: roleName } });
    const user = await createUser({ name: `M7 ${tag}`, email: `m7test.${tag}@massgroup.local`, password: 'Passw0rd!x', roleId: role.id });
    return { id: user.id, token: await login(user.email) };
  }

  const owner = await makeUser('owner', 'Owner');
  const reception = await makeUser('rec', 'Reception');
  const reportsOnly = await makeUser('reports', 'M7 Reports', ['reports.view']);
  const reportsSelling = await makeUser('selling', 'M7 Selling', ['reports.view', 'money.selling']);
  const O = owner.token;

  // Known shipments, all in March 2019 so nothing else in the database is counted
  const [p1, p2] = await Promise.all(['M7 Party One', 'M7 Party Two'].map((name) => prisma.party.create({ data: { name } })));
  const [l1, l2] = await Promise.all(['M7 Liner One', 'M7 Liner Two'].map((name) => prisma.liner.create({ data: { name } })));
  const st = await prisma.shipmentType.findFirst({ where: { name: 'TT' } });
  const china = await prisma.port.findFirst({ where: { name: 'Shanghai' } });
  const india = await prisma.port.findFirst({ where: { name: 'Kolkata', type: 'INDIA_ARRIVAL' } });
  async function mkJob(billNumber, party, liner, createdAt, money, extra = {}, mode = 'RAIL') {
    const job = await prisma.job.create({
      data: { billNumber, partyId: party.id, linerId: liner.id, shipmentTypeId: st.id, containerSize: '40 ft', quantity: 1, departurePortId: china.id, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: mode, createdAt, ...extra },
    });
    if (money) await prisma.jobMoney.create({ data: { jobId: job.id, ...money } });
    return job;
  }
  await mkJob('M7TEST-A', p1, l1, new Date('2019-03-10T06:00:00Z'), { costPrice: 1000, sellingPrice: 1200 });
  await mkJob('M7TEST-B', p1, l2, new Date('2019-03-15T06:00:00Z'), { costPrice: 1000, sellingPrice: 1500, roadCost: 100, roadSelling: 150, customsByUs: true, customsCost: 300, customsMgmtFee: 20 }, {}, 'ROAD');
  const c = await mkJob('M7TEST-C', p2, l1, new Date('2019-03-20T06:00:00Z'), { costPrice: 500, sellingPrice: 600 });
  await prisma.jobExtraCharge.create({ data: { jobId: c.id, stage: 'INDIA_PORT', label: 'Detention', cost: 50, sellingPrice: 80 } });
  await mkJob('M7TEST-D', p2, l2, new Date('2019-04-02T06:00:00Z'), { costPrice: 9000, sellingPrice: 9999 });

  // The numbers, worked by hand
  const range = '?from=2019-03-01&to=2019-03-31';
  let r = await call('GET', `/reports${range}`, null, O);
  check('totals for the range: 3 shipments, bill 3850, profit 900', r.status === 200 && r.data.totals.shipments === 3 && r.data.totals.finalBill === 3850 && r.data.totals.profit === 900, JSON.stringify(r.data.totals));
  const party1 = r.data.perParty.find((p) => p.name === 'M7 Party One');
  const party2 = r.data.perParty.find((p) => p.name === 'M7 Party Two');
  check('profit per party', party1.shipments === 2 && party1.finalBill === 3170 && party1.profit === 770 && party2.shipments === 1 && party2.profit === 130, JSON.stringify(r.data.perParty));
  const liner1 = r.data.perLiner.find((l) => l.name === 'M7 Liner One');
  const liner2 = r.data.perLiner.find((l) => l.name === 'M7 Liner Two');
  check('shipments per liner', liner1.shipments === 2 && liner2.shipments === 1);
  check('a shipment outside the range is left out', !JSON.stringify(r.data).includes('9999'));
  r = await call('GET', '/reports?from=2019-03-15&to=2019-03-15', null, O);
  check('a single day range includes that whole day', r.data.totals.shipments === 1);
  r = await call('GET', '/reports?from=2019-04-01&to=2019-03-01', null, O);
  check('end before start refused', r.status === 400);
  r = await call('GET', '/reports?from=banana', null, O);
  check('a bad date refused', r.status === 400);
  r = await call('GET', '/reports', null, O);
  check('with no dates it uses this month', r.status === 200 && r.data.from.endsWith('-01'));

  // Who sees what
  r = await call('GET', `/reports${range}`, null, reception.token);
  check('reception cannot open reports', r.status === 403);
  r = await call('GET', `/reports${range}`, null, reportsOnly.token);
  check('reports without prices: counts only, no money anywhere', r.status === 200 && r.data.totals.shipments === 3 && !/finalBill|profit/.test(JSON.stringify(r.data)));
  r = await call('GET', `/reports${range}`, null, reportsSelling.token);
  check('selling only: sees the bill totals but never profit', r.data.totals.finalBill === 3850 && r.data.perParty[0].finalBill !== undefined && !/profit/.test(JSON.stringify(r.data)));

  // Billing deadlines
  const day = 86400000;
  await mkJob('M7TEST-E', p1, l1, new Date(), null, { status: 'AT_BIRGUNJ', atBirgunjDate: new Date(Date.now() - 12 * day) });
  await mkJob('M7TEST-F', p1, l1, new Date(), null, { status: 'AT_BIRGUNJ', atBirgunjDate: new Date(Date.now() - 1 * day) });
  await mkJob('M7TEST-G', p1, l1, new Date(), null, { status: 'AT_BIRGUNJ', atBirgunjDate: new Date(Date.now() - 16 * day) });
  r = await call('GET', `/reports${range}`, null, O);
  const names = r.data.billing.map((b) => b.billNumber);
  check('jobs close to or past the deadline are listed', names.includes('M7TEST-E') && names.includes('M7TEST-G') && !names.includes('M7TEST-F'));
  const g = r.data.billing.find((b) => b.billNumber === 'M7TEST-G');
  check('the most urgent comes first, overdue ones show negative days', r.data.billing.findIndex((b) => b.billNumber === 'M7TEST-G') < r.data.billing.findIndex((b) => b.billNumber === 'M7TEST-E') && g.billingWindow.daysLeft < 0);

  // Temporary access cutoff
  const reportsRole = await makeRole('M7 Reports viewer', ['reports.view']);
  const today = new Date(Date.now() + 5.75 * 3600000).toISOString().slice(0, 10);
  const temp = await makeUser('temp', 'Reception');
  await giveAccess(temp.id, reportsRole.id, new Date(`${today}T00:00:00.000+05:45`), new Date(Date.now() + day));
  r = await call('GET', `/reports${range}`, null, temp.token);
  check('temporary access hides older shipments from reports', r.status === 200 && r.data.totals.shipments === 0);

  // Dashboard
  r = await call('GET', '/dashboard', null, reception.token);
  check('reception gets counts, dates and follow ups', r.status === 200 && r.data.statusCounts && Array.isArray(r.data.upcoming) && Array.isArray(r.data.billing) && typeof r.data.followUps === 'number');
  check('and the dashboard has no money for reception', r.data.thisMonth.shipments >= 3 && !/finalBill|profit|sellingPrice|costPrice/.test(JSON.stringify(r.data)));
  r = await call('GET', '/dashboard', null, O);
  check('the owner sees this month\'s bill and profit', typeof r.data.thisMonth.finalBill === 'number' && typeof r.data.thisMonth.profit === 'number');
  r = await call('GET', '/dashboard', null, reportsOnly.token);
  check('someone with neither shipments nor reminders gets an empty dashboard', r.status === 200 && Object.keys(r.data).length === 0);
  const counts = (await call('GET', '/dashboard', null, O)).data.statusCounts;
  check('status counts include the Birgunj shipments', counts.AT_BIRGUNJ >= 3);

  await cleanup();
  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
