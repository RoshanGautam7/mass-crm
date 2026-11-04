// Quick end to end check of Module 1. Run with: npm test (needs the seed to have run).
require('dotenv').config();
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const settingsGuard = require('./helpers/settings-guard');
const { createUser, giveAccess, makeRole } = require('./helpers/users');
const { loadAccess } = require('../src/lib/permissions');
const { stripMoney } = require('../src/lib/money');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function main() {
  await settingsGuard.save();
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

  // Login
  let r = await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL, password: 'wrong' });
  check('wrong password is refused', r.status === 401);
  r = await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
  check('admin can log in', r.status === 200 && r.data.accessToken);
  const { accessToken, refreshToken } = r.data;
  check('admin is super admin', r.data.user.isSuperAdmin === true);

  r = await call('GET', '/settings');
  check('settings need a login', r.status === 401);

  // Refresh rotation
  r = await call('POST', '/auth/refresh', { refreshToken });
  check('refresh gives new tokens', r.status === 200 && r.data.refreshToken !== refreshToken);
  const again = await call('POST', '/auth/refresh', { refreshToken });
  check('old refresh token cannot be reused', again.status === 401);
  const token = r.data.accessToken;

  // Encrypted settings
  r = await call('PUT', '/settings', { 'smtp.password': 'super-secret-pass', 'smtp.host': 'smtp.test.local', 'reminder.time': '11:30' }, token);
  check('settings saved', r.status === 200);
  const raw = await prisma.setting.findUnique({ where: { key: 'smtp.password' } });
  check('secret is encrypted in the database', raw.encrypted && !raw.value.includes('super-secret-pass'));
  r = await call('GET', '/settings', null, token);
  const pw = r.data.find((s) => s.key === 'smtp.password');
  check('secret is never sent back', pw.isSet === true && pw.value === undefined && !JSON.stringify(r.data).includes('super-secret-pass'));
  const host = r.data.find((s) => s.key === 'smtp.host');
  check('the email server name is shown on the screen', host.secret === false && host.value === 'smtp.test.local');
  const rawHost = await prisma.setting.findUnique({ where: { key: 'smtp.host' } });
  check('but it is still encrypted in the database', rawHost.encrypted === true && !rawHost.value.includes('smtp.test.local'));
  r = await call('PUT', '/settings', { 'smtp.host': '', 'smtp.password': '' }, token);
  const afterClear = r.data.settings;
  check('clearing the server box clears it', afterClear.find((s) => s.key === 'smtp.host').value === '');
  check('an empty password box keeps the saved password', afterClear.find((s) => s.key === 'smtp.password').isSet === true && (await prisma.setting.findUnique({ where: { key: 'smtp.password' } })).encrypted === true);
  r = await call('PUT', '/settings', { 'reminder.time': '25:99' }, token);
  check('bad send time refused', r.status === 400);

  // Lockout
  const lockEmail = 'lock.test@massgroup.local';
  const role = await prisma.role.findUnique({ where: { name: 'Reception' } });
  await prisma.user.deleteMany({ where: { email: lockEmail } });
  const lockUser = await createUser({ name: 'Lock Test', email: lockEmail, password: 'Right@12345', roleId: role.id });
  for (let i = 0; i < 5; i++) await call('POST', '/auth/login', { email: lockEmail, password: 'nope' });
  r = await call('POST', '/auth/login', { email: lockEmail, password: 'Right@12345' });
  check('account locks after 5 wrong tries', r.status === 423);

  // Permissions: reception cannot open settings
  await prisma.user.update({ where: { id: lockUser.id }, data: { lockedUntil: null, failedLogins: 0 } });
  r = await call('POST', '/auth/login', { email: lockEmail, password: 'Right@12345' });
  const recToken = r.data.accessToken;
  r = await call('GET', '/settings', null, recToken);
  check('reception cannot open settings', r.status === 403);
  check('reception has no money permission', r.status === 403 && !(await loadAccess(lockUser.id)).canSeeCost);

  // Money stripping
  const sample = { id: 1, party: 'ABC', costPrice: '100.00', sellingPrice: '120.00', extraCharges: [{ label: 'x', cost: '5', sellingPrice: '8' }], profit: 20 };
  const none = stripMoney(sample, await loadAccess(lockUser.id));
  check('money removed for reception', !JSON.stringify(none).match(/costPrice|sellingPrice|profit|"cost"/) && none.party === 'ABC');
  const sellOnly = stripMoney(sample, { canSeeCost: false, canSeeSelling: true });
  check('selling only keeps selling, hides cost and profit', sellOnly.sellingPrice === '120.00' && sellOnly.costPrice === undefined && sellOnly.profit === undefined);
  const full = stripMoney(sample, { canSeeCost: true, canSeeSelling: true });
  check('full money access sees everything', full.costPrice === '100.00' && full.profit === 20);

  // Dated access and the cutoff
  const start = new Date(Date.now() - 86400000);
  const docsRole = await makeRole('Smoke Docs', ['documents.upload']);
  const asg = await giveAccess(lockUser.id, docsRole.id, start, new Date(Date.now() + 86400000));
  let acc = await loadAccess(lockUser.id);
  check('access works inside its dates', acc.has('documents.upload'));
  check('start date is the visibility cutoff', acc.cutoffFor('documents.upload')?.getTime() === start.getTime());
  check('role permission has no cutoff', acc.cutoffFor('jobs.view') === null);
  await prisma.userAccess.update({ where: { id: asg.id }, data: { endDate: new Date(Date.now() - 1000) } });
  acc = await loadAccess(lockUser.id);
  check('access stops after its end date', !acc.has('documents.upload'));

  // Audit
  const logs = await prisma.auditLog.findMany({ where: { entity: 'UserAccess', entityId: String(asg.id) } });
  check('create and update were logged automatically', logs.some((l) => l.action === 'create') && logs.some((l) => l.action === 'update'));
  const userLogs = await prisma.auditLog.findMany({ where: { entity: 'User', entityId: String(lockUser.id) } });
  check('password hash never appears in the audit log', !JSON.stringify(userLogs).includes('passwordHash'));
  r = await call('GET', '/audit?limit=5', null, token);
  check('super admin can read the audit log', r.status === 200 && r.data.length > 0);

  // Clean up
  await prisma.user.delete({ where: { id: lockUser.id } });
  await prisma.role.delete({ where: { id: docsRole.id } });
  await prisma.setting.deleteMany({ where: { key: { in: ['smtp.password', 'smtp.host', 'reminder.time'] } } });

  server.close();
  await settingsGuard.restore();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await settingsGuard.restore().catch(() => {}); process.exit(1); });
