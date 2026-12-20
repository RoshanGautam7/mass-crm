const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');
const { computeBill } = require('../lib/jobBill');
const { DATE_TEXT, startOfDay, toDateText } = require('../lib/dates');
const { STATUS_ORDER } = require('../lib/jobStatus');
const { billingWindow } = require('../lib/billingWindow');
const { syncReminders, loadForJob } = require('../lib/reminders');
const { missingRequired } = require('../lib/requiredDocuments');
const { removeFolder } = require('../lib/uploads');
const { toMiti } = require('../lib/nepaliDate');
const { ensureInvoiceNumber, invoiceData } = require('../lib/invoice');
const { buildInvoiceWorkbook } = require('../lib/excelReports');
const { buildInvoicePdf } = require('../lib/invoicePdf');

const router = express.Router();

const fail = (status, message) => Object.assign(new Error(message), { status });

// ---------- Validation ----------

const optionalDate = z.string().regex(DATE_TEXT, 'Pick a valid date').nullable().optional().or(z.literal('').transform(() => null));
const amount = z.coerce.number({ message: 'Enter an amount' }).min(0, 'Amounts cannot be negative').max(99999999999, 'That amount is too large');
// Optional free text for the tracking register and invoice. Trimmed, empty becomes nothing.
const optText = z.string().trim().max(200, 'That entry is too long').optional().nullable().transform((v) => v || null);
const optLong = z.string().trim().max(2000, 'That text is too long').optional().nullable().transform((v) => v || null);

const moneyBody = z.object({
  costPrice: amount,
  sellingPrice: amount,
  roadCost: amount.optional().default(0),
  roadSelling: amount.optional().default(0),
  customsByUs: z.boolean().optional().default(false),
  customsCost: amount.optional().default(0),
  customsMgmtFee: amount.optional().default(0),
});

const jobBody = z.object({
  billNumber: z.string().trim().min(1, 'Enter the liner bill number'),
  partyId: z.number({ message: 'Choose the party' }).int(),
  linerId: z.number({ message: 'Choose the liner' }).int(),
  shipmentTypeId: z.number({ message: 'Choose the shipment type' }).int(),
  containerSize: z.string().trim().min(1, 'Choose the container size'),
  quantity: z.number({ message: 'Enter the quantity' }).int().min(1, 'The quantity must be at least 1'),
  departurePortId: z.number({ message: 'Choose the departure port' }).int(),
  indiaPortId: z.number({ message: 'Choose the India port' }).int(),
  borderEntry: z.enum(['BIRGUNJ', 'NEPALGUNJ'], { message: 'Choose the border entry' }),
  transportMode: z.enum(['RAIL', 'ROAD'], { message: 'Choose rail or road' }),
  etd: optionalDate,
  etaIndia: optionalDate,
  etaBirgunj: optionalDate,
  lcDate: optionalDate,
  isLcl: z.boolean().optional().default(false),
  containerFill: optText,
  bookingBy: z.enum(['MASS', 'PARTY'], { message: 'Choose who booked the shipment' }).nullable().optional().or(z.literal('').transform(() => null)),
  remarks: optLong,
  // true: the cost and selling price are final, nothing is added later.
  // false: extra charges can be added at the India port and at Birgunj. Left out on an edit, it stays as it is.
  priceFinal: z.boolean().optional(),
  money: moneyBody.optional(),
  // Tracking register (all optional). References as text, movements as dates.
  jobNo: optText,
  igmNo: optText,
  ciSubmissionDate: optionalDate,
  shipperName: optText,
  mblNo: optText,
  hblNo: optText,
  lcTtBankDocNo: optText,
  containerNo: optText,
  latestStatus: optLong,
  docReceivedDate: optionalDate,
  kolkataDocReceivedDate: optionalDate,
  bhairahawaDocReceivedDate: optionalDate,
  freeTime: optText,
  customClearedDate: optionalDate,
  customClearedRef: optText,
  truckReachedWarehouseDate: optionalDate,
  emptyTruckDischargeDate: optionalDate,
  emptyContainerDepositDate: optionalDate,
  commodity: optLong,
  // Freight invoice (the number itself is assigned by the server when the shipment is billed).
  invoiceDate: optionalDate,
  transactionDate: optionalDate,
  mop: optText,
  invoiceRemarks: optLong,
}).superRefine((b, ctx) => {
  const add = (message) => ctx.addIssue({ code: 'custom', message });
  if (b.etd && b.etaIndia && b.etaIndia < b.etd) add('The India port arrival cannot be before the departure date');
  if (b.etaIndia && b.etaBirgunj && b.etaBirgunj < b.etaIndia) add('The Birgunj arrival cannot be before the India port arrival');
});

