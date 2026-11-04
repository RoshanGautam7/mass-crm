// Module 5 check: document types, required documents, uploads and the checklist. Run with: npm test
require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const settingsGuard = require('./helpers/settings-guard');
const { createUser, giveAccess, makeRole } = require('./helpers/users');
const config = require('../src/config');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  const jobs = await prisma.job.findMany({ where: { billNumber: { startsWith: 'M5TEST' } }, select: { id: true } });
  for (const j of jobs) await fs.rm(path.join(config.uploadDir, String(j.id)), { recursive: true, force: true });
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'M5TEST' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm5test' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M5 ' } } });
  await prisma.shipmentType.deleteMany({ where: { name: { startsWith: 'M5 ' } } });
  await prisma.documentType.deleteMany({ where: { name: { startsWith: 'M5 ' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'M5 ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M5 ' } } });
  await prisma.setting.deleteMany({ where: { key: { in: ['upload.maxMb', 'upload.allowedTypes'] } } });
}

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 'a')]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100, 1)]);

async function main() {
  await settingsGuard.save();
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
  const upload = async (jobId, token, { typeId, bytes = PDF, name = 'papers.pdf' }) => {
    const fd = new FormData();
    if (typeId) fd.append('documentTypeId', String(typeId));
    fd.append('file', new Blob([bytes]), name);
    const res = await fetch(`${base}/jobs/${jobId}/documents`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  async function makeUser(tag, roleName, keys) {
    const role = keys
      ? await prisma.role.create({ data: { name: roleName, permissions: { create: (await prisma.permission.findMany({ where: { key: { in: keys } } })).map((p) => ({ permissionId: p.id })) } } })
      : await prisma.role.findUnique({ where: { name: roleName } });
    const user = await createUser({ name: `M5 ${tag}`, email: `m5test.${tag}@massgroup.local`, password: 'Passw0rd!x', roleId: role.id });
    return { id: user.id, token: await login(user.email) };
  }

  const owner = await makeUser('owner', 'Owner');
  const docs = await makeUser('docs', 'Documents');
  const reception = await makeUser('rec', 'Reception');
  const viewer = await makeUser('viewer', 'M5 Viewer', ['jobs.view', 'documents.view']);
  const none = await makeUser('none', 'M5 None', ['reminders.view']);
  const O = owner.token;

  // Types
  let r = await call('POST', '/document-types', { name: 'M5 Invoice' }, O);
  check('owner adds a document type', r.status === 201);
  const invoiceId = r.data.id;
  r = await call('POST', '/document-types', { name: 'm5 invoice' }, O);
  check('same document type in other letters refused', r.status === 409);
  r = await call('POST', '/document-types', { name: 'M5 Packing' }, O);
  const packingId = r.data.id;
  r = await call('POST', '/document-types', { name: 'M5 Optional' }, O);
  const optionalId = r.data.id;
  r = await call('POST', '/document-types', { name: 'M5 Nope' }, docs.token);
  check('documents staff cannot change the list', r.status === 403);
  r = await call('GET', '/document-types', null, docs.token);
  check('documents staff can read the list', r.status === 200 && r.data.some((t) => t.id === invoiceId));
  r = await call('GET', '/document-types', null, none.token);
  check('others cannot read the list', r.status === 403);

  r = await call('POST', '/shipment-types', { name: 'M5 TT' }, O);
  check('owner adds a shipment type', r.status === 201);
  const typeId = r.data.id;
  r = await call('PUT', `/shipment-types/${typeId}/documents`, { documents: [{ documentTypeId: invoiceId, required: true }, { documentTypeId: packingId, required: true }, { documentTypeId: optionalId, required: false }] }, O);
  check('required documents set for a shipment type', r.status === 200 && r.data.documents.length === 3);
  r = await call('PUT', `/shipment-types/${typeId}/documents`, { documents: [{ documentTypeId: 999999, required: true }] }, O);
  check('unknown document type refused', r.status === 400);
  r = await call('PUT', `/shipment-types/${typeId}/documents`, { documents: [] }, docs.token);
  check('only settings managers set required documents', r.status === 403);
  r = await call('GET', '/shipment-types', null, O);
  check('shipment type list carries its documents', r.data.find((t) => t.id === typeId).documents.length === 3);

  // A shipment
  const liner = await prisma.liner.create({ data: { name: 'M5 Liner' } });
  const party = await prisma.party.create({ data: { name: 'M5 Party' } });
  const china = await prisma.port.findFirst({ where: { name: 'Shanghai' } });
  const india = await prisma.port.findFirst({ where: { name: 'Kolkata', type: 'INDIA_ARRIVAL' } });
  const mkJob = (billNumber) => prisma.job.create({ data: { billNumber, partyId: party.id, linerId: liner.id, shipmentTypeId: typeId, containerSize: '40 ft', quantity: 1, departurePortId: china.id, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: 'RAIL' } });
  const job = await mkJob('M5TEST-1');

  r = await call('GET', `/jobs/${job.id}/documents`, null, docs.token);
  check('checklist lists every required document, none uploaded', r.status === 200 && r.data.checklist.length === 3 && r.data.missingRequired === 2 && r.data.checklist.every((c) => !c.uploaded));
  check('limits are sent for the screen', r.data.limits.maxMb === 10 && r.data.limits.allowed.includes('pdf'));

  // Uploading
  r = await upload(job.id, docs.token, { typeId: invoiceId });
  check('a real PDF uploads', r.status === 201 && r.data.originalName === 'papers.pdf' && r.data.documentType === 'M5 Invoice');
  check('the server path is never sent out', !JSON.stringify(r.data).includes('filePath') && !JSON.stringify(r.data).includes(config.uploadDir));
  const docId = r.data.id;
  const row = await prisma.jobDocument.findUnique({ where: { id: docId } });
  check('stored under a random name, not the original', !row.filePath.includes('papers') && /^\d+\/[0-9a-f]{32}\.pdf$/.test(row.filePath));
  const onDisk = await fs.readFile(path.join(config.uploadDir, row.filePath));
  check('the file is on disk, outside the web folders', onDisk.equals(PDF) && !config.uploadDir.includes('frontend'));

  r = await upload(job.id, docs.token, { typeId: invoiceId, bytes: Buffer.from('MZ not a pdf at all'), name: 'virus.pdf' });
  check('a renamed file is caught by its content', r.status === 400);
  r = await upload(job.id, docs.token, { typeId: invoiceId, name: 'run.exe' });
  check('a disallowed type is refused', r.status === 400);
  r = await upload(job.id, docs.token, { typeId: invoiceId, name: '../../evil.pdf' });
  check('a path in the file name is made safe', r.status === 201 && r.data.originalName === 'evil.pdf');
  r = await upload(job.id, docs.token, { bytes: PDF });
  check('a document type is required', r.status === 400);
  await prisma.documentType.update({ where: { id: optionalId }, data: { active: false } });
  r = await upload(job.id, docs.token, { typeId: optionalId });
  check('a switched off document type is refused', r.status === 400);
  await prisma.documentType.update({ where: { id: optionalId }, data: { active: true } });
  r = await upload(job.id, reception.token, { typeId: invoiceId });
  check('reception cannot upload', r.status === 403);
  r = await upload(999999, docs.token, { typeId: invoiceId });
  check('unknown shipment refused', r.status === 404);
  r = await upload(job.id, docs.token, { typeId: packingId, bytes: PNG, name: 'photo.png' });
  check('a PNG uploads too', r.status === 201);

  // A complete shipment keeps its documents as they are
  const statusBefore = job.status;
  await prisma.job.update({ where: { id: job.id }, data: { status: 'COMPLETE' } });
  r = await upload(job.id, docs.token, { typeId: invoiceId });
  check('a complete shipment takes no new documents', r.status === 400 && r.data.message.includes('complete'));
  r = await call('DELETE', `/jobs/${job.id}/documents/${docId}`, null, docs.token);
  check('and none can be removed', r.status === 400 && r.data.message.includes('complete') && (await prisma.jobDocument.count({ where: { id: docId } })) === 1);
  await prisma.job.update({ where: { id: job.id }, data: { status: statusBefore } });

  await prisma.setting.create({ data: { key: 'upload.maxMb', value: '1' } });
  r = await upload(job.id, docs.token, { typeId: invoiceId, bytes: Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(1.5 * 1024 * 1024)]) });
  check('the size limit comes from settings', r.status === 400 && r.data.message.includes('1 MB'));
  await prisma.setting.delete({ where: { key: 'upload.maxMb' } });
  await prisma.setting.create({ data: { key: 'upload.allowedTypes', value: 'pdf' } });
  r = await upload(job.id, docs.token, { typeId: packingId, bytes: PNG, name: 'photo.png' });
  check('allowed types come from settings', r.status === 400);
  await prisma.setting.delete({ where: { key: 'upload.allowedTypes' } });

  // Checklist now
  r = await call('GET', `/jobs/${job.id}/documents`, null, docs.token);
  check('checklist updates after uploads', r.data.missingRequired === 0 && r.data.checklist.find((c) => c.name === 'M5 Invoice').count === 2);
  check('optional documents are not counted as missing', r.data.checklist.find((c) => c.name === 'M5 Optional').required === false);

  // Downloading
  let res = await fetch(`${base}/jobs/${job.id}/documents/${docId}/download`, { headers: { Authorization: `Bearer ${viewer.token}` } });
  const bytes = Buffer.from(await res.arrayBuffer());
  check('permitted user downloads the exact file', res.status === 200 && bytes.equals(PDF) && res.headers.get('content-disposition').includes('papers.pdf'));
  const dl = await prisma.auditLog.findMany({ where: { entity: 'JobDocument', entityId: String(docId), action: 'download' } });
  check('downloads are audited', dl.length === 1);
  res = await fetch(`${base}/jobs/${job.id}/documents/${docId}/download`, { headers: { Authorization: `Bearer ${reception.token}` } });
  check('reception cannot download', res.status === 403);
  res = await fetch(`${base}/jobs/${job.id}/documents/${docId}/download`);
  check('no login, no file', res.status === 401);
  const up = await prisma.auditLog.findMany({ where: { entity: 'JobDocument', entityId: String(docId), action: 'create' } });
  check('uploads are audited', up.length === 1);

  // Visibility cutoff
  const docsViewRole = await makeRole('M5 Docs viewer', ['documents.view', 'jobs.view']);
  const day = new Date(Date.now() + 5.75 * 3600000).toISOString().slice(0, 10);
  await giveAccess(none.id, docsViewRole.id, new Date(`${day}T00:00:00.000+05:45`), new Date(Date.now() + 86400000));
  const old = await prisma.jobDocument.create({ data: { jobId: job.id, documentTypeId: packingId, originalName: 'old.pdf', filePath: `${job.id}/old.pdf`, sizeBytes: 1, uploadedAt: new Date('2020-01-01') } });
  r = await call('GET', `/jobs/${job.id}/documents`, null, none.token);
  check('temporary access hides documents uploaded before the start date', r.status === 200 && r.data.documents.length >= 2 && !r.data.documents.some((d) => d.id === old.id));
  res = await fetch(`${base}/jobs/${job.id}/documents/${old.id}/download`, { headers: { Authorization: `Bearer ${none.token}` } });
  check('and they cannot download it directly', res.status === 404);
  await prisma.jobDocument.delete({ where: { id: old.id } });

  // Deleting
  r = await call('DELETE', `/jobs/${job.id}/documents/${docId}`, null, reception.token);
  check('reception cannot delete', r.status === 403);
  r = await call('DELETE', `/jobs/${job.id}/documents/${docId}`, null, docs.token);
  check('a document can be removed', r.status === 200);
  check('the file is gone from disk', await fs.access(path.join(config.uploadDir, row.filePath)).then(() => false, () => true));
  const del = await prisma.auditLog.findMany({ where: { entity: 'JobDocument', entityId: String(docId), action: 'delete' } });
  check('removals are audited', del.length === 1);

  // In use
  r = await call('DELETE', `/document-types/${packingId}`, null, O);
  check('a document type with uploads cannot be deleted', r.status === 400);
  r = await call('DELETE', `/shipment-types/${typeId}`, null, O);
  check('a shipment type used by a shipment cannot be deleted', r.status === 400);
  r = await call('DELETE', `/document-types/${optionalId}`, null, O);
  check('an unused document type can be deleted', r.status === 200);

  await cleanup();
  server.close();
  await settingsGuard.restore();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await settingsGuard.restore().catch(() => {}); await cleanup().catch(() => {}); process.exit(1); });
