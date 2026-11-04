// The restore test. Loads the newest backup into a throwaway database, counts what came back, then removes it.
// Run with: npm run backup:test        (or give a dump file: npm run backup:test -- D:\Backups\db\2026-11-03_0200.dump)
// It never touches the real database. Do this before go live, and now and then after.
require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');
const { restoreTest, lastBackup } = require('../src/lib/backup');
const prisma = require('../src/db');

async function newestDump() {
  const { folder } = await lastBackup();
  const files = (await fs.readdir(path.join(folder, 'db')).catch(() => [])).filter((f) => f.endsWith('.dump')).sort();
  if (!files.length) throw new Error(`There are no backups in ${folder} yet. Run npm run backup first.`);
  return path.join(folder, 'db', files[files.length - 1]);
}

(async () => {
  const file = process.argv[2] ? path.resolve(process.argv[2]) : await newestDump();
  console.log(`Testing ${file}`);
  const restored = await restoreTest(file);
  const live = { User: await prisma.user.count(), Job: await prisma.job.count(), JobDocument: await prisma.jobDocument.count(), Party: await prisma.party.count(), Liner: await prisma.liner.count(), AuditLog: await prisma.auditLog.count() };
  console.log('\nTable          In the backup    In the live database');
  for (const table of Object.keys(restored)) console.log(`${table.padEnd(14)} ${String(restored[table]).padStart(13)}    ${String(live[table]).padStart(20)}`);
  console.log('\nThe numbers can differ a little, because work done after the backup is not in it.');
  if (restored.User < 1) throw new Error('The restored database has no users. Do not trust this backup.');
  console.log('RESTORE TEST PASSED. The backup can be loaded and has data.');
  process.exit(0);
})().catch((err) => {
  console.error(`RESTORE TEST FAILED: ${err.message}`);
  process.exit(1);
});