const chargeBody = z.object({
  stage: z.enum(['INDIA_PORT', 'BIRGUNJ'], { message: 'Choose the stage' }),
  label: z.string().trim().min(1, 'Enter a name for the charge'),
  cost: amount,
  sellingPrice: amount,
});

// Road money only counts for road jobs, and customs money only when we handle customs.
function tidyMoney(mode, m) {
  return {
    costPrice: m.costPrice,
    sellingPrice: m.sellingPrice,
    roadCost: mode === 'ROAD' ? m.roadCost : 0,
    roadSelling: mode === 'ROAD' ? m.roadSelling : 0,
    customsByUs: m.customsByUs,
    customsCost: m.customsByUs ? m.customsCost : 0,
    customsMgmtFee: m.customsByUs ? m.customsMgmtFee : 0,
  };
}

async function checkPorts({ departurePortId, indiaPortId }) {
  const [dep, ind] = await Promise.all([
    prisma.port.findUnique({ where: { id: departurePortId } }),
    prisma.port.findUnique({ where: { id: indiaPortId } }),
  ]);
  if (!dep || dep.type !== 'CHINA_DEPARTURE') throw fail(400, 'The departure port must be a China port.');
  if (!ind || ind.type !== 'INDIA_ARRIVAL') throw fail(400, 'The India port must be an India arrival port.');
}

// ---------- Shaping what goes out ----------

const include = {
  party: { select: { id: true, name: true, panNumber: true, eximCode: true } },
  liner: { select: { id: true, name: true } },
  shipmentType: { select: { id: true, name: true } },
  departurePort: { select: { id: true, name: true } },
  indiaPort: { select: { id: true, name: true } },
  money: true,
  extraCharges: { orderBy: { id: 'asc' } },
};

const dateOut = (d) => (d ? toDateText(d) : null);
const moneyOut = (m) => m && {
  costPrice: Number(m.costPrice), sellingPrice: Number(m.sellingPrice),
  roadCost: Number(m.roadCost), roadSelling: Number(m.roadSelling),
  customsByUs: m.customsByUs, customsCost: Number(m.customsCost), customsMgmtFee: Number(m.customsMgmtFee),
};
const chargeOut = (c) => ({ id: c.id, stage: c.stage, label: c.label, cost: Number(c.cost), sellingPrice: Number(c.sellingPrice) });

// A party's PAN and EXIM code are for people who manage master data or work with documents, the same rule
// the parties screen uses. Everyone else who can see shipments sees the party name only.
function shapeParty(party, access) {
  if (!party) return party;
  if (access && (access.has('master.manage') || access.has('documents.view'))) return party;
  const { panNumber, eximCode, ...rest } = party;
  return rest;
}

// Money keys are removed later for people without permission, in one place (lib/money.js).
function shape(job, detail, access) {
  const { money, extraCharges, ...rest } = job;
  const bill = computeBill(job);
  const out = {
    ...rest,
    party: shapeParty(job.party, access),
    etd: dateOut(job.etd),
    etaIndia: dateOut(job.etaIndia),
    etaBirgunj: dateOut(job.etaBirgunj),
    lcDate: dateOut(job.lcDate),
    // Tracking and invoice dates go out as day text, like the ETDs above.
    ciSubmissionDate: dateOut(job.ciSubmissionDate),
    docReceivedDate: dateOut(job.docReceivedDate),
    kolkataDocReceivedDate: dateOut(job.kolkataDocReceivedDate),
    bhairahawaDocReceivedDate: dateOut(job.bhairahawaDocReceivedDate),
    customClearedDate: dateOut(job.customClearedDate),
    truckReachedWarehouseDate: dateOut(job.truckReachedWarehouseDate),
    emptyTruckDischargeDate: dateOut(job.emptyTruckDischargeDate),
    emptyContainerDepositDate: dateOut(job.emptyContainerDepositDate),
    transactionDate: dateOut(job.transactionDate),
    invoiceDate: dateOut(job.invoiceDate),
    invoiceMiti: toMiti(job.invoiceDate),
    finalBill: bill.finalBill,
    profit: bill.profit,
    billingWindow: billingWindow(job),
  };
  if (detail) {
    out.money = moneyOut(money);
    out.extraCharges = extraCharges.map(chargeOut);
  }
  return out;
}

