// Party PAN number, EXIM code and their two documents. Run with: npm test
require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');
const app = require('../src/app');
const prisma = require('../src/db');
const config = require('../src/config');
const settingsGuard = require('./helpers/settings-guard');
const { createUser } = require('./helpers/users');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 'a')]);
const PDF2 = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(500, 'b')]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(120, 1)]);
const exists = (p) => fs.access(p).then(() => true, () => false);

async function cleanup() {
  const parties = await prisma.party.findMany({ where: { name: { startsWith: 'M10 ' } }, select: { id: true } });
  for (const p of parties) await fs.rm(path.join(config.uploadDir, 'parties', String(p.id)), { recursive: true, force: true });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M10 ' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm10test' } } });
}

async function main() {
  await settingsGuard.save();
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json() };
  };
  const send = async (partyId, kind, token, { bytes = PDF, name = 'paper.pdf' } = {}) => {
    const fd = new FormData();
    fd.append('file', new Blob([bytes]), name);
    const res = await fetch(`${base}/parties/${partyId}/documents/${kind}`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
    return { status: res.status, data: await res.json() };
  };
  const get = (partyId, kind, token) => fetch(`${base}/parties/${partyId}/documents/${kind}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  const roleId = async (name) => (await prisma.role.findUnique({ where: { name } })).id;

  await createUser({ name: 'M10 Owner', email: 'm10test.owner@massgroup.local', roleId: await roleId('Owner') });
  await createUser({ name: 'M10 Docs', email: 'm10test.docs@massgroup.local', roleId: await roleId('Documents') });
  await createUser({ name: 'M10 Rec', email: 'm10test.rec@massgroup.local', roleId: await roleId('Reception') });
  const O = await login('m10test.owner@massgroup.local');
  const D = await login('m10test.docs@massgroup.local');
  const R = await login('m10test.rec@massgroup.local');

  // PAN number and EXIM code
  let r = await call('POST', '/parties', { name: 'M10 Himal Traders', panNumber: '987000123', eximCode: 'TEST-EXIM-0001', phone: '9800000001' }, O);
  check('a party is saved with a PAN number and an EXIM code', r.status === 201 && r.data.panNumber === '987000123' && r.data.eximCode === 'TEST-EXIM-0001' && Array.isArray(r.data.documents));
  const himal = r.data.id;
  r = await call('POST', '/parties', { name: 'M10 Bad Pan', panNumber: '12345' }, O);
  check('a PAN number must have 9 digits', r.status === 400 && r.data.message.includes('9 digits'));
  r = await call('POST', '/parties', { name: 'M10 Bad Pan', panNumber: '12345678a' }, O);
  check('and only digits', r.status === 400);
  r = await call('POST', '/parties', { name: 'M10 Blank', panNumber: '', eximCode: '' }, O);
  check('empty boxes are saved as nothing', r.status === 201 && r.data.panNumber === null && r.data.eximCode === null);
  const blank = r.data.id;
  r = await call('POST', '/parties', { name: 'M10 Name Only' }, O);
  check('a party can still be added with only a name, as the type-ahead does', r.status === 201 && r.data.panNumber === null && r.data.eximCode === null);
  r = await call('POST', '/parties', { name: 'M10 Reception Adds' }, R);
  check('reception still cannot add parties', r.status === 403);
  r = await call('POST', '/parties', { name: 'M10 Twin Pan', panNumber: '987000123' }, O);
  check('two parties cannot share a PAN number', r.status === 409 && r.data.message.includes('PAN number'));
  r = await call('POST', '/parties', { name: 'M10 Twin Exim', eximCode: 'TEST-EXIM-0001' }, O);
  check('or an EXIM code', r.status === 409 && r.data.message.includes('EXIM code'));
  r = await call('PUT', `/parties/${himal}`, { name: 'M10 Himal Traders', panNumber: '987000123', eximCode: 'TEST-EXIM-0001', phone: '9800000002' }, O);
  check('a party can be saved again with its own PAN and EXIM', r.status === 200 && r.data.phone === '9800000002');
  r = await call('PUT', `/parties/${blank}`, { name: 'M10 Blank', panNumber: '987000123' }, O);
  check('and another party cannot take its PAN number', r.status === 409);

  // Who can see them
  r = await call('GET', '/parties?search=M10 Himal', null, O);
  check('the owner sees the PAN number, EXIM code and papers', r.data[0].panNumber === '987000123' && r.data[0].eximCode === 'TEST-EXIM-0001' && Array.isArray(r.data[0].documents));
  r = await call('GET', '/parties?search=M10 Himal', null, D);
  check('people who work with documents see them too', r.data[0].panNumber === '987000123');
  r = await call('GET', '/parties?search=M10 Himal', null, R);
  const recText = JSON.stringify(r.data);
  check('reception sees the name and phone only', r.data[0].name === 'M10 Himal Traders' && !/panNumber|eximCode|documents/.test(recText), recText);
  r = await call('PUT', `/parties/${himal}`, { name: 'M10 Himal Traders', panNumber: '987000123' }, R);
  check('and cannot change a party', r.status === 403);

  // Uploading the papers
  r = await send(himal, 'pan', O);
  check('the owner uploads the PAN document', r.status === 201 && r.data.kind === 'PAN' && r.data.originalName === 'paper.pdf' && r.data.sizeBytes === PDF.length);
  check('the answer never says where the file is kept', !JSON.stringify(r.data).includes('filePath') && !JSON.stringify(r.data).includes('parties/'));
  const panRow = await prisma.partyDocument.findFirst({ where: { partyId: himal, kind: 'PAN' } });
  check('it is stored under a random name in the party\'s own folder', new RegExp(`^parties/${himal}/[0-9a-f]{32}\\.pdf$`).test(panRow.filePath) && (await exists(path.join(config.uploadDir, panRow.filePath))));
  r = await send(himal, 'exim', O, { bytes: PNG, name: 'exim.png' });
  check('the EXIM code document uploads too, a picture is fine', r.status === 201 && r.data.kind === 'EXIM');
  r = await call('GET', '/parties?search=M10 Himal', null, O);
  check('the list shows both papers by name', r.data[0].documents.length === 2 && r.data[0].documents.some((d) => d.kind === 'PAN' && d.originalName === 'paper.pdf') && !JSON.stringify(r.data).includes('filePath'));
  r = await send(himal, 'tax', O);
  check('only pan and exim exist as kinds', r.status === 404);
  r = await send(himal, 'pan', O, { bytes: Buffer.from('MZ not a pdf at all'), name: 'fake.pdf' });
  check('a renamed file is caught by its content', r.status === 400);
  r = await send(himal, 'pan', O, { name: 'run.exe' });
  check('a type that is not allowed is refused', r.status === 400);
  await prisma.setting.upsert({ where: { key: 'upload.maxMb' }, update: { value: '1' }, create: { key: 'upload.maxMb', value: '1' } });
  r = await send(himal, 'pan', O, { bytes: Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(1.5 * 1024 * 1024)]) });
  check('the size limit from settings applies', r.status === 400 && r.data.message.includes('1 MB'));
  await prisma.setting.delete({ where: { key: 'upload.maxMb' } });
  r = await send(himal, 'pan', D);
  check('people who only work with documents cannot upload', r.status === 403);
  r = await send(himal, 'pan', R);
  check('reception cannot upload', r.status === 403);
  r = await send(himal, 'pan', null);
  check('uploading needs a login', r.status === 401);
  r = await send(999999, 'pan', O);
  check('an unknown party says so', r.status === 404);

  // A new upload replaces the old one
  r = await send(himal, 'pan', O, { bytes: PDF2, name: 'new-pan.pdf' });
  check('uploading again replaces the paper', r.status === 200 && r.data.originalName === 'new-pan.pdf');
  check('there is still one PAN paper, and the old file is gone from the disk', (await prisma.partyDocument.count({ where: { partyId: himal, kind: 'PAN' } })) === 1 && !(await exists(path.join(config.uploadDir, panRow.filePath))));

  // Downloading
  let res = await get(himal, 'pan', O);
  const bytes = Buffer.from(await res.arrayBuffer());
  check('the owner downloads the exact file under its own name', res.status === 200 && bytes.equals(PDF2) && res.headers.get('content-disposition').includes('new-pan.pdf'));
  res = await get(himal, 'exim', D);
  check('people who work with documents can download it', res.status === 200);
  res = await get(himal, 'pan', R);
  check('reception cannot', res.status === 403);
  res = await get(himal, 'pan', null);
  check('no login, no file', res.status === 401);
  res = await get(blank, 'pan', O);
  check('a party with no paper says so', res.status === 404);
  const dl = await prisma.auditLog.count({ where: { entity: 'PartyDocument', action: 'download' } });
  check('downloads are written to the audit log', dl >= 2);

  // Removing a paper
  r = await call('DELETE', `/parties/${himal}/documents/exim`, null, D);
  check('people who only work with documents cannot remove one', r.status === 403);
  const eximRow = await prisma.partyDocument.findFirst({ where: { partyId: himal, kind: 'EXIM' } });
  r = await call('DELETE', `/parties/${himal}/documents/exim`, null, O);
  check('the owner removes the EXIM paper', r.status === 200 && (await prisma.partyDocument.count({ where: { partyId: himal, kind: 'EXIM' } })) === 0);
  check('and its file is gone from the disk', !(await exists(path.join(config.uploadDir, eximRow.filePath))));
  r = await call('DELETE', `/parties/${himal}/documents/exim`, null, O);
  check('removing it again says it is not there', r.status === 404);

  // Deleting the party takes its files with it
  const folder = path.join(config.uploadDir, 'parties', String(himal));
  check('the party\'s folder holds the PAN file', await exists(folder));
  r = await call('DELETE', `/parties/${himal}`, null, O);
  check('a party with no shipments can be deleted', r.status === 200);
  check('its folder and papers are removed from the disk', !(await exists(folder)) && (await prisma.partyDocument.count({ where: { partyId: himal } })) === 0);

  // Audit and limits
  const logs = JSON.stringify(await prisma.auditLog.findMany({ where: { entity: 'PartyDocument' } }));
  check('uploads, replacements and removals are in the audit log', ['create', 'update', 'delete'].every((a) => logs.includes(`"action":"${a}"`)));
  check('the audit log never holds where a file is kept', !logs.includes('parties/'));
  r = await call('GET', '/upload-limits', null, R);
  check('anyone logged in can ask what files are allowed', r.status === 200 && r.data.allowed.includes('pdf') && r.data.maxMb === 10);
  r = await call('GET', '/upload-limits');
  check('but not without a login', r.status === 401);

  server.close();
  await cleanup();
  await settingsGuard.restore();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await settingsGuard.restore().catch(() => {}); await cleanup().catch(() => {}); process.exit(1); });
