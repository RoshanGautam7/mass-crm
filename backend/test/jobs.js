// Module 4 check: jobs, money, statuses and the final bill. Run with: npm test
require('dotenv').config();
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const { createUser, giveAccess, makeRole } = require('./helpers/users');
const { computeBill } = require('../src/lib/jobBill');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'M4TEST' } } });
  await prisma.shipmentType.deleteMany({ where: { name: { startsWith: 'M4 ' } } });
  await prisma.documentType.deleteMany({ where: { name: { startsWith: 'M4 ' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm4test' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M4 ' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'M4 ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M4 ' } } });
}

async function main() {
  await cleanup();

  // The formulas from PLAN.md, worked by hand.
  const rail = computeBill({ transportMode: 'RAIL', money: { costPrice: 1000, sellingPrice: 1200, roadCost: 99, roadSelling: 99 }, extraCharges: [] });
  check('rail: bill is just the base selling price', rail.finalBill === 1200 && rail.profit === 200 && rail.lines.length === 1);
  const full = computeBill({
    transportMode: 'ROAD',
    money: { costPrice: 1000, sellingPrice: 1200, roadCost: 100, roadSelling: 150, customsByUs: true, customsCost: 300, customsMgmtFee: 20 },
    extraCharges: [{ id: 1, stage: 'INDIA_PORT', label: 'Detention', cost: 50, sellingPrice: 70 }, { id: 2, stage: 'BIRGUNJ', label: 'Crane', cost: 10, sellingPrice: 10 }],
  });
  check('final bill adds base, road, customs plus fee and extras', full.finalBill === 1200 + 150 + 320 + 70 + 10);
  check('profit is the bill minus every cost', full.profit === full.finalBill - (1000 + 100 + 300 + 50 + 10) && full.profit === 290);
  check('margin per line is selling minus cost', full.lines.find((l) => l.key === 'customs').margin === 20 && full.lines[0].marginPercent === 16.67);
  const customerHandles = computeBill({ transportMode: 'RAIL', money: { costPrice: 10, sellingPrice: 20, customsByUs: false, customsCost: 500, customsMgmtFee: 5 }, extraCharges: [] });
  check('customs is skipped when the customer handles it', customerHandles.finalBill === 20);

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
  const perm = async (keys) => (await prisma.permission.findMany({ where: { key: { in: keys } } })).map((p) => ({ permissionId: p.id }));
  async function makeUser(tag, roleName, keys) {
    const role = keys
      ? await prisma.role.create({ data: { name: roleName, permissions: { create: await perm(keys) } } })
      : await prisma.role.findUnique({ where: { name: roleName } });
    const user = await createUser({ name: `M4 ${tag}`, email: `m4test.${tag}@massgroup.local`, password: 'Passw0rd!x', roleId: role.id });
    return { id: user.id, token: await login(user.email) };
  }

  const owner = await makeUser('owner', 'Owner');
  const viewer = await makeUser('viewer', 'M4 Viewer', ['jobs.view']);
  const seller = await makeUser('seller', 'M4 Seller', ['jobs.view', 'money.selling']);
  const nothing = await makeUser('nothing', 'M4 Nothing', ['reminders.view']);
  const billing = await makeUser('billing', 'M4 Billing', ['jobs.view', 'jobs.status']);
  const O = owner.token;

  const liner = await prisma.liner.create({ data: { name: 'M4 Liner' } });
  const party = await prisma.party.create({ data: { name: 'M4 Party' } });
  // A type of our own with no required documents, so these checks do not depend on how the real types are set up.
  const st = await prisma.shipmentType.create({ data: { name: 'M4 Plain' } });
  const china = await prisma.port.findFirst({ where: { name: 'Shanghai' } });
  const india = await prisma.port.findFirst({ where: { name: 'Kolkata', type: 'INDIA_ARRIVAL' } });
  const body = (extra = {}) => ({
    billNumber: 'M4TEST-1', partyId: party.id, linerId: liner.id, shipmentTypeId: st.id, containerSize: '40 ft', quantity: 2,
    departurePortId: china.id, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: 'ROAD',
    etd: '2026-11-10', etaIndia: '2026-11-25', etaBirgunj: '2026-12-05',
    money: { costPrice: 1000, sellingPrice: 1200, roadCost: 100, roadSelling: 150, customsByUs: true, customsCost: 300, customsMgmtFee: 20 },
    ...extra,
  });

  // Creating
  let r = await call('POST', '/jobs', body(), O);
  check('shipment created', r.status === 201 && r.data.status === 'CONFIRMED' && r.data.etd === '2026-11-10');
  check('bill and profit are calculated by the server', r.data.finalBill === 1670 && r.data.profit === 270);
  const jobId = r.data.id;
  r = await call('POST', '/jobs', body(), O);
  check('same bill number refused', r.status === 409);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-2', departurePortId: india.id }), O);
  check('departure port must be in China', r.status === 400);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-2', etaIndia: '2026-11-01' }), O);
  check('India arrival before departure refused', r.status === 400);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-2', borderEntry: 'MOON' }), O);
  check('bad border entry refused', r.status === 400);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-3', transportMode: 'RAIL' }), O);
  check('rail shipment ignores any road amounts', r.status === 201 && r.data.money.roadCost === 0 && r.data.finalBill === 1520);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-4', money: { costPrice: -5, sellingPrice: 1 } }), O);
  check('negative price refused', r.status === 400);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-5' }), viewer.token);
  check('a viewer cannot create shipments', r.status === 403);

  // Hiding money, checked on the raw response text
  const leaks = (text) => ['costPrice', 'sellingPrice', 'roadCost', 'roadSelling', 'customsCost', 'customsMgmtFee', 'finalBill', 'profit', 'extraCharges', '"money"', 'margin', 'totalCost'].filter((k) => text.includes(k));
  // Put in directly, so the checks below about hiding money have a charge to look at. The rules for adding one are tested further down.
  await prisma.jobExtraCharge.create({ data: { jobId, stage: 'INDIA_PORT', label: 'Detention', cost: 50, sellingPrice: 70 } });
  r = await call('GET', `/jobs/${jobId}`, null, viewer.token);
  check('viewer sees the shipment but no money at all', r.status === 200 && r.data.billNumber === 'M4TEST-1' && leaks(JSON.stringify(r.data)).length === 0, leaks(JSON.stringify(r.data)).join(','));
  r = await call('GET', '/jobs', null, viewer.token);
  check('the list has no money for a viewer', r.status === 200 && r.data.length >= 1 && leaks(JSON.stringify(r.data)).length === 0);
  r = await call('GET', `/jobs/${jobId}/bill`, null, viewer.token);
  check('viewer cannot open the bill', r.status === 403);
  r = await call('GET', `/jobs/${jobId}`, null, seller.token);
  const text = JSON.stringify(r.data);
  check('selling only: sees selling and the bill total', r.data.finalBill === 1740 && r.data.money.sellingPrice === 1200 && r.data.extraCharges[0].sellingPrice === 70);
  check('selling only: never sees cost or profit', !/costPrice|roadCost|customsCost|"cost"|profit|margin|totalCost/.test(text), text);
  r = await call('GET', `/jobs/${jobId}/bill`, null, seller.token);
  check('selling only: the bill has no cost columns', r.status === 200 && r.data.finalBill === 1740 && !/cost|margin|profit/i.test(JSON.stringify(r.data.lines)));
  r = await call('GET', `/jobs/${jobId}/bill`, null, O);
  check('owner sees the full bill with profit', r.data.profit === 1740 - 1450 && r.data.lines.length === 4 && r.data.lines[0].cost === 1000);
  r = await call('GET', `/audit?entity=JobMoney&entityId=${jobId}`, null, O);
  check('audit log has money entries for the owner', r.status === 200 && JSON.stringify(r.data).includes('costPrice'));
  r = await call('GET', '/jobs', null, nothing.token);
  check('someone without shipment access is refused', r.status === 403);

  // Prices need permission
  r = await call('PUT', `/jobs/${jobId}`, body(), seller.token);
  check('seller cannot edit', r.status === 403);
  const noMoney = await prisma.role.create({ data: { name: 'M4 Maker', permissions: { create: await perm(['jobs.view', 'jobs.create']) } } });
  const maker = await createUser({ name: 'M4 Maker', email: 'm4test.maker@massgroup.local', password: 'Passw0rd!x', roleId: noMoney.id });
  const MK = await login('m4test.maker@massgroup.local');
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-6' }), MK);
  check('creating with prices needs the money permission', r.status === 403);
  const { money, ...noPrices } = body({ billNumber: 'M4TEST-6' });
  r = await call('POST', '/jobs', noPrices, MK);
  check('creating without prices works', r.status === 201 && leaks(JSON.stringify(r.data)).length === 0);
  const makerJob = r.data.id;
  await prisma.job.update({ where: { id: makerJob }, data: { status: 'AT_BIRGUNJ' } });
  r = await call('POST', `/jobs/${makerJob}/extra-charges`, { stage: 'BIRGUNJ', label: 'x', cost: 1, sellingPrice: 2 }, MK);
  check('extra charges need the money permission', r.status === 403);

  // Editing
  r = await call('PUT', `/jobs/${jobId}`, body({ quantity: 3, money: { costPrice: 1100, sellingPrice: 1300, roadCost: 100, roadSelling: 150, customsByUs: false } }), O);
  check('shipment edited, customs switched off', r.status === 200 && r.data.quantity === 3 && r.data.money.customsCost === 0 && r.data.finalBill === 1300 + 150 + 70);

  // Price type: final, or able to change
  check('a shipment made without saying is one whose price can change', r.status === 200 && (await call('GET', `/jobs/${jobId}`, null, O)).data.priceFinal === false);
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-8', priceFinal: true }), O);
  check('a shipment can be made with a final price', r.status === 201 && r.data.priceFinal === true);
  const finalJob = r.data.id;
  r = await call('PUT', `/jobs/${jobId}`, body({ priceFinal: true }), O);
  check('it cannot be made final while it has extra charges', r.status === 400 && r.data.message.includes('Remove the extra charges'));
  r = await call('PUT', `/jobs/${finalJob}`, body({ billNumber: 'M4TEST-8', priceFinal: false }), O);
  check('a shipment can be changed from final to able to change', r.status === 200 && r.data.priceFinal === false);
  r = await call('PUT', `/jobs/${finalJob}`, body({ billNumber: 'M4TEST-8', priceFinal: true }), O);
  check('and back, when it has no extra charges', r.status === 200 && r.data.priceFinal === true);
  r = await call('PUT', `/jobs/${finalJob}`, body({ billNumber: 'M4TEST-8' }), O);
  check('saving without the price type leaves it as it was', r.status === 200 && r.data.priceFinal === true);
  await prisma.job.update({ where: { id: finalJob }, data: { status: 'AT_BIRGUNJ' } });
  r = await call('POST', `/jobs/${finalJob}/extra-charges`, { stage: 'BIRGUNJ', label: 'Crane', cost: 10, sellingPrice: 25 }, O);
  check('a final price takes no extra charges, even at Birgunj', r.status === 400 && r.data.message.includes('final price'));

  // Status
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'AT_BIRGUNJ' }, O);
  check('cannot skip steps', r.status === 400);
  r = await call('POST', `/jobs/${jobId}/documentation/complete`, null, O);
  check('the documentation cannot be signed off before departure', r.status === 400 && r.data.message.includes('departed'));
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'DEPARTED' }, billing.token);
  check('status change works for billing', r.status === 200 && r.data.status === 'DEPARTED');
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'DEPARTED' }, viewer.token);
  check('viewer cannot change status', r.status === 403);

  // The documentation is signed off before the shipment can reach the India port
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'AT_INDIA_PORT' }, O);
  check('it cannot reach the India port before the documentation is signed off', r.status === 400 && r.data.message.includes('documentation'));
  r = await call('POST', `/jobs/${jobId}/documentation/complete`, null, viewer.token);
  check('a viewer cannot sign off the documentation', r.status === 403);
  r = await call('POST', `/jobs/${jobId}/documentation/complete`, null, billing.token);
  check('someone who handles status can sign it off', r.status === 200 && !!r.data.documentsDoneAt);
  r = await call('GET', `/jobs/${jobId}`, null, O);
  check('the page says who signed it off', r.data.documentsDoneBy === 'M4 billing' && r.data.history.some((h) => h.action === 'documentation_complete' && h.by === 'M4 billing'));
  r = await call('DELETE', `/jobs/${jobId}/documentation/complete`, null, billing.token);
  check('it can be reopened', r.status === 200 && r.data.documentsDoneAt === null);
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'AT_INDIA_PORT' }, O);
  check('and then the gate is closed again', r.status === 400);
  await call('POST', `/jobs/${jobId}/documentation/complete`, null, O);
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'AT_INDIA_PORT' }, O);
  check('once signed off, the shipment reaches the India port', r.status === 200 && r.data.status === 'AT_INDIA_PORT');

  // The documentation is complete only when every required document is uploaded. It cannot be forced.
  const docA = await prisma.documentType.create({ data: { name: 'M4 Doc A' } });
  const docB = await prisma.documentType.create({ data: { name: 'M4 Doc B' } });
  const strict = await prisma.shipmentType.create({ data: { name: 'M4 Strict', documents: { create: [{ documentTypeId: docA.id, required: true }, { documentTypeId: docB.id, required: false }] } } });
  r = await call('POST', '/jobs', body({ billNumber: 'M4TEST-9', shipmentTypeId: strict.id }), O);
  const strictJob = r.data.id;
  await prisma.job.update({ where: { id: strictJob }, data: { status: 'DEPARTED' } });
  r = await call('POST', `/jobs/${strictJob}/documentation/complete`, null, O);
  check('a missing required document blocks the sign off, and says which', r.status === 400 && r.data.message.includes('M4 Doc A') && r.data.message.includes('Upload it first'));
  const upA = () => prisma.jobDocument.create({ data: { jobId: strictJob, documentTypeId: docA.id, originalName: 'a.pdf', filePath: `${strictJob}/not-on-disk.pdf`, sizeBytes: 1 } });
  const docRow = await upA();
  r = await call('POST', `/jobs/${strictJob}/documentation/complete`, null, O);
  check('once it is uploaded the sign off works, and an optional document is not needed', r.status === 200 && !!r.data.documentsDoneAt);
  r = await call('DELETE', `/jobs/${strictJob}/documents/${docRow.id}`, null, O);
  check('removing a required document reopens the sign off, and says so', r.status === 200 && r.data.reopened === true && r.data.message.includes('reopened'));
  r = await call('GET', `/jobs/${strictJob}`, null, O);
  check('the page shows it as not complete again, with a history line', r.data.documentsDoneAt === null && r.data.history.some((h) => h.action === 'documentation_reopened'));
  r = await call('POST', `/jobs/${strictJob}/status`, { status: 'AT_INDIA_PORT' }, O);
  check('and the shipment cannot go on until it is uploaded and signed off again', r.status === 400);
  const docRow2 = await upA();
  await call('POST', `/jobs/${strictJob}/documentation/complete`, null, O);
  r = await call('POST', `/jobs/${strictJob}/status`, { status: 'AT_INDIA_PORT' }, O);
  check('uploaded and signed off, it reaches the India port', r.status === 200 && r.data.status === 'AT_INDIA_PORT');
  r = await call('DELETE', `/jobs/${strictJob}/documents/${docRow2.id}`, null, O);
  check('after that, removing a document leaves the sign off alone', r.status === 200 && r.data.reopened === false && (await call('GET', `/jobs/${strictJob}`, null, O)).data.documentsDoneAt !== null);

  // Follow-ups for the departure and each arrival, with who and when
  r = await call('GET', `/jobs/${jobId}`, null, O);
  check('the page carries a follow-up for each date', r.data.followUps.length === 3 && ['ETD', 'ETA_INDIA', 'ETA_BIRGUNJ'].every((k) => r.data.followUps.some((f) => f.kind === k)));
  check('none is followed up yet', r.data.followUps.every((f) => f.followedUp === false && f.followedUpBy === null));
  const etdFollowUp = r.data.followUps.find((f) => f.kind === 'ETD');
  await call('POST', `/reminders/${etdFollowUp.id}/follow-up`, null, O);
  r = await call('GET', `/jobs/${jobId}`, null, viewer.token);
  const done = r.data.followUps.find((f) => f.kind === 'ETD');
  check('after one, everyone who sees the shipment sees who followed up and when', done.followedUp && done.followedUpBy === 'M4 owner' && !!done.followedUpAt);

  // Extra charges, added once the shipment reaches that stage
  r = await call('POST', `/jobs/${jobId}/extra-charges`, { stage: 'BIRGUNJ', label: 'Crane', cost: 10, sellingPrice: 25 }, O);
  check('a Birgunj charge cannot be added while still at the India port', r.status === 400 && r.data.message.includes('Birgunj'));
  r = await call('POST', `/jobs/${jobId}/extra-charges`, { stage: 'INDIA_PORT', label: 'Port fee', cost: 5, sellingPrice: 9 }, O);
  check('an India port charge can', r.status === 201 && r.data.extraCharges.length === 2);
  const feeId = r.data.extraCharges.find((c) => c.label === 'Port fee').id;
  r = await call('DELETE', `/jobs/${jobId}/extra-charges/${feeId}`, null, O);
  check('and be removed', r.status === 200 && r.data.extraCharges.length === 1);
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'AT_BIRGUNJ' }, O);
  check('arriving at Birgunj starts the billing window date', r.status === 200 && !!r.data.atBirgunjDate);
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'AT_INDIA_PORT' }, O);
  check('a shipment cannot step back', r.status === 400 && r.data.message.includes('cannot go back') && (await call('GET', `/jobs/${jobId}`, null, O)).data.status === 'AT_BIRGUNJ');
  r = await call('POST', `/jobs/${jobId}/extra-charges`, { stage: 'BIRGUNJ', label: 'Crane', cost: 10, sellingPrice: 25 }, O);
  check('extra charge added', r.status === 201 && r.data.extraCharges.length === 2 && r.data.finalBill === 1545);
  const chargeId = r.data.extraCharges[1].id;
  r = await call('POST', `/jobs/${jobId}/extra-charges`, { stage: 'MARS', label: 'x', cost: 1, sellingPrice: 2 }, O);
  check('bad stage refused', r.status === 400);
  r = await call('DELETE', `/jobs/${jobId}/extra-charges/${chargeId}`, null, O);
  check('extra charge removed', r.status === 200 && r.data.extraCharges.length === 1);

  r = await call('POST', `/jobs/${jobId}/status`, { status: 'BILLED' }, O);
  check('billed records the billing date', r.status === 200 && !!r.data.billingDoneDate);
  r = await call('PUT', `/jobs/${jobId}`, body(), O);
  check('prices are locked after billing', r.status === 400);
  r = await call('POST', `/jobs/${jobId}/extra-charges`, { stage: 'BIRGUNJ', label: 'Late', cost: 1, sellingPrice: 2 }, O);
  check('extra charges are locked after billing', r.status === 400);
  r = await call('PUT', `/jobs/${jobId}`, (({ money: _m, ...rest }) => ({ ...rest, priceFinal: true }))(body()), O);
  check('the price type is locked after billing too', r.status === 400 && r.data.message.includes('price type is locked'));
  const { money: ignored, ...justDetails } = body({ quantity: 4 });
  r = await call('PUT', `/jobs/${jobId}`, justDetails, O);
  check('other details can still be edited after billing', r.status === 200 && r.data.quantity === 4 && r.data.finalBill === 1520);
  await call('POST', `/jobs/${jobId}/status`, { status: 'AT_FACTORY' }, O);
  await call('POST', `/jobs/${jobId}/status`, { status: 'UNLOADED' }, O);
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'COMPLETE' }, O);
  check('completing needs the vehicle number', r.status === 400);
  r = await call('POST', `/jobs/${jobId}/status`, { status: 'COMPLETE', vehicleNumber: 'BA 1 KHA 1234' }, O);
  check('complete with vehicle number', r.status === 200 && r.data.vehicleNumber === 'BA 1 KHA 1234');
  r = await call('GET', `/jobs/${jobId}`, null, O);
  check('history lists every status change with who', r.data.history.length >= 7 && r.data.history.at(-1).by === 'M4 owner' && r.data.history.at(-1).status === 'COMPLETE');
  const logs = await prisma.auditLog.findMany({ where: { entity: 'Job', entityId: String(jobId), action: 'status_change' } });
  check('status changes are audited', logs.length >= 7);

  // Search and filters
  r = await call('GET', '/jobs?q=m4 party', null, O);
  check('search finds by party name', r.data.some((j) => j.id === jobId));
  r = await call('GET', '/jobs?status=COMPLETE&q=M4TEST', null, O);
  check('filter by status', r.data.length === 1 && r.data[0].id === jobId);

  // Visibility cutoff for temporary access
  await prisma.job.update({ where: { id: jobId }, data: { createdAt: new Date('2020-01-01') } });
  const jobsViewRole = await makeRole('M4 Jobs viewer', ['jobs.view']);
  const day = new Date(Date.now() + 5.75 * 3600000).toISOString().slice(0, 10);
  await giveAccess(nothing.id, jobsViewRole.id, new Date(`${day}T00:00:00.000+05:45`), new Date(Date.now() + 86400000));
  const newer = (await call('POST', '/jobs', body({ billNumber: 'M4TEST-7' }), O)).data.id;
  r = await call('GET', '/jobs?q=M4TEST', null, nothing.token);
  check('temporary access hides shipments created before the start date', r.status === 200 && r.data.some((j) => j.id === newer) && !r.data.some((j) => j.id === jobId));
  r = await call('GET', `/jobs/${jobId}`, null, nothing.token);
  check('an older shipment cannot be opened directly either', r.status === 404);
  r = await call('GET', `/jobs/${newer}`, null, nothing.token);
  check('a newer shipment can be opened', r.status === 200);

  await cleanup();
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M4 ' } } });
  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
