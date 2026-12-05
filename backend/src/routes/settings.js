const express = require('express');
const path = require('path');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission } = require('../lib/permissions');
const { SETTINGS, setSetting, listForScreen } = require('../lib/settings');
const { send } = require('../lib/notify');
const scheduler = require('../lib/scheduler');

const router = express.Router();
router.use(requirePermission('settings.manage'));

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Returns a plain English problem, or nothing when the value is fine.
function check(key, value) {
  if (key === 'reminder.time' && !TIME.test(value)) return 'Enter the send time like 10:30.';
  if (key === 'backup.time' && !TIME.test(value)) return 'Enter the backup time like 02:00.';
  if (key === 'backup.keepDays' && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 365)) return 'Keep between 1 and 365 days of backups.';
  if (key === 'backup.dir' && value && !path.isAbsolute(value)) return 'Enter the full folder path for backups, like D:\\Backups.';
  if (key === 'invoice.nextNumber' && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 99999999)) return 'The next invoice number must be a whole number of at least 1.';
  if (key === 'company.email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid company email, like name@company.com.';
  return null;
}

router.get('/', async (req, res, next) => {
  try {
    res.json(await listForScreen());
  } catch (err) {
    next(err);
  }
});

// Send only the values that changed. A secret left out stays as it is.
router.put('/', async (req, res, next) => {
  try {
    const body = z.record(z.string(), z.string()).parse(req.body);
    const changed = [];
    // Check everything first, so one bad value does not leave the others half saved.
    for (const [key, value] of Object.entries(body)) {
      if (!SETTINGS[key]) return res.status(400).json({ message: `Unknown setting ${key}.` });
      // An empty password or key box means "keep what is saved". Boxes that show their value can be cleared.
      if (SETTINGS[key].secret && !SETTINGS[key].show && value === '') continue;
      const problem = check(key, value);
      if (problem) return res.status(400).json({ message: problem });
      changed.push(key);
    }
    for (const key of changed) await setSetting(key, body[key]);
    // Only key names are logged, never values.
    await prisma.logAction('update', 'Setting', null, { keys: changed });
    // A new time takes effect straight away.
    if (changed.includes('reminder.time')) await scheduler.reschedule('reminders');
    if (changed.includes('backup.time')) await scheduler.reschedule('backup');
    res.json({ message: 'Settings saved.', settings: await listForScreen() });
  } catch (err) {
    next(err);
  }
});

router.post('/test/:channel', async (req, res, next) => {
  try {
    const { to } = z.object({ to: z.string().min(1, 'Enter where to send the test') }).parse(req.body);
    await send({ channel: req.params.channel, to, subject: 'Mass Group CRM test', message: 'This is a test message from Mass Group CRM.' });
    res.json({ message: 'Test message sent.' });
  } catch (err) {
    if (err.name === 'ZodError') return next(err);
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
