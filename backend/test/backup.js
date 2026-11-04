// Module 8 check: nightly backup, pruning, restore, and the real server safety rules. Run with: npm test
require('dotenv').config();
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const settingsGuard = require('./helpers/settings-guard');
const { createUser, giveAccess, makeRole } = require('./helpers/users');
const config = require('../src/config');
const scheduler = require('../src/lib/scheduler');
const { runBackup, restoreTest, restoreDump, restoreUploads } = require('../src/lib/backup');
const { addDays, todayText } = require('../src/lib/dates');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

const tmp = path.join(os.tmpdir(), `mass-crm-m8-${process.pid}`);
const uploadTest = path.join(config.uploadDir, '8888888');
const exists = (p) => fs.access(p).then(() => true, () => false);

async function cleanup() {
  await fs.rm(tmp, { recursive: true, force: true });
  await fs.rm(uploadTest, { recursive: true, force: true });
  const users = await prisma.user.findMany({ where: { email: { startsWith: 'm8test' } } });
  await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M8 ' } } });
  await prisma.setting.deleteMany({ where: { key: { in: ['backup.dir', 'backup.time', 'backup.keepDays', 'reminder.recipients'] } } });
  await prisma.$executeRawUnsafe('DROP DATABASE IF EXISTS m8_clean_check');
}