async function findVisible(req, id) {
  const job = await prisma.job.findFirst({
    where: { id, createdAt: visibleFrom(req.access, 'jobs.view') },
    include,
  });
  if (!job) throw fail(404, 'Shipment not found.');
  return job;
}

// ---------- Reading ----------

router.get('/', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const { q, status, partyId, linerId } = req.query;
    const search = String(q || '').trim();
    const jobs = await prisma.job.findMany({
      where: {
        createdAt: visibleFrom(req.access, 'jobs.view'),
        ...(status ? { status: String(status) } : {}),
        ...(partyId ? { partyId: Number(partyId) } : {}),
        ...(linerId ? { linerId: Number(linerId) } : {}),
        ...(search ? { OR: [{ billNumber: { contains: search, mode: 'insensitive' } }, { party: { name: { contains: search, mode: 'insensitive' } } }] } : {}),
      },
      include,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    res.json(jobs.map((j) => shape(j, false, req.access)));
  } catch (err) { next(err); }
});

// ---------- Deleted shipments ----------

const DELETE_CATEGORIES = {
  MISTAKE: 'Entered by mistake',
  DUPLICATE: 'Duplicate of another shipment',
  WRONG_DETAILS: 'Wrong party or shipment details',
  CANCELLED: 'The customer cancelled the deal',
  OTHER: 'Another reason',
};

// A clear reason is required, so anyone looking later can see why. Both a reason type and a written explanation.
const deleteBody = z.object({
  category: z.enum(Object.keys(DELETE_CATEGORIES), { message: 'Choose why this shipment is being deleted' }),
  reason: z.string().trim().min(10, 'Explain the reason in at least 10 characters, so it is clear later').max(500, 'Keep the reason under 500 characters'),
});

// Who deleted what, when and why. The shipment itself is gone. People with the money permission also see its prices.
router.get('/deleted', requirePermission('jobs.delete', 'audit.view'), async (req, res, next) => {
  try {
    const key = req.access.has('jobs.delete') ? 'jobs.delete' : 'audit.view';
    const rows = await prisma.deletedShipment.findMany({
      where: { jobCreatedAt: visibleFrom(req.access, key) },
      orderBy: { deletedAt: 'desc' },
      take: 500,
    });
    const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.deletedById).filter(Boolean) } }, select: { id: true, name: true } });
    const nameOf = Object.fromEntries(users.map((u) => [u.id, u.name]));
    res.json(rows.map((r) => ({
      id: r.id,
      billNumber: r.billNumber,
      partyName: r.partyName,
      status: r.status,
      category: r.category,
      categoryLabel: DELETE_CATEGORIES[r.category] || r.category,
      reason: r.reason,
      snapshot: r.snapshot,
      jobCreatedAt: r.jobCreatedAt,
      deletedAt: r.deletedAt,
      deletedBy: nameOf[r.deletedById] || null,
    })));
  } catch (err) { next(err); }
});

