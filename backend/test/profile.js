// My profile: own details, photo, and the email staying with admins. Run with: npm test
require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');
const app = require('../src/app');
const prisma = require('../src/db');
const config = require('../src/config');
const { createUser } = require('./helpers/users');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
const PDF = Buffer.from('%PDF-1.4 not a photo');
const exists = (p) => fs.access(p).then(() => true, () => false);

async function cleanup() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: 'm12test' } }, select: { id: true } });
  for (const u of users) await fs.rm(path.join(config.uploadDir, 'avatars', String(u.id)), { recursive: true, force: true });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm12test' } } });
}

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const photo = async (token, bytes, name) => {
    const fd = new FormData();
    fd.append('file', new Blob([bytes]), name);
    const res = await fetch(`${base}/auth/me/photo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  const ownerRole = await prisma.role.findUnique({ where: { name: 'Owner' } });
  const recRole = await prisma.role.findUnique({ where: { name: 'Reception' } });

  const me = await createUser({ name: 'M12 Rita', email: 'm12test.rita@massgroup.local', roleId: recRole.id });
  await createUser({ name: 'M12 Owner', email: 'm12test.owner@massgroup.local', roleId: ownerRole.id });
  const T = await login('m12test.rita@massgroup.local');
  const O = await login('m12test.owner@massgroup.local');

  let r = await call('GET', '/auth/me', null, T);
  check('the profile starts with no phone, title or photo', r.data.phone === null && r.data.jobTitle === null && r.data.hasPhoto === false);

  r = await call('PUT', '/auth/me', { name: 'M12 Rita Shrestha', phone: '9800000000', jobTitle: 'Receptionist' }, T);
  check('anyone can change their own name, phone and job title', r.status === 200 && r.data.name === 'M12 Rita Shrestha' && r.data.phone === '9800000000' && r.data.jobTitle === 'Receptionist');
  r = await call('PUT', '/auth/me', { name: '   ' }, T);
  check('the name cannot be empty', r.status === 400);
  await call('PUT', '/auth/me', { name: 'M12 Rita Shrestha', email: 'm12test.hacker@massgroup.local' }, T);
  r = await call('GET', '/auth/me', null, T);
  check('the email cannot be changed from the profile', r.data.email === 'm12test.rita@massgroup.local');
  r = await call('PUT', '/auth/me', { name: 'M12 Rita Shrestha', phone: '', jobTitle: '' }, T);
  check('a phone and title can be cleared', r.data.phone === null && r.data.jobTitle === null);
  r = await call('GET', '/auth/me/access', null, T);
  check('the person can see their own access list', r.status === 200 && r.data.length === 1 && r.data[0].role === 'Reception' && r.data[0].permanent === true && r.data[0].status === 'active');
  r = await call('PUT', '/auth/me', { name: 'x' }, null);
  check('a login is needed', r.status === 401);

  r = await call('PUT', `/users/${me.id}`, { name: 'M12 Rita Shrestha', email: 'm12test.rita2@massgroup.local' }, T);
  check('a person without user management cannot change an email', r.status === 403);
  r = await call('PUT', `/users/${me.id}`, { name: 'M12 Rita Shrestha', email: 'm12test.rita2@massgroup.local' }, O);
  check('an owner can', r.status === 200 && r.data.email === 'm12test.rita2@massgroup.local');

  r = await photo(T, PDF, 'cv.pdf');
  check('a PDF is not accepted as a photo', r.status === 400);
  r = await photo(T, Buffer.from('MZ not an image'), 'face.png');
  check('a renamed file is not accepted either', r.status === 400);
  r = await photo(T, Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]), 'big.png');
  check('a photo over 3 MB is refused', r.status === 400 && r.data.message.includes('3 MB'));
  r = await photo(T, PNG, 'me.png');
  check('a picture is accepted', r.status === 200 && r.data.hasPhoto === true);
  const row = await prisma.user.findUnique({ where: { id: me.id } });
  check('stored under a random name, outside the web folders', /^avatars\/\d+\/[0-9a-f]{32}\.png$/.test(row.photoPath));
  const first = row.photoPath;

  let res = await fetch(`${base}/auth/me/photo`, { headers: { Authorization: `Bearer ${T}` } });
  const got = Buffer.from(await res.arrayBuffer());
  check('the person gets it back through the login check', res.status === 200 && res.headers.get('content-type').includes('image/png') && got.equals(PNG));
  res = await fetch(`${base}/auth/me/photo`);
  check('nobody without a login can', res.status === 401);
  res = await fetch(`${base}/auth/me/photo`, { headers: { Authorization: `Bearer ${O}` } });
  check('and another person does not get it from there', res.status === 404);

  await photo(T, PNG, 'again.png');
  const second = (await prisma.user.findUnique({ where: { id: me.id } })).photoPath;
  check('a new photo replaces the old file', second !== first && !(await exists(path.join(config.uploadDir, first))) && (await exists(path.join(config.uploadDir, second))));
  const audit = JSON.stringify(await prisma.auditLog.findMany({ where: { entity: 'User', entityId: String(me.id) } }));
  check('the file path never reaches the audit log', !audit.includes('avatars/'));

  r = await call('DELETE', '/auth/me/photo', null, T);
  check('the photo can be removed, from the disk too', r.status === 200 && r.data.hasPhoto === false && !(await exists(path.join(config.uploadDir, second))));

  await photo(T, PNG, 'last.png');
  const folder = path.join(config.uploadDir, 'avatars', String(me.id));
  r = await call('DELETE', `/users/${me.id}`, null, O);
  check('deleting the user removes their photo folder', r.status === 200 && !(await exists(folder)));

  server.close();
  await cleanup();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
