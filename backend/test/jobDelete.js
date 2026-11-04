// Deleting a shipment that was created wrong, with a reason that is recorded. Run with: npm test
require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');
const app = require('../src/app');
const prisma = require('../src/db');
const config = require('../src/config');
const { createUser, makeRole } = require('./helpers/users');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

const exists = (p) => fs.access(p).then(() => true, () => false);

async function cleanup() {
  const jobs = await prisma.job.findMany({ where: { billNumber: { startsWith: 'M11TEST' } }, select: { id: true } });
  for (const j of jobs) await fs.rm(path.join(config.uploadDir, String(j.id)), { recursive: true, force: true });
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'M11TEST' } } });
  await prisma.deletedShipment.deleteMany({ where: { billNumber: { startsWith: 'M11TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm11test' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M11 ' } } });
  await prisma.shipmentType.deleteMany({ where: { name: { startsWith: 'M11 ' } } });
  await prisma.documentType.deleteMany({ where: { name: { startsWith: 'M11 ' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'M11 ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M11 ' } } });
}

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  const roleOf = async (name) => (await prisma.role.findUnique({ where: { name } })).id;

  const ownerUser = await createUser({ name: 'M11 Owner', email: 'm11test.owner@massgroup.local', roleId: await roleOf('Owner') });
  const deleterRole = await makeRole('M11 Deleter', ['jobs.view', 'jobs.delete']);
  await createUser({ name: 'M11 Deleter', email: 'm11test.deleter@massgroup.local', roleId: deleterRole.id });
  const sellerRole = await makeRole('M11 Seller', ['jobs.view', 'money.selling']);
  await createUser({ name: 'M11 Seller', email: 'm11test.seller@massgroup.local', roleId: sellerRole.id });
  await createUser({ name: 'M11 Rec', email: 'm11test.rec@massgroup.local', roleId: await roleOf('Reception') });
  const O = await login('m11test.owner@massgroup.local');
  const D = await login('m11test.deleter@massgroup.local');
  const S = await login('m11test.seller@massgroup.local');
  const R = await login('m11test.rec@massgroup.local');

  const party = await prisma.party.create({ data: { name: 'M11 Party' } });
  const liner = await prisma.liner.create({ data: { name: 'M11 Liner' } });
  const st = await prisma.shipmentType.create({ data: { name: 'M11 Plain' } });
  const docType = await prisma.documentType.create({ data: { name: 'M11 Paper' } });
  const china = await prisma.port.findFirst({ where: { name: 'Shanghai' } });
  const india = await prisma.port.findFirst({ where: { name: 'Kolkata', type: 'INDIA_ARRIVAL' } });
  const body = (billNumber) => ({
    billNumber, partyId: party.id, linerId: liner.id, shipmentTypeId: st.id, containerSize: '40 ft', quantity: 2,
    departurePortId: china.id, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: 'RAIL', priceFinal: false,
    etd: '2026-12-10', etaIndia: '2026-12-25', etaBirgunj: '2027-01-05', money: { costPrice: 1000, sellingPrice: 1200 },
  });
  const reason = { category: 'MISTAKE', reason: 'Entered the wrong party by mistake, the real shipment is a different one.' };

  // A shipment with some history: prices, a charge, an uploaded paper on disk, a follow-up
  let r = await call('POST', '/jobs', body('M11TEST-1'), O);
  const jobId = r.data.id;
  await prisma.job.update({ where: { id: jobId }, data: { status: 'AT_INDIA_PORT', documentsDoneAt: new Date(), documentsDoneById: ownerUser.id } });
  await prisma.jobExtraCharge.create({ data: { jobId, stage: 'INDIA_PORT', label: 'Detention', cost: 50, sellingPrice: 70 } });
  await prisma.jobDocument.create({ data: { jobId, documentTypeId: docType.id, originalName: 'wrong-papers.pdf', filePath: `${jobId}/wrong.pdf`, sizeBytes: 12 } });
  const folder = path.join(config.uploadDir, String(jobId));
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'wrong.pdf'), '%PDF-1.4 wrong shipment');

  // Who may delete
  r = await call('DELETE', `/jobs/${jobId}`, reason, S);
  check('someone who only sees prices cannot delete', r.status === 403);
  r = await call('DELETE', `/jobs/${jobId}`, reason, R);
  check('reception cannot delete', r.status === 403);
  r = await call('DELETE', `/jobs/${jobId}`, reason);
  check('deleting needs a login', r.status === 401);
  check('and nothing was deleted by those tries', (await prisma.job.count({ where: { id: jobId } })) === 1);

  // The reason is required and has to be clear
  r = await call('DELETE', `/jobs/${jobId}`, null, O);
  check('no reason, no delete', r.status === 400 && r.data.message.includes('Choose why'));
  r = await call('DELETE', `/jobs/${jobId}`, { category: 'MISTAKE', reason: 'oops' }, O);
  check('a few words are not a reason', r.status === 400 && r.data.message.includes('at least 10 characters'));
  r = await call('DELETE', `/jobs/${jobId}`, { category: 'MISTAKE', reason: '          ' }, O);
  check('spaces are not a reason either', r.status === 400);
  r = await call('DELETE', `/jobs/${jobId}`, { category: 'BORED', reason: reason.reason }, O);
  check('the reason type must be one of the choices', r.status === 400);
  r = await call('DELETE', `/jobs/${jobId}`, { category: 'OTHER', reason: 'x'.repeat(501) }, O);
  check('and the explanation has a sensible length', r.status === 400);
  check('still nothing deleted', (await prisma.job.count({ where: { id: jobId } })) === 1);

  // A billed shipment has an issued bill, so it stays
  const billedJob = (await call('POST', '/jobs', body('M11TEST-2'), O)).data.id;
  await prisma.job.update({ where: { id: billedJob }, data: { status: 'BILLED' } });
  r = await call('DELETE', `/jobs/${billedJob}`, reason, O);
  check('a billed shipment cannot be deleted', r.status === 400 && r.data.message.includes('billed'));
  r = await call('DELETE', '/jobs/999999', reason, O);
  check('a shipment that does not exist says so', r.status === 404);

  // Deleting
  r = await call('DELETE', `/jobs/${jobId}`, reason, D);
  check('someone with the delete permission can delete, with a reason', r.status === 200 && r.data.message.includes('M11TEST-1') && r.data.message.includes('recorded'));
  r = await call('GET', `/jobs/${jobId}`, null, O);
  check('the shipment is gone', r.status === 404);
  check('with its prices, charges, papers and follow-ups', (await prisma.jobMoney.count({ where: { jobId } })) === 0 && (await prisma.jobExtraCharge.count({ where: { jobId } })) === 0 && (await prisma.jobDocument.count({ where: { jobId } })) === 0 && (await prisma.reminder.count({ where: { jobId } })) === 0);
  check('and its uploaded files are removed from the disk', !(await exists(folder)));
  r = await call('POST', '/jobs', body('M11TEST-1'), O);
  check('the bill number can be used again', r.status === 201);
  const again = r.data.id;

  // What is recorded
  const rec = await prisma.deletedShipment.findFirst({ where: { billNumber: 'M11TEST-1' }, orderBy: { id: 'asc' } });
  const deleter = await prisma.user.findUnique({ where: { email: 'm11test.deleter@massgroup.local' } });
  check('a record is kept: who, why, and where the shipment had got to', rec.reason === reason.reason && rec.category === 'MISTAKE' && rec.deletedById === deleter.id && rec.status === 'AT_INDIA_PORT' && rec.partyName === 'M11 Party');
  check('with a copy of what the shipment looked like', rec.snapshot.liner === 'M11 Liner' && rec.snapshot.quantity === 2 && rec.snapshot.extraCharges.length === 1 && rec.snapshot.money.costPrice === 1000);
  check('including the papers that were uploaded', rec.snapshot.documents.length === 1 && rec.snapshot.documents[0].fileName === 'wrong-papers.pdf' && rec.snapshot.documents[0].type === 'M11 Paper');
  const audit = await prisma.auditLog.findFirst({ where: { action: 'shipment_deleted', entity: 'Job', entityId: String(jobId) } });
  check('it is in the audit log too, with the reason', audit && audit.after.reason === reason.reason && audit.userId === deleter.id);
  check('and the ordinary delete entry is there', (await prisma.auditLog.count({ where: { action: 'delete', entity: 'Job', entityId: String(jobId) } })) === 1);

  // Seeing the record
  r = await call('GET', '/jobs/deleted', null, O);
  const mine = r.data.find((x) => x.billNumber === 'M11TEST-1');
  check('the owner sees the list of deleted shipments, newest first', r.status === 200 && !!mine && mine.deletedBy === 'M11 Deleter' && mine.categoryLabel === 'Entered by mistake' && mine.reason === reason.reason);
  check('and the prices of what was deleted', mine.snapshot.money.costPrice === 1000 && mine.snapshot.finalBill === 1270);
  r = await call('GET', '/jobs/deleted', null, D);
  const asDeleter = JSON.stringify(r.data);
  check('someone who may delete sees the list, but no prices', r.status === 200 && asDeleter.includes('M11TEST-1') && !/costPrice|sellingPrice|finalBill|profit|extraCharges|"money"/.test(asDeleter), asDeleter.slice(0, 300));
  r = await call('GET', '/jobs/deleted', null, S);
  check('someone who only sees prices cannot open the list', r.status === 403);
  r = await call('GET', '/jobs/deleted', null, R);
  check('nor can reception', r.status === 403);
  r = await call('GET', '/jobs/deleted');
  check('nor anyone without a login', r.status === 401);

  // The roles list shows the new permission, and only the Owner has it
  const perms = (await call('GET', '/roles/permissions', null, O)).data.find((p) => p.key === 'jobs.delete');
  check('the new permission is on the list, and builtin', perms && perms.builtIn === true && perms.roles.includes('Owner') && !perms.roles.includes('Reception') && !perms.roles.includes('Billing'));

  await prisma.job.delete({ where: { id: again } });
  server.close();
  await cleanup();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