router.get('/:id', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const job = await findVisible(req, Number(req.params.id));
    const history = await prisma.auditLog.findMany({
      where: { entity: 'Job', entityId: String(job.id), action: { in: ['create', 'status_change', 'documentation_complete', 'documentation_reopened'] } },
      orderBy: { createdAt: 'asc' },
    });
    const userIds = [...new Set([...history.map((h) => h.userId), job.documentsDoneById].filter(Boolean))];
    const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    const nameOf = Object.fromEntries(users.map((u) => [u.id, u.name]));
    res.json({
      ...shape(job, true, req.access),
      documentsDoneBy: nameOf[job.documentsDoneById] || null,
      // The follow-ups for the departure and for each arrival, so the page can show who followed up and when.
      followUps: await loadForJob(job.id),
      history: history.map((h) => ({
        at: h.createdAt,
        by: nameOf[h.userId] || null,
        status: h.after?.status || null,
        from: h.before?.status || null,
        action: h.action,
      })),
    });
  } catch (err) { next(err); }
});

// The bill, line by line. Cost, margin and profit only appear for people allowed to see cost.
router.get('/:id/bill', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    if (!req.access.canSeeSelling) throw fail(403, 'You do not have permission to see prices.');
    const job = await findVisible(req, Number(req.params.id));
    res.json({
      billNumber: job.billNumber,
      party: shapeParty(job.party, req.access),
      status: job.status,
      date: toDateText(new Date()),
      commodity: job.commodity || '',
      quantity: `${job.quantity} x ${job.containerSize}${job.isLcl ? ' (LCL)' : ''}`,
      ...computeBill(job),
    });
  } catch (err) { next(err); }
});

// The freight invoice as an Excel file. Prices only, so it needs the selling permission like the bill does.
// The invoice number is assigned the first time it is downloaded if the shipment was billed before this existed.
async function loadInvoiceModel(req) {
  if (!req.access.canSeeSelling) throw fail(403, 'You do not have permission to see prices.');
  const id = Number(req.params.id);
  const existing = await findVisible(req, id);
  if (STATUS_ORDER.indexOf(existing.status) < STATUS_ORDER.indexOf('BILLED')) {
    throw fail(400, 'The freight invoice is ready once the shipment is billed.');
  }
  await ensureInvoiceNumber(id);
  const job = await findVisible(req, id);
  // The customer block needs the party's PAN, phone and address, which the list query leaves out.
  job.party = await prisma.party.findUnique({ where: { id: job.partyId }, select: { id: true, name: true, panNumber: true, phone: true, factoryAddress: true } });
  return { id, model: await invoiceData(job) };
}

router.get('/:id/invoice.xlsx', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const { id, model } = await loadInvoiceModel(req);
    const buffer = await buildInvoiceWorkbook(model);
    await prisma.logAction('invoice_download', 'Job', id, { invoiceNo: model.invoiceNo, format: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${model.invoiceNo || id}.xlsx"`);
    res.send(buffer);
  } catch (err) { next(err); }
});

