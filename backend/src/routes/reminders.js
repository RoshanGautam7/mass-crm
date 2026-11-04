const express = require('express');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');
const { loadDue, loadBillingWarnings, runDailyReminders } = require('../lib/reminders');
const { billingWindow } = require('../lib/billingWindow');
const { missingRequired } = require('../lib/requiredDocuments');
const { toDateText } = require('../lib/dates');

const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });

// Upcoming reminders (within 3 days, or overdue) and billing countdowns. No money in here.
// ?showAll=1 also lists reminders that were already followed up.
router.get('/', requirePermission('reminders.view'), async (req, res, next) => {
  try {
    const jobWhere = { createdAt: visibleFrom(req.access, 'reminders.view') };
    const reminders = await loadDue({ jobWhere, includeFollowedUp: req.query.showAll === '1' });
    const atBirgunj = await prisma.job.findMany({ where: { status: 'AT_BIRGUNJ', ...jobWhere }, include: { party: { select: { name: true } } } });
    const billing = atBirgunj
      .map((j) => ({ id: j.id, billNumber: j.billNumber, party: j.party.name, billingWindow: billingWindow(j) }))
      .filter((j) => j.billingWindow)
      .sort((a, b) => a.billingWindow.daysLeft - b.billingWindow.daysLeft);
    // Shipments that have left China but whose documentation is not signed off yet, oldest first.
    const departed = await prisma.job.findMany({
      where: { status: 'DEPARTED', documentsDoneAt: null, ...jobWhere },
      include: { party: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const documents = [];
    for (const j of departed) {
      documents.push({ id: j.id, billNumber: j.billNumber, party: j.party.name, etaIndia: j.etaIndia ? toDateText(j.etaIndia) : null, missing: await missingRequired(j) });
    }
    res.json({ reminders, billing, documents });
  } catch (err) { next(err); }
});

// Records who followed up and when. Reminders for that date stop.
router.post('/:id/follow-up', requirePermission('reminders.followup'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const reminder = await prisma.reminder.findFirst({
      where: { id, job: { createdAt: visibleFrom(req.access, 'reminders.view') } },
    });
    if (!reminder) throw fail(404, 'Reminder not found.');
    if (reminder.followedUp) throw fail(400, 'This reminder is already marked as followed up.');
    await prisma.reminder.update({ where: { id }, data: { followedUp: true, followedUpById: req.user.id, followedUpAt: new Date() } });
    res.json({ message: 'Marked as followed up.' });
  } catch (err) { next(err); }
});

// Sends the daily message now, for testing the setup.
router.post('/run-now', requirePermission('settings.manage'), async (req, res, next) => {
  try {
    res.json(await runDailyReminders());
  } catch (err) { next(err); }
});

module.exports = router;
