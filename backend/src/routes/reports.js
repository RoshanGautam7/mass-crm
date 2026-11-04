const express = require('express');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');
const { computeBill } = require('../lib/jobBill');
const { loadBillingWarnings } = require('../lib/reminders');
const { DATE_TEXT, startOfDay, endOfDay, todayText } = require('../lib/dates');

const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });
const round2 = (n) => Math.round(n * 100) / 100;

// Adds one shipment's numbers into a group. finalBill and profit are hidden by the server for people without permission.
function addTo(group, bill) {
  group.shipments += 1;
  group.finalBill = round2(group.finalBill + bill.finalBill);
  group.profit = round2(group.profit + bill.profit);
}

function groupBy(jobs, keyOf, nameOf) {
  const groups = new Map();
  for (const { job, bill } of jobs) {
    const key = keyOf(job);
    if (!groups.has(key)) groups.set(key, { id: key, name: nameOf(job), shipments: 0, finalBill: 0, profit: 0 });
    addTo(groups.get(key), bill);
  }
  // Ordered by count, never by money, so the order cannot reveal hidden numbers.
  return [...groups.values()].sort((a, b) => b.shipments - a.shipments || a.name.localeCompare(b.name));
}

// Shipments created between two dates (Nepal dates), with totals, profit per party and shipments per liner.
router.get('/', requirePermission('reports.view'), async (req, res, next) => {
  try {
    const today = todayText();
    const from = String(req.query.from || `${today.slice(0, 8)}01`);
    const to = String(req.query.to || today);
    if (!DATE_TEXT.test(from) || !DATE_TEXT.test(to)) throw fail(400, 'Pick a valid date range.');
    if (to < from) throw fail(400, 'The end date cannot be before the start date.');

    // The temporary access cutoff still applies.
    const cutoff = visibleFrom(req.access, 'reports.view');
    const start = cutoff && cutoff.gte > startOfDay(from) ? cutoff.gte : startOfDay(from);

    const rows = await prisma.job.findMany({
      where: { createdAt: { gte: start, lte: endOfDay(to) } },
      include: { party: { select: { id: true, name: true } }, liner: { select: { id: true, name: true } }, money: true, extraCharges: true },
    });
    const jobs = rows.map((job) => ({ job, bill: computeBill(job) }));

    const totals = { shipments: 0, finalBill: 0, profit: 0 };
    jobs.forEach(({ bill }) => addTo(totals, bill));

    res.json({
      from,
      to,
      totals,
      perParty: groupBy(jobs, (j) => j.partyId, (j) => j.party.name),
      perLiner: groupBy(jobs, (j) => j.linerId, (j) => j.liner.name),
      billing: await loadBillingWarnings({ jobWhere: { createdAt: cutoff } }),
    });
  } catch (err) { next(err); }
});

module.exports = router;