// The same freight invoice as a PDF, ready to print or send.
router.get('/:id/invoice.pdf', requirePermission('jobs.view'), async (req, res, next) => {
  try {
    const { id, model } = await loadInvoiceModel(req);
    const buffer = await buildInvoicePdf(model);
    await prisma.logAction('invoice_download', 'Job', id, { invoiceNo: model.invoiceNo, format: 'pdf' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${model.invoiceNo || id}.pdf"`);
    res.send(buffer);
  } catch (err) { next(err); }
});

// ---------- Creating and editing ----------

function moneyAllowed(req, money) {
  if (money && !req.access.canSeeCost) throw fail(403, 'You do not have permission to enter prices.');
}

const jobFields = (b) => ({
  billNumber: b.billNumber, partyId: b.partyId, linerId: b.linerId, shipmentTypeId: b.shipmentTypeId,
  containerSize: b.containerSize, quantity: b.quantity, departurePortId: b.departurePortId, indiaPortId: b.indiaPortId,
  borderEntry: b.borderEntry, transportMode: b.transportMode,
  etd: b.etd ? startOfDay(b.etd) : null,
  etaIndia: b.etaIndia ? startOfDay(b.etaIndia) : null,
  etaBirgunj: b.etaBirgunj ? startOfDay(b.etaBirgunj) : null,
  lcDate: b.lcDate ? startOfDay(b.lcDate) : null,
  isLcl: !!b.isLcl, containerFill: b.containerFill, bookingBy: b.bookingBy || null, remarks: b.remarks,
  ...(b.priceFinal === undefined ? {} : { priceFinal: b.priceFinal }),
  jobNo: b.jobNo, igmNo: b.igmNo, shipperName: b.shipperName, mblNo: b.mblNo, hblNo: b.hblNo,
  lcTtBankDocNo: b.lcTtBankDocNo, containerNo: b.containerNo, latestStatus: b.latestStatus,
  freeTime: b.freeTime, customClearedRef: b.customClearedRef, commodity: b.commodity,
  mop: b.mop, invoiceRemarks: b.invoiceRemarks,
  ciSubmissionDate: b.ciSubmissionDate ? startOfDay(b.ciSubmissionDate) : null,
  docReceivedDate: b.docReceivedDate ? startOfDay(b.docReceivedDate) : null,
  kolkataDocReceivedDate: b.kolkataDocReceivedDate ? startOfDay(b.kolkataDocReceivedDate) : null,
  bhairahawaDocReceivedDate: b.bhairahawaDocReceivedDate ? startOfDay(b.bhairahawaDocReceivedDate) : null,
  customClearedDate: b.customClearedDate ? startOfDay(b.customClearedDate) : null,
  truckReachedWarehouseDate: b.truckReachedWarehouseDate ? startOfDay(b.truckReachedWarehouseDate) : null,
  emptyTruckDischargeDate: b.emptyTruckDischargeDate ? startOfDay(b.emptyTruckDischargeDate) : null,
  emptyContainerDepositDate: b.emptyContainerDepositDate ? startOfDay(b.emptyContainerDepositDate) : null,
  transactionDate: b.transactionDate ? startOfDay(b.transactionDate) : null,
  invoiceDate: b.invoiceDate ? startOfDay(b.invoiceDate) : null,
});

router.post('/', requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const b = jobBody.parse(req.body);
    moneyAllowed(req, b.money);
    await checkPorts(b);
    const id = await prisma.$transaction(async (tx) => {
      const job = await tx.job.create({ data: { ...jobFields(b), createdById: req.user.id } });
      await tx.jobMoney.create({ data: { jobId: job.id, ...(b.money ? tidyMoney(b.transportMode, b.money) : {}) } });
      return job.id;
    });
    await syncReminders(id);
    res.status(201).json(shape(await findVisible(req, id), true, req.access));
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ message: 'A shipment with that bill number already exists.' });
    next(err);
  }
});

router.put('/:id', requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const b = jobBody.parse(req.body);
    const current = await findVisible(req, id);
    moneyAllowed(req, b.money);
    if (b.money && STATUS_ORDER.indexOf(current.status) >= STATUS_ORDER.indexOf('BILLED')) {
      throw fail(400, 'Prices are locked once the shipment is billed.');
    }
    if (b.priceFinal !== undefined && b.priceFinal !== current.priceFinal) {
      if (STATUS_ORDER.indexOf(current.status) >= STATUS_ORDER.indexOf('BILLED')) throw fail(400, 'The price type is locked once the shipment is billed.');
      if (b.priceFinal && current.extraCharges.length) throw fail(400, 'Remove the extra charges first. A final price cannot have any.');
    }
    await checkPorts(b);
    await prisma.job.update({ where: { id }, data: jobFields(b) });
    if (b.money) await prisma.jobMoney.update({ where: { jobId: id }, data: tidyMoney(b.transportMode, b.money) });
    else if (b.transportMode === 'RAIL') await prisma.jobMoney.update({ where: { jobId: id }, data: { roadCost: 0, roadSelling: 0 } });
    await syncReminders(id);
    res.json(shape(await findVisible(req, id), true, req.access));
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ message: 'A shipment with that bill number already exists.' });
    next(err);
  }
});

// ---------- Status ----------

