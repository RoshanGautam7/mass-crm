const express = require('express');
const { requirePermission } = require('../lib/permissions');
const { runBackup, lastBackup } = require('../lib/backup');
const scheduler = require('../lib/scheduler');

const router = express.Router();
router.use(requirePermission('settings.manage'));

// How the last backup went, and where backups go. Shown on the Settings screen.
router.get('/status', async (req, res, next) => {
  try {
    res.json({ ...(await lastBackup()), schedule: scheduler.current('backup') });
  } catch (err) {
    // A bad folder setting should show up as a message on the screen, not break it.
    res.json({ folder: null, last: null, problem: err.message, schedule: scheduler.current('backup') });
  }
});

router.post('/run', async (req, res, next) => {
  try {
    res.json(await runBackup());
  } catch (err) { next(err); }
});

module.exports = router;
