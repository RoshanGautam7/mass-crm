const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');
const { STATUS_ORDER } = require('../lib/jobStatus');
const { DATE_TEXT, startOfDay } = require('../lib/dates');
const { ROW_COUNT, WORK_KEYS, startingValues, present, pdfModel } = require('../lib/reimbursable');
const { buildReimbursablePdf } = require('../lib/reimbursablePdf');

// The reimbursable expenses bill, beside the freight invoice. It holds prices, so it needs the selling
// permission like the invoice. It can be made once the shipment is billed.
const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });

const text = (max) => z.string().trim().max(max, `Keep this under ${max} letters`);
const body = z.object({
  billDate: z.string().regex(DATE_TEXT, 'Pick a valid date'),
  items: z.array(z.object({
    label: text(100),
    amount: z.number({ message: 'Amounts must be numbers' }).min(0, 'An amount cannot be negative').max(1e12, 'That amount is too large').nullable(),
  })).length(ROW_COUNT, `There must be ${ROW_COUNT} rows`),
  steamerBills: z.array(text(100)).length(3),
  workDetails: z.object(Object.fromEntries(WORK_KEYS.map((k) => [k, text(200)]))),
  billAttached: z.boolean(),
  pragyapanAttached: z.boolean(),
});

async function loadJob(req) {
  if (!req.access.canSeeSelling) throw fail(403, 'You do not have permission to see prices.');
  const id = Number(req.params.id);
  const job = await prisma.job.findFirst({ where: { id, createdAt: visibleFrom(req.access, 'jobs.view') }, include: { reimbursable: true } });
  if (!job) throw fail(404, 'Shipment not found.');
  return job;
}

const mustBeBilled = (job) => {
  if (STATUS_ORDER.indexOf(job.status) < STATUS_ORDER.indexOf('BILLED')) throw fail(400, 'The reimbursable bill is ready once the shipment is billed.');
};

const toData = (b) => ({
  billDate: startOfDay(b.billDate),
  items: b.items.map((r) => ({ label: r.label, amount: r.amount })),
  steamerBills: b.steamerBills,
  workDetails: b.workDetails,
  billAttached: b.billAttached,
  pragyapanAttached: b.pragyapanAttached,
});

// The bill, or { exists: false } with the values a new one would start with.
router.get('/:id/reimbursable', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const job = await loadJob(req);
    if (job.reimbursable) return res.json({ exists: true, ...present(job.reimbursable, job) });
    res.json({ exists: false, ready: STATUS_ORDER.indexOf(job.status) >= STATUS_ORDER.indexOf('BILLED') });
  } catch (err) { next(err); }
});

// Make the bill, filled in from the shipment.
router.post('/:id/reimbursable', requirePermission('jobs.create', 'jobs.status'), async (req, res, next) => {
  try {
    const job = await loadJob(req);
    mustBeBilled(job);
    if (job.reimbursable) throw fail(400, 'This shipment already has a reimbursable bill.');
    const start = startingValues(job);
    const row = await prisma.reimbursableBill.create({ data: { jobId: job.id, ...toData(start), createdById: req.user.id } });
    res.status(201).json({ exists: true, ...present(row, job) });
  } catch (err) { next(err); }
});

router.put('/:id/reimbursable', requirePermission('jobs.create', 'jobs.status'), async (req, res, next) => {
  try {
    const job = await loadJob(req);
    if (!job.reimbursable) throw fail(404, 'Make the reimbursable bill first.');
    const row = await prisma.reimbursableBill.update({ where: { jobId: job.id }, data: toData(body.parse(req.body)) });
    res.json({ exists: true, ...present(row, job) });
  } catch (err) { next(err); }
});

router.delete('/:id/reimbursable', requirePermission('jobs.create', 'jobs.status'), async (req, res, next) => {
  try {
    const job = await loadJob(req);
    if (!job.reimbursable) throw fail(404, 'There is no reimbursable bill to remove.');
    await prisma.reimbursableBill.delete({ where: { jobId: job.id } });
    res.json({ message: 'Removed.' });
  } catch (err) { next(err); }
});

router.get('/:id/reimbursable.pdf', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const job = await loadJob(req);
    if (!job.reimbursable) throw fail(404, 'Make the reimbursable bill first.');
    const buffer = await buildReimbursablePdf(await pdfModel(job.reimbursable, job));
    await prisma.logAction('reimbursable_download', 'Job', job.id, { format: 'pdf' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="reimbursable-${job.billNumber}.pdf"`);
    res.send(buffer);
  } catch (err) { next(err); }
});

module.exports = router;
