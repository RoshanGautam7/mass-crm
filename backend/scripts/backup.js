// Runs one backup now, the same one the app runs every night. Run with: npm run backup
// Use this from the server's own scheduler (cron or Task Scheduler) if you want backups even when the app is stopped.
require('dotenv').config();
const { runBackup } = require('../src/lib/backup');

runBackup().then((r) => {
  if (r.ok) {
    console.log(`Backup done: ${r.dump} (${Math.round(r.dumpBytes / 1024)} KB), ${r.uploadsCopied} new uploaded files copied of ${r.uploadsTotal}.`);
    console.log(`Saved in ${r.folder}`);
    process.exit(0);
  }
  console.error(`Backup FAILED: ${r.error}`);
  process.exit(1);
});
