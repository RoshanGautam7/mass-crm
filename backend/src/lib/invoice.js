const prisma = require('../db');
const { computeBill } = require('./jobBill');
const { getSetting } = require('./settings');
const { toDateText } = require('./dates');
const { toMiti } = require('./nepaliDate');
const { amountInWords } = require('./amountWords');

// Gives a job its freight invoice number the first time one is needed, and fills the invoice date if empty.
// The number comes from the 'invoice.nextNumber' setting, which then goes up by one. Returns the invoiceNo.
// Done once: a job that already has a number keeps it.
async function ensureInvoiceNumber(jobId, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const job = await tx.job.findUnique({ where: { id: jobId }, select: { invoiceNo: true, invoiceDate: true } });
    if (!job) return null;
    if (job.invoiceNo != null) return job.invoiceNo;
    const row = await tx.setting.findUnique({ where: { key: 'invoice.nextNumber' } });
    const next = row ? Number(row.value) : 1;
    const assigned = Number.isFinite(next) && next >= 1 ? Math.floor(next) : 1;
    await tx.job.update({ where: { id: jobId }, data: { invoiceNo: assigned, invoiceDate: job.invoiceDate || now } });
    await tx.setting.upsert({
      where: { key: 'invoice.nextNumber' },
      update: { value: String(assigned + 1) },
      create: { key: 'invoice.nextNumber', value: String(assigned + 1) },
    });
    return assigned;
  });
}

// The whole freight invoice as a plain object, ready for the Excel builder.
// The job must be loaded with party, liner, shipmentType, ports, money and extraCharges (the jobs route include).
async function invoiceData(job, now = new Date()) {
  const bill = computeBill(job);
  const company = {
    name: (await getSetting('company.name')) || 'Mass Nepal Logistics Pvt Ltd',
    address: (await getSetting('company.address')) || '',
    phone: (await getSetting('company.phone')) || '',
    email: (await getSetting('company.email')) || '',
    pan: (await getSetting('company.pan')) || '',
  };
  const invoiceDate = job.invoiceDate || job.billingDoneDate || now;
  return {
    company,
    invoiceNo: job.invoiceNo,
    invoiceDate: toDateText(invoiceDate),
    invoiceMiti: toMiti(invoiceDate) || '',
    transactionDate: job.transactionDate ? toDateText(job.transactionDate) : '',
    printedAt: now,
    printedText: `${toDateText(now)} ${new Date(now.getTime() + (5 * 60 + 45) * 60000).toISOString().slice(11, 16)}`,
    jobNo: job.jobNo || '',
    blAwbNo: job.mblNo || job.hblNo || job.billNumber || '',
    lcTtNo: job.lcTtBankDocNo || '',
    shipmentMode: job.transportMode === 'ROAD' ? 'BY ROAD' : 'BY RAIL',
    customer: {
      name: job.party.name,
      pan: job.party.panNumber || '',
      phone: job.party.phone || '',
      address: job.party.factoryAddress || '',
    },
    mop: job.mop || '',
    commodity: job.commodity || `${job.quantity} x ${job.containerSize}`,
    lines: bill.lines.map((l) => ({ label: l.label, amount: l.sellingPrice })),
    total: bill.finalBill,
    totalWords: amountInWords(bill.finalBill),
    remarks: job.invoiceRemarks || (job.containerNo ? `Container No: ${job.containerNo}` : ''),
  };
}

module.exports = { ensureInvoiceNumber, invoiceData };
