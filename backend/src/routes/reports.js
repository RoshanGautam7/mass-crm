const express = require('express');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');
const { computeBill } = require('../lib/jobBill');
const { loadBillingWarnings } = require('../lib/reminders');
const { DATE_TEXT, startOfDay, endOfDay, todayText, toDateText } = require('../lib/dates');
const { buildTrackingWorkbook } = require('../lib/excelReports');

const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });

const STATUS_LABEL = {
  CONFIRMED: 'Confirmed', DEPARTED: 'Departed', AT_INDIA_PORT: 'At India port', AT_BIRGUNJ: 'At Birgunj',
  BILLED: 'Billed', AT_FACTORY: 'At factory', UNLOADED: 'Unloaded', COMPLETE: 'Complete',
};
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

// The shipment tracking register as an Excel file. It has no money, so anyone who can see shipments can download it.
// The temporary access cutoff by created date still applies.
router.get('/tracking.xlsx', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const jobs = await prisma.job.findMany({
      where: {
        createdAt: visibleFrom(req.access, 'jobs.view'),
        ...(req.query.status ? { status: String(req.query.status) } : {}),
      },
      include: {
        party: { select: { name: true } },
        liner: { select: { name: true } },
        departurePort: { select: { name: true } },
        indiaPort: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });

    const dt = (d) => (d ? toDateText(d) : '');
    const headers = [
      'SN', 'JOB NO', 'CARRIER', 'IGM', 'CI SUBMISSION', 'SHIPPER', 'CONSIGNEE', 'BOOKING BY', 'COMMODITY',
      'NO OF CONT (20)', 'NO OF CONT (40)', 'LCL', 'CONTAINER FILL',
      'LC/TT/BANK DOC NO', 'LC DATE', 'MBL NO', 'HBL NO',
      'ETD', 'ETA', 'POL', 'POD', 'MODE', 'LATEST STATUS',
      'KOLKATA DOC RECEIVED', 'BHAIRAHAWA DOC RECEIVED', 'CONTAINER NO',
      'FREE TIME', 'CUSTOM CLEARED', 'TRUCK REACHED WAREHOUSE', 'DISCHARGE OF EMPTY TRUCK', 'EMPTY CONTAINER DEPOSIT DATE', 'REMARKS',
    ];
    const bookingLabel = { MASS: 'MASS', PARTY: 'PARTY' };
    const rows = jobs.map((j, i) => {
      const is20 = String(j.containerSize || '').trim().startsWith('20');
      const customCleared = [dt(j.customClearedDate), j.customClearedRef].filter(Boolean).join(' ');
      return [
        i + 1, j.jobNo || '', j.liner.name, j.igmNo || '', dt(j.ciSubmissionDate), j.shipperName || '', j.party.name,
        bookingLabel[j.bookingBy] || '', j.commodity || '',
        is20 ? j.quantity : '', is20 ? '' : j.quantity, j.isLcl ? 'LCL' : 'FCL', j.containerFill || '',
        j.lcTtBankDocNo || '', dt(j.lcDate), j.mblNo || '', j.hblNo || '',
        dt(j.etd), dt(j.etaIndia), j.departurePort.name, j.indiaPort.name, j.transportMode === 'ROAD' ? 'ROAD' : 'RAIL',
        j.latestStatus || STATUS_LABEL[j.status] || j.status,
        dt(j.kolkataDocReceivedDate), dt(j.bhairahawaDocReceivedDate), j.containerNo || '',
        j.freeTime || '', customCleared, dt(j.truckReachedWarehouseDate), dt(j.emptyTruckDischargeDate), dt(j.emptyContainerDepositDate), j.remarks || '',
      ];
    });

    const buffer = await buildTrackingWorkbook({ headers, rows });
    await prisma.logAction('tracking_download', 'Job', null, { count: rows.length });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="tracking-register-${todayText()}.xlsx"`);
    res.send(buffer);
  } catch (err) { next(err); }
});

module.exports = router;