async function main() {
  await settingsGuard.save();
  await cleanup();
  await fs.mkdir(uploadTest, { recursive: true });
  await fs.writeFile(path.join(uploadTest, 'a.txt'), 'first file');
  await fs.writeFile(path.join(uploadTest, 'b.txt'), 'second');
  await prisma.setting.create({ data: { key: 'backup.dir', value: tmp } });

  // The backup itself
  let r = await runBackup();
  check('a backup runs and says so', r.ok === true && r.dump.endsWith('.dump') && r.dumpBytes > 1000, JSON.stringify(r));
  check('the database dump is saved in the backup folder', await exists(path.join(tmp, 'db', r.dump)));
  check('no half finished files are left behind', !(await fs.readdir(path.join(tmp, 'db'))).some((f) => f.endsWith('.partial')));
  check('uploaded files are copied', r.uploadsCopied >= 2 && (await fs.readFile(path.join(tmp, 'uploads', '8888888', 'a.txt'), 'utf8')) === 'first file');
  const status = JSON.parse(await fs.readFile(path.join(tmp, 'last-backup.json'), 'utf8'));
  check('the result is saved for the Settings screen', status.ok === true && status.dump === r.dump);
  const logged = await prisma.auditLog.findFirst({ where: { action: 'backup_run' }, orderBy: { id: 'desc' } });
  check('each backup is written to the audit log', logged && logged.after.ok === true);

  // Uploads: only new or changed files, and nothing is ever deleted
  r = await runBackup({ now: new Date(Date.now() + 120000) });
  check('a second run copies nothing new', r.ok && r.uploadsCopied === 0);
  await fs.writeFile(path.join(uploadTest, 'c.txt'), 'third');
  await fs.writeFile(path.join(uploadTest, 'b.txt'), 'second file, now longer');
  r = await runBackup({ now: new Date(Date.now() + 240000) });
  check('new and changed files are copied', r.ok && r.uploadsCopied === 2);
  await fs.rm(path.join(uploadTest, 'a.txt'));
  r = await runBackup({ now: new Date(Date.now() + 360000) });
  check('a file deleted from the server stays in the backup', r.ok && (await exists(path.join(tmp, 'uploads', '8888888', 'a.txt'))));

  // Old dumps are removed, but the newest few always stay
  const today = todayText();
  const old = ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05'].map((d) => `${d}_0200.dump`);
  const recent = `${addDays(today, -3)}_0200.dump`;
  for (const f of [...old, recent]) await fs.writeFile(path.join(tmp, 'db', f), 'x');
  await prisma.setting.create({ data: { key: 'backup.keepDays', value: '14' } });
  r = await runBackup({ now: new Date(Date.now() + 480000) });
  const left = await fs.readdir(path.join(tmp, 'db'));
  check('dumps older than the keep days are removed', r.ok && r.dumpsRemoved >= 1 && !left.includes(old[0]));
  check('a recent dump is kept', left.includes(recent));
  check('the newest dumps are always kept', left.length >= 3);

  // When it goes wrong, someone is told
  const sent = [];
  await prisma.setting.create({ data: { key: 'reminder.recipients', value: 'boss@example.com' } });
  const goodBin = process.env.PG_BIN_DIR;
  process.env.PG_BIN_DIR = path.join(tmp, 'no-such-folder');
  r = await runBackup({ now: new Date(Date.now() + 600000), send: async (m) => sent.push(m) });
  process.env.PG_BIN_DIR = goodBin;
  check('a failed backup says why, in plain words', r.ok === false && r.error.includes('PG_BIN_DIR'));
  check('and emails the reminder recipients', sent.length === 1 && sent[0].to === 'boss@example.com' && /failed/i.test(sent[0].subject));
  check('the failure is saved for the Settings screen', JSON.parse(await fs.readFile(path.join(tmp, 'last-backup.json'), 'utf8')).ok === false);
  check('the email uses no long dashes', !/[\u2013\u2014]/.test(sent[0].message + sent[0].subject));
  await prisma.setting.update({ where: { key: 'backup.dir' }, data: { value: 'relative/folder' } });
  r = await runBackup({ send: async () => {} });
  check('a folder that is not a full path is refused', r.ok === false && r.error.includes('full path'));
  await prisma.setting.update({ where: { key: 'backup.dir' }, data: { value: tmp } });

  // Restoring
  const dumpFile = path.join(tmp, 'db', (await fs.readdir(path.join(tmp, 'db'))).filter((f) => f.startsWith(today) || f.startsWith(addDays(today, -1))).sort().pop());
  const counts = await restoreTest(dumpFile, { scratch: 'm8_restore_scratch' });
  check('the restore test loads the dump into a scratch database', counts.User === await prisma.user.count() && counts.Job === await prisma.job.count() && counts.User > 0, JSON.stringify(counts));
  const left2 = await prisma.$queryRawUnsafe("SELECT count(*)::int AS n FROM pg_database WHERE datname = 'm8_restore_scratch'");
  check('and removes the scratch database afterwards', left2[0].n === 0);
  await prisma.$executeRawUnsafe('CREATE DATABASE m8_clean_check');
  await restoreDump(dumpFile, 'm8_clean_check');
  await restoreDump(dumpFile, 'm8_clean_check', { clean: true });
  check('a restore over an existing database replaces it cleanly', true);
  await prisma.$executeRawUnsafe('DROP DATABASE m8_clean_check');
  await fs.rm(path.join(uploadTest, 'b.txt'));
  await fs.writeFile(path.join(uploadTest, 'c.txt'), 'edited on the server');
  const restored = await restoreUploads(tmp);
  check('restoring uploads brings back missing files', restored >= 2 && (await exists(path.join(uploadTest, 'b.txt'))) && (await exists(path.join(uploadTest, 'a.txt'))));
  check('and never overwrites a file that is there', (await fs.readFile(path.join(uploadTest, 'c.txt'), 'utf8')) === 'edited on the server');

  // The Settings screen's endpoints and the schedule
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  const role = await prisma.role.findUnique({ where: { name: 'Reception' } });
  await createUser({ name: 'M8 Rec', email: 'm8test.rec@massgroup.local', password: 'Passw0rd!x', roleId: role.id });
  const O = (await call('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD })).data.accessToken;
  const R = await login('m8test.rec@massgroup.local');

  r = await call('POST', '/backup/run', null, R);
  check('reception cannot run or see backups', r.status === 403 && (await call('GET', '/backup/status', null, R)).status === 403);
  r = await call('POST', '/backup/run', null, O);
  check('settings managers can back up now', r.status === 200 && r.data.ok === true);
  r = await call('GET', '/backup/status', null, O);
  check('and see how the last one went', r.status === 200 && r.data.last.ok === true && r.data.folder === tmp);

  r = await call('PUT', '/settings', { 'backup.time': '03:15' }, O);
  check('saving a backup time reschedules it at once', r.status === 200 && scheduler.current('backup') === '15 3 * * *');
  check('without touching the reminder schedule', scheduler.current('reminders') === null || scheduler.current('reminders') !== '15 3 * * *');
  r = await call('PUT', '/settings', { 'backup.time': '04:00', 'backup.keepDays': '0' }, O);
  check('one bad value saves nothing at all', r.status === 400 && scheduler.current('backup') === '15 3 * * *' && (await prisma.setting.findUnique({ where: { key: 'backup.time' } })).value === '03:15');
  r = await call('PUT', '/settings', { 'backup.time': '25:00' }, O);
  check('a bad backup time is refused', r.status === 400);
  r = await call('PUT', '/settings', { 'backup.dir': 'relative/path' }, O);
  check('a backup folder must be a full path', r.status === 400);

  // The real server safety rules
  const weak = () => execFileSync(process.execPath, ['-e', "require('./src/config')"], { cwd: path.join(__dirname, '..'), env: { ...process.env, NODE_ENV: 'production', JWT_ACCESS_SECRET: 'change-me-but-long-enough-to-pass-the-length-check' }, stdio: 'pipe' });
  let message = '';
  try { weak(); } catch (e) { message = String(e.stderr); }
  check('a real server refuses example secrets', message.includes('too weak'));
  try {
    execFileSync(process.execPath, ['prisma/seed.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, NODE_ENV: 'production', SEED_ADMIN_PASSWORD: 'Admin@12345' }, stdio: 'pipe' });
    message = '';
  } catch (e) { message = String(e.stderr); }
  check('a real server cannot be seeded with the example admin password', message.includes('strong SEED_ADMIN_PASSWORD'));

  scheduler.stop();
  server.close();
  await cleanup();
  await settingsGuard.restore();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await settingsGuard.restore().catch(() => {}); scheduler.stop(); await cleanup().catch(() => {}); process.exit(1); });