// One step forward at a time. There is no going back. Completing needs the vehicle number.
router.post('/:id/status', requirePermission('jobs.status'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { status, vehicleNumber } = z.object({
      status: z.enum(STATUS_ORDER, { message: 'Choose a status' }),
      vehicleNumber: z.string().trim().optional().nullable(),
    }).parse(req.body);
    const job = await findVisible(req, id);

    const step = STATUS_ORDER.indexOf(status) - STATUS_ORDER.indexOf(job.status);
    if (step < 0) throw fail(400, 'A shipment cannot go back to an earlier step.');
    if (step !== 1) throw fail(400, 'A shipment moves one step at a time.');
    if (status === 'COMPLETE' && !vehicleNumber) throw fail(400, 'Enter the vehicle number to complete this shipment.');
    // The documentation is done while the shipment is on its way to India. It must be signed off before it arrives.
    if (status === 'AT_INDIA_PORT' && !job.documentsDoneAt) {
      throw fail(400, 'Mark the documentation as complete before the shipment reaches the India port.');
    }

    const data = { status };
    if (status === 'COMPLETE') data.vehicleNumber = vehicleNumber;
    if (status === 'AT_BIRGUNJ') data.atBirgunjDate = new Date();
    if (status === 'BILLED') data.billingDoneDate = new Date();

    await prisma.job.update({ where: { id }, data });
    // Billing is the moment the freight invoice gets its number. Done once, it never changes.
    if (status === 'BILLED') await ensureInvoiceNumber(id);
    res.json(shape(await findVisible(req, id), true, req.access));
  } catch (err) { next(err); }
});

// ---------- Deleting a shipment that was created wrong ----------

// The shipment, its prices, charges, documents and follow-ups are removed, and its uploaded files too.
// What stays is a record of who deleted it, when and why, with a copy of what it looked like.
// A billed shipment cannot be deleted. Its bill has been issued, so it has to stay on record.
router.delete('/:id', requirePermission('jobs.delete'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { category, reason } = deleteBody.parse(req.body || {});
    const job = await findVisible(req, id);
    if (STATUS_ORDER.indexOf(job.status) >= STATUS_ORDER.indexOf('BILLED')) {
      throw fail(400, 'A billed shipment cannot be deleted. Its bill has been issued, so it has to stay on record.');
    }

    const documents = await prisma.jobDocument.findMany({ where: { jobId: id }, include: { documentType: true } });
    const creator = job.createdById ? await prisma.user.findUnique({ where: { id: job.createdById }, select: { name: true } }) : null;
    const bill = computeBill(job);
    const snapshot = {
      billNumber: job.billNumber,
      party: job.party.name,
      liner: job.liner.name,
      shipmentType: job.shipmentType.name,
      containerSize: job.containerSize,
      quantity: job.quantity,
      departurePort: job.departurePort.name,
      indiaPort: job.indiaPort.name,
      borderEntry: job.borderEntry,
      transportMode: job.transportMode,
      etd: dateOut(job.etd),
      etaIndia: dateOut(job.etaIndia),
      etaBirgunj: dateOut(job.etaBirgunj),
      status: job.status,
      priceFinal: job.priceFinal,
      documentationSignedOffAt: job.documentsDoneAt,
      createdBy: creator ? creator.name : null,
      money: moneyOut(job.money),
      extraCharges: job.extraCharges.map(chargeOut),
      finalBill: bill.finalBill,
      profit: bill.profit,
      documents: documents.map((d) => ({ type: d.documentType.name, fileName: d.originalName, uploadedAt: d.uploadedAt })),
    };

    // The record and the deletion happen together, so there is never a deleted shipment without its reason.
    await prisma.$transaction(async (tx) => {
      await tx.deletedShipment.create({
        data: { billNumber: job.billNumber, partyName: job.party.name, status: job.status, category, reason, snapshot, jobCreatedAt: job.createdAt, deletedById: req.user.id },
      });
      await tx.job.delete({ where: { id } });
    });
    await removeFolder(String(id));
    await prisma.logAction('shipment_deleted', 'Job', id, { billNumber: job.billNumber, category, reason });
    res.json({ message: `Shipment ${job.billNumber} was deleted. The reason is recorded.` });
  } catch (err) { next(err); }
});

// ---------- Documentation sign-off ----------

// The documentation is the work between leaving China and reaching the India port. Someone signs it off,
// and the page then shows who and when. Only people who handle documents or shipment status can do it.
const canSignOff = requirePermission('documents.upload', 'jobs.status');

