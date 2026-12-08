// The reimbursable expenses bill: making it, filling it, the PDF and who may see it. Run with: npm test
require('dotenv').config();
const app = require('../src/app');
const prisma = require('../src/db');
const { createUser, makeRole } = require('./helpers/users');
const { buildReimbursablePdf } = require('../src/lib/reimbursablePdf');
const { FIXED_LABELS, WORK_LABELS } = require('../src/lib/reimbursable');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'RBTEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'rbtest' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'RB ' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'RB ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'RB ' } } });
  await prisma.shipmentType.deleteMany({ where: { name: { startsWith: 'RB ' } } });
}

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, type, data: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  const owner = await prisma.role.findUnique({ where: { name: 'Owner' } });
  const viewerRole = await makeRole('RB Viewer', ['jobs.view']);
  const sellerRole = await makeRole('RB Seller', ['jobs.view', 'money.selling']);
  const billingRole = await makeRole('RB Billing', ['jobs.view', 'jobs.status', 'money.selling']);
  await createUser({ name: 'RB Owner', email: 'rbtest.owner@massgroup.local', roleId: owner.id });
  await createUser({ name: 'RB Viewer', email: 'rbtest.viewer@massgroup.local', roleId: viewerRole.id });
  await createUser({ name: 'RB Seller', email: 'rbtest.seller@massgroup.local', roleId: sellerRole.id });
  await createUser({ name: 'RB Billing', email: 'rbtest.billing@massgroup.local', roleId: billingRole.id });
  const O = await login('rbtest.owner@massgroup.local');
  const V = await login('rbtest.viewer@massgroup.local');
  const S = await login('rbtest.seller@massgroup.local');
  const B = await login('rbtest.billing@massgroup.local');

  const liner = await prisma.liner.create({ data: { name: 'RB Liner' } });
  const party = await prisma.party.create({ data: { name: 'RB Party' } });
  const st = await prisma.shipmentType.create({ data: { name: 'RB Plain' } });
  const china = await prisma.port.findFirst({ where: { name: 'Shanghai' } });
  const india = await prisma.port.findFirst({ where: { name: 'Kolkata', type: 'INDIA_ARRIVAL' } });
  const job = (extra) => prisma.job.create({
    data: { billNumber: 'RBTEST-1', partyId: party.id, linerId: liner.id, shipmentTypeId: st.id, containerSize: '40 ft', quantity: 1, departurePortId: china.id, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: 'RAIL', status: 'BILLED', mblNo: 'MBL123', jobNo: '971', docReceivedDate: new Date('2026-11-12T00:00:00+05:45'), ...extra },
  });
  const billed = await job();
  const early = await job({ billNumber: 'RBTEST-2', status: 'AT_BIRGUNJ' });
  const url = (j) => `/jobs/${j.id}/reimbursable`;

  let r = await call('GET', url(billed));
  check('it needs a login', r.status === 401);
  r = await call('GET', url(billed), null, V);
  check('someone who cannot see prices is refused', r.status === 403);
  r = await call('GET', url(billed), null, S);
  check('someone who sees selling prices can look', r.status === 200 && r.data.exists === false && r.data.ready === true);
  r = await call('GET', url(early), null, O);
  check('a shipment that is not billed yet is not ready', r.data.exists === false && r.data.ready === false);
  r = await call('POST', url(early), null, O);
  check('and no bill can be made for it', r.status === 400);
  r = await call('POST', url(billed), null, S);
  check('someone who can only look cannot make one', r.status === 403);

  r = await call('POST', url(billed), null, B);
  const bill = r.data;
  check('the bill is made, with all twelve rows', r.status === 201 && bill.items.length === 12);
  check('the ten fixed particulars are filled in', FIXED_LABELS.every((l, i) => bill.items[i].label === l) && bill.items[10].label === '' && bill.items[11].label === '');
  check('the B/L number and job number come from the shipment', bill.blNo === 'MBL123' && bill.jobNo === '971');
  check('the date starts as today and doc received comes from the shipment', /^\d{4}-\d{2}-\d{2}$/.test(bill.billDate) && bill.workDetails.docReceived === '2026-11-12');
  check('there are three steamer bill boxes and every work detail box', bill.steamerBills.length === 3 && Object.keys(WORK_LABELS).every((k) => k in bill.workDetails));
  check('no amounts yet, so the total is 0 with no words', bill.items.every((i) => i.amount === null) && bill.total === 0 && bill.totalWords === '');
  r = await call('POST', url(billed), null, O);
  check('a second bill for the same shipment is refused', r.status === 400);

  const edit = { ...bill };
  edit.items = bill.items.map((i, k) => (k === 0 ? { ...i, amount: 1500.5 } : k === 3 ? { ...i, amount: 20000 } : k === 10 ? { label: 'Crane', amount: 99.5 } : i));
  edit.steamerBills = ['SA-1001', '', ''];
  edit.workDetails = { ...bill.workDetails, vesselArrived: '2026-11-20', remarks: 'All fine' };
  edit.billAttached = true;
  r = await call('PUT', url(billed), edit, B);
  check('the details are saved', r.status === 200 && r.data.items[0].amount === 1500.5 && r.data.items[10].label === 'Crane' && r.data.steamerBills[0] === 'SA-1001' && r.data.billAttached === true && r.data.workDetails.remarks === 'All fine');
  check('the total is worked out from the rows', r.data.total === 21600);
  check('and the amount in words with it', r.data.totalWords.startsWith('TWENTY ONE THOUSAND SIX HUNDRED'));
  const stored = await prisma.reimbursableBill.findUnique({ where: { jobId: billed.id } });
  check('the total is not stored anywhere', !('total' in stored) && !JSON.stringify(stored).includes('21600'));
  r = await call('PUT', url(billed), { ...edit, items: edit.items.slice(0, 5) }, B);
  check('the wrong number of rows is refused', r.status === 400);
  r = await call('PUT', url(billed), { ...edit, items: edit.items.map((i, k) => (k === 1 ? { ...i, amount: -5 } : i)) }, B);
  check('a negative amount is refused', r.status === 400);
  r = await call('PUT', url(billed), { ...edit, billDate: 'tomorrow' }, B);
  check('a bad date is refused', r.status === 400);
  r = await call('PUT', url(billed), edit, S);
  check('someone who can only look cannot save', r.status === 403);

  r = await call('GET', `${url(billed)}.pdf`, null, S);
  check('the PDF downloads for someone who sees prices', r.status === 200 && r.type.includes('pdf') && r.data.subarray(0, 5).toString() === '%PDF-');
  r = await call('GET', `${url(billed)}.pdf`, null, V);
  check('but not for someone who cannot', r.status === 403);
  const full = (await call('GET', url(billed), null, B)).data;
  const pdf = await buildReimbursablePdf({ company: { name: 'Mass Nepal Logistics Pvt Ltd' }, workLabels: WORK_LABELS, ...full });
  check('the PDF is one A4 page', (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length === 1);
  const log = await prisma.auditLog.findMany({ where: { entity: 'ReimbursableBill' } });
  check('making and changing it are in the audit log', log.some((l) => l.action === 'create') && log.some((l) => l.action === 'update'));
  check('the PDF download is logged', (await prisma.auditLog.count({ where: { action: 'reimbursable_download' } })) > 0);

  r = await call('DELETE', url(billed), null, S);
  check('someone who can only look cannot remove it', r.status === 403);
  r = await call('DELETE', url(billed), null, B);
  check('it can be removed', r.status === 200);
  r = await call('GET', `${url(billed)}.pdf`, null, B);
  check('and the PDF is gone with it', r.status === 404);
  r = await call('POST', url(billed), null, B);
  check('a new one can be made after', r.status === 201);

  await cleanup();
  server.close();
  await prisma.$disconnect();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => { console.error(err); await cleanup().catch(() => {}); process.exit(1); });
