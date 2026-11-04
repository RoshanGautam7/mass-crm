// Check for people changing their own password. Run with: npm test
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

const EMAIL = 'm9test.pw@massgroup.local';
const cleanup = () => prisma.user.deleteMany({ where: { email: { startsWith: 'm9test' } } });

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json() };
  };
  const role = await prisma.role.findUnique({ where: { name: 'Reception' } });
  const user = await createUser({ name: 'M9 Person', email: EMAIL, password: 'OldPassw0rd!', roleId: role.id });
  const login = async (password) => call('POST', '/auth/login', { email: EMAIL, password });

  const first = (await login('OldPassw0rd!')).data;
  const second = (await login('OldPassw0rd!')).data;
  const change = (body, token = first.accessToken) => call('POST', '/auth/change-password', body, token);

  let r = await call('POST', '/auth/change-password', { currentPassword: 'x', newPassword: 'NewPassw0rd!' });
  check('changing a password needs a login', r.status === 401);
  r = await change({ currentPassword: 'wrong', newPassword: 'NewPassw0rd!' });
  check('a wrong current password is refused', r.status === 400 && r.data.message.includes('current password'));
  r = await change({ currentPassword: 'OldPassw0rd!', newPassword: 'short' });
  check('a short new password is refused', r.status === 400);
  r = await change({ currentPassword: 'OldPassw0rd!', newPassword: 'OldPassw0rd!' });
  check('the same password again is refused', r.status === 400);
  check('and none of those changed anything', (await login('OldPassw0rd!')).status === 200);

  r = await change({ currentPassword: 'OldPassw0rd!', newPassword: 'NewPassw0rd!' });
  check('the password is changed', r.status === 200 && !!r.data.accessToken && !!r.data.refreshToken);
  const fresh = r.data;
  check('the old password no longer works', (await login('OldPassw0rd!')).status === 401);
  check('the new password works', (await login('NewPassw0rd!')).status === 200);
  r = await call('POST', '/auth/refresh', { refreshToken: first.refreshToken });
  check('other sessions are ended', r.status === 401);
  r = await call('POST', '/auth/refresh', { refreshToken: second.refreshToken });
  check('including ones on other computers', r.status === 401);
  r = await call('GET', '/auth/me', null, fresh.accessToken);
  check('this session carries on with the fresh tokens', r.status === 200);
  r = await call('POST', '/auth/refresh', { refreshToken: fresh.refreshToken });
  check('and the fresh refresh token works', r.status === 200);
  const saved = await prisma.user.findUnique({ where: { id: user.id } });
  check('the password is stored hashed', saved.passwordHash.startsWith('$2') && !saved.passwordHash.includes('NewPassw0rd'));
  const logs = await prisma.auditLog.findMany({ where: { action: 'password_change', entityId: String(user.id) } });
  check('the change is in the audit log, without any password', logs.length === 1 && !JSON.stringify(logs).includes('Passw0rd'));

  // Guessing the current password from a stolen session locks the account like logging in would
  const token = (await login('NewPassw0rd!')).data.accessToken;
  for (let i = 0; i < 5; i++) await change({ currentPassword: 'guess', newPassword: 'AnotherPassw0rd!' }, token);
  r = await change({ currentPassword: 'NewPassw0rd!', newPassword: 'AnotherPassw0rd!' }, token);
  check('five wrong guesses lock the account', r.status === 423);
  check('and the person cannot log in until it unlocks', (await login('NewPassw0rd!')).status === 423);

  await cleanup();
  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