router.post('/:id/documentation/complete', canSignOff, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const job = await findVisible(req, id);
    if (STATUS_ORDER.indexOf(job.status) < STATUS_ORDER.indexOf('DEPARTED')) {
      throw fail(400, 'The documentation starts once the shipment has departed.');
    }
    // It is complete only when every required document is uploaded. It cannot be forced.
    const missing = await missingRequired(job);
    if (missing.length) {
      throw fail(400, `${missing.length} required document${missing.length === 1 ? ' is' : 's are'} still missing: ${missing.join(', ')}. Upload ${missing.length === 1 ? 'it' : 'them'} first.`);
    }
    await prisma.job.update({ where: { id }, data: { documentsDoneAt: new Date(), documentsDoneById: req.user.id } });
    await prisma.logAction('documentation_complete', 'Job', id, { by: req.user.name });
    res.json(shape(await findVisible(req, id), true, req.access));
  } catch (err) { next(err); }
});

router.delete('/:id/documentation/complete', canSignOff, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const job = await findVisible(req, id);
    if (!job.documentsDoneAt) throw fail(400, 'The documentation is not marked as complete.');
    if (STATUS_ORDER.indexOf(job.status) >= STATUS_ORDER.indexOf('BILLED')) throw fail(400, 'This shipment is already billed.');
    await prisma.job.update({ where: { id }, data: { documentsDoneAt: null, documentsDoneById: null } });
    await prisma.logAction('documentation_reopened', 'Job', id, { by: req.user.name });
    res.json(shape(await findVisible(req, id), true, req.access));
  } catch (err) { next(err); }
});

// ---------- Extra charges (India port and Birgunj stages) ----------

async function chargeContext(req) {
  if (!req.access.canSeeCost) throw fail(403, 'You do not have permission to enter prices.');
  const job = await findVisible(req, Number(req.params.id));
  if (STATUS_ORDER.indexOf(job.status) >= STATUS_ORDER.indexOf('BILLED')) {
    throw fail(400, 'Charges are locked once the shipment is billed.');
  }
  return job;
}

// A charge belongs to a stage, and can be added once the shipment has reached that stage.
const STAGES = {
  INDIA_PORT: { reachedAt: 'AT_INDIA_PORT', message: 'India port charges can be added once the shipment has reached the India port.' },
  BIRGUNJ: { reachedAt: 'AT_BIRGUNJ', message: 'Birgunj charges can be added once the shipment has reached Birgunj.' },
};

// Checks a new or changed charge: not on a final price, and not before its stage.
function parseCharge(job, body) {
  if (job.priceFinal) throw fail(400, 'This shipment has a final price, so extra charges cannot be added.');
  const data = chargeBody.parse(body);
  if (STATUS_ORDER.indexOf(job.status) < STATUS_ORDER.indexOf(STAGES[data.stage].reachedAt)) throw fail(400, STAGES[data.stage].message);
  return data;
}

router.post('/:id/extra-charges', requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const job = await chargeContext(req);
    await prisma.jobExtraCharge.create({ data: { jobId: job.id, ...parseCharge(job, req.body) } });
    res.status(201).json(shape(await findVisible(req, job.id), true, req.access));
  } catch (err) { next(err); }
});

router.put('/:id/extra-charges/:chargeId', requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const job = await chargeContext(req);
    const found = await prisma.jobExtraCharge.findFirst({ where: { id: Number(req.params.chargeId), jobId: job.id } });
    if (!found) throw fail(404, 'Charge not found.');
    await prisma.jobExtraCharge.update({ where: { id: found.id }, data: parseCharge(job, req.body) });
    res.json(shape(await findVisible(req, job.id), true, req.access));
  } catch (err) { next(err); }
});

router.delete('/:id/extra-charges/:chargeId', requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const job = await chargeContext(req);
    const found = await prisma.jobExtraCharge.findFirst({ where: { id: Number(req.params.chargeId), jobId: job.id } });
    if (!found) throw fail(404, 'Charge not found.');
    await prisma.jobExtraCharge.delete({ where: { id: found.id } });
    res.json(shape(await findVisible(req, job.id), true, req.access));
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.findVisible = findVisible;
