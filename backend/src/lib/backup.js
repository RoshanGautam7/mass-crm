const fs = require('fs/promises');
const path = require('path');
const { execFile } = require('child_process');
const config = require('../config');
const prisma = require('../db');
const { getSetting } = require('./settings');
const { toDateText, todayText, addDays } = require('./dates');
const notify = require('./notify');

// Backups, kept simple:
//   <backup folder>/db/2026-11-03_0200.dump   one database dump per night, oldest ones pruned
//   <backup folder>/uploads/...               a copy of every uploaded file. It only ever adds, never deletes,
//                                             so a document removed by mistake can still be found here.
//   <backup folder>/last-backup.json          how the last run went
const DEFAULT_DIR = path.resolve(__dirname, '..', '..', '..', 'backups');
const KEEP_AT_LEAST = 3;
let running = false;

const fail = (message) => Object.assign(new Error(message), { status: 400 });

// ---------- PostgreSQL tools ----------

// Connection details come from DATABASE_URL. The password goes in the environment, never on the command line.
function dbConnection() {
  const url = new URL(process.env.DATABASE_URL);
  return {
    host: url.hostname,
    port: url.port || '5432',
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

// PG_BIN_DIR in .env points at the PostgreSQL bin folder. Without it the tools must be on the PATH.
function pgTool(name) {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  return process.env.PG_BIN_DIR ? path.join(process.env.PG_BIN_DIR, file) : file;
}

function run(tool, args, password) {
  return new Promise((resolve, reject) => {
    execFile(pgTool(tool), args, { env: { ...process.env, PGPASSWORD: password || '' }, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      if (err.code === 'ENOENT') return reject(new Error(`Could not find ${tool}. Set PG_BIN_DIR in the .env file to the PostgreSQL bin folder.`));
      reject(new Error(`${tool} failed: ${String(stderr || err.message).trim().split('\n')[0]}`));
    });
  });
}

const target = (c) => ['-h', c.host, '-p', c.port, '-U', c.user];

// ---------- Settings ----------

async function backupSettings() {
  const dir = (await getSetting('backup.dir')) || DEFAULT_DIR;
  if (!path.isAbsolute(dir)) throw fail('The backup folder must be a full path, like D:\\Backups.');
  return { dir, keepDays: Number(await getSetting('backup.keepDays')) || 14 };
}

// ---------- The pieces of a backup ----------

const stampOf = (now) => `${toDateText(now)}_${new Date(now.getTime() + (5 * 60 + 45) * 60000).toISOString().slice(11, 16).replace(':', '')}`;

async function dumpDatabase(dir, now) {
  const c = dbConnection();
  await fs.mkdir(path.join(dir, 'db'), { recursive: true });
  const final = path.join(dir, 'db', `${stampOf(now)}.dump`);
  const partial = `${final}.partial`;
  try {
    await run('pg_dump', [...target(c), '-d', c.database, '-Fc', '--no-owner', '-f', partial], c.password);
    // A dump that cannot be read back is worth nothing. Check it before keeping it.
    await run('pg_restore', ['--list', partial], c.password);
    await fs.rename(partial, final);
  } catch (err) {
    await fs.rm(partial, { force: true });
    throw err;
  }
  return { file: final, bytes: (await fs.stat(final)).size };
}

// Copies files that are new or different. Never deletes anything from the backup.
async function mirrorUploads(dir) {
  const from = config.uploadDir;
  const to = path.join(dir, 'uploads');
  const result = { copied: 0, total: 0 };
  const entries = await fs.readdir(from, { recursive: true, withFileTypes: true }).catch((err) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const source = path.join(entry.parentPath, entry.name);
    const copy = path.join(to, path.relative(from, source));
    result.total += 1;
    const [a, b] = await Promise.all([fs.stat(source), fs.stat(copy).catch(() => null)]);
    if (b && b.size === a.size) continue;
    await fs.mkdir(path.dirname(copy), { recursive: true });
    await fs.copyFile(source, copy);
    result.copied += 1;
  }
  return result;
}

// Removes dumps older than keepDays, but always keeps the newest few.
async function pruneDumps(dir, keepDays, now) {
  const files = (await fs.readdir(path.join(dir, 'db')).catch(() => [])).filter((f) => f.endsWith('.dump')).sort().reverse();
  const oldest = addDays(todayText(now), -keepDays);
  let removed = 0;
  for (const [i, file] of files.entries()) {
    if (i >= KEEP_AT_LEAST && file.slice(0, 10) < oldest) {
      await fs.rm(path.join(dir, 'db', file), { force: true });
      removed += 1;
    }
  }
  return removed;
}

// ---------- The nightly job ----------

async function emailProblem(send, message) {
  try {
    const { emailRecipients } = require('./reminders');
    for (const to of await emailRecipients()) {
      await send({ channel: 'email', to, subject: 'Mass Group CRM: the nightly backup failed', message: `The nightly backup did not finish.\n\n${message}\n\nPlease check the server. Until this is fixed there is no fresh backup.` });
    }
  } catch {
    // The alert is best effort. The failure is also on the Settings screen and in the audit log.
  }
}

// Never throws. Returns { ok, at, ... } and saves it for the Settings screen.
async function runBackup({ now = new Date(), send = notify.send } = {}) {
  if (running) return { ok: false, at: now, error: 'A backup is already running.' };
  running = true;
  let dir;
  try {
    const settings = await backupSettings();
    dir = settings.dir;
    await fs.mkdir(dir, { recursive: true });
    const dump = await dumpDatabase(dir, now);
    const uploads = await mirrorUploads(dir);
    const pruned = await pruneDumps(dir, settings.keepDays, now);
    const result = { ok: true, at: now, dump: path.basename(dump.file), dumpBytes: dump.bytes, uploadsCopied: uploads.copied, uploadsTotal: uploads.total, dumpsRemoved: pruned, folder: dir };
    await fs.writeFile(path.join(dir, 'last-backup.json'), JSON.stringify(result, null, 2));
    await prisma.logAction('backup_run', 'Backup', null, { ok: true, dump: result.dump, uploadsCopied: uploads.copied });
    return result;
  } catch (err) {
    const result = { ok: false, at: now, error: err.message, folder: dir };
    if (dir) await fs.writeFile(path.join(dir, 'last-backup.json'), JSON.stringify(result, null, 2)).catch(() => {});
    await prisma.logAction('backup_run', 'Backup', null, { ok: false, error: err.message }).catch(() => {});
    await emailProblem(send, err.message);
    return result;
  } finally {
    running = false;
  }
}

// What the Settings screen shows.
async function lastBackup() {
  const { dir } = await backupSettings();
  const last = await fs.readFile(path.join(dir, 'last-backup.json'), 'utf8').then(JSON.parse, () => null);
  return { folder: dir, last };
}

// ---------- Restoring ----------

// Loads a dump into the named database. clean = replace what is there (used for a real restore).
async function restoreDump(file, database, { clean = false } = {}) {
  const c = dbConnection();
  await run('pg_restore', [...target(c), '-d', database, '--no-owner', '--no-privileges', ...(clean ? ['--clean', '--if-exists'] : []), file], c.password);
}

// Copies back any uploaded file the live folder is missing.
async function restoreUploads(dir) {
  const from = path.join(dir, 'uploads');
  const entries = await fs.readdir(from, { recursive: true, withFileTypes: true }).catch(() => []);
  let restored = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const source = path.join(entry.parentPath, entry.name);
    const live = path.join(config.uploadDir, path.relative(from, source));
    if (await fs.stat(live).catch(() => null)) continue;
    await fs.mkdir(path.dirname(live), { recursive: true });
    await fs.copyFile(source, live);
    restored += 1;
  }
  return restored;
}

// The restore test: loads a dump into a throwaway database, counts what came back, then removes it.
async function restoreTest(file, { scratch = 'mass_crm_restore_test' } = {}) {
  const c = dbConnection();
  const sql = (database, text) => run('psql', [...target(c), '-d', database, '-tAc', text], c.password);
  await run('psql', [...target(c), '-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${scratch}`], c.password);
  await run('psql', [...target(c), '-d', 'postgres', '-c', `CREATE DATABASE ${scratch}`], c.password);
  try {
    await restoreDump(file, scratch);
    const counts = {};
    for (const table of ['User', 'Job', 'JobDocument', 'Party', 'Liner', 'AuditLog']) {
      counts[table] = Number((await sql(scratch, `SELECT count(*) FROM "${table}"`)).trim());
    }
    return counts;
  } finally {
    await run('psql', [...target(c), '-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${scratch}`], c.password).catch(() => {});
  }
}

module.exports = { runBackup, lastBackup, restoreDump, restoreUploads, restoreTest, dbConnection, DEFAULT_DIR, KEEP_AT_LEAST };
