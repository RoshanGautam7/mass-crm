const express = require('express');
const prisma = require('../db');
const { visibleFrom } = require('../lib/permissions');
const { computeBill } = require('../lib/jobBill');
const { loadDue, loadBillingWarnings } = require('../lib/reminders');
const { startOfDay, todayText } = require('../lib/dates');

const router = express.Router();

// The home screen. Each part is only filled in for people who may see it.
// Money (finalBill, profit) is removed by the server for people without the money permission.
router.get('/', async (req, res, next) => {
  try {
    const access = req.access;
    const out = {};

    if (access.has('jobs.view')) {
      const jobWhere = { createdAt: visibleFrom(access, 'jobs.view') };
      const counts = await prisma.job.groupBy({ by: ['status'], where: jobWhere, _count: { _all: true } });
      out.statusCounts = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
      out.upcoming = await loadDue({ jobWhere, includeFollowedUp: true, days: 7 });
      out.billing = await loadBillingWarnings({ jobWhere });

      const monthStart = startOfDay(`${todayText().slice(0, 8)}01`);
      const month = await prisma.job.findMany({
        where: { createdAt: { gte: jobWhere.createdAt && jobWhere.createdAt.gte > monthStart ? jobWhere.createdAt.gte : monthStart } },
        include: { money: true, extraCharges: true },
      });
      const bills = month.map(computeBill);
      out.thisMonth = {
        shipments: month.length,
        finalBill: Math.round(bills.reduce((s, b) => s + b.finalBill, 0) * 100) / 100,
        profit: Math.round(bills.reduce((s, b) => s + b.profit, 0) * 100) / 100,
      };
    }

    if (access.has('reminders.view')) {
      out.followUps = (await loadDue({ jobWhere: { createdAt: visibleFrom(access, 'reminders.view') } })).length;
    }
    res.json(out);
  } catch (err) { next(err); }
});

module.exports = router;
