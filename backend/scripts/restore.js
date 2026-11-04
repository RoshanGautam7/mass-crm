// Puts a backup back. THIS REPLACES THE LIVE DATABASE. Stop the app first.
//   npm run restore -- D:\Backups\db\2026-11-03_0200.dump --yes
// Without --yes it only explains what it would do. Uploaded files are copied back from the backup folder's
// uploads copy, but only the ones that are missing, so nothing is overwritten.
require('dotenv').config();
const path = require('path');
const { restoreDump, restoreUploads, dbConnection } = require('../src/lib/backup');

(async () => {
  const args = process.argv.slice(2);
  const confirmed = args.includes('--yes');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) throw new Error('Say which backup to restore, for example: npm run restore -- D:\\Backups\\db\\2026-11-03_0200.dump --yes');

  const dump = path.resolve(file);
  const backupFolder = path.resolve(dump, '..', '..');
  const { database } = dbConnection();
  console.log(`Backup to restore:   ${dump}`);
  console.log(`Database to replace: ${database}`);
  console.log(`Uploaded files from: ${path.join(backupFolder, 'uploads')} (missing ones only)`);
  if (!confirmed) {
    console.log('\nNothing was changed. Stop the app, then run the same command again with --yes to go ahead.');
    process.exit(1);
  }

  await restoreDump(dump, database, { clean: true });
  console.log('Database restored.');
  console.log(`${await restoreUploads(backupFolder)} uploaded files copied back.`);
  console.log('Done. Start the app again and check a few shipments and documents.');
  process.exit(0);
})().catch((err) => {
  console.error(`RESTORE FAILED: ${err.message}`);
  process.exit(1);
});
