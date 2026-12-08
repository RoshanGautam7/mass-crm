const prisma = require('../db');
const { getSetting } = require('./settings');
const { toDateText, todayText } = require('./dates');
const { amountInWords } = require('./amountWords');

// The printed pad has ten fixed rows and two blank ones for anything else.
const FIXED_LABELS = [
  'Custom Duty', 'Dry Port TSC', 'Insurance/Transit Insurance', 'Railways Freight', 'Air/Ocean Freight',
  'Department of Commerce', 'Forwarder DO Charge', 'Godown/Warehouse', "Shipping/s Agent. PCS. CWC Charge", 'Others',
];
const ROW_COUNT = 12;
const WORK_KEYS = ['docReceived', 'vesselArrived', 'kolkataClearing', 'customPointArrived', 'containerReturn', 'containerDeposit', 'remarks'];
const WORK_LABELS = {
  docReceived: 'Doc. Received', vesselArrived: 'Vessel Arrived', kolkataClearing: 'Kolkatta Clearing',
  customPointArrived: 'Custom Point Arrived', containerReturn: 'Container Return', containerDeposit: 'Container Deposit', remarks: 'Remarks',
};

const dayText = (d) => (d ? toDateText(d) : '');

// What a new bill starts with, taken from the shipment. Everything can be changed after.
function startingValues(job) {
  return {
    billDate: todayText(),
    items: Array.from({ length: ROW_COUNT }, (_, i) => ({ label: FIXED_LABELS[i] || '', amount: null })),
    steamerBills: ['', '', ''],
    workDetails: {
      docReceived: dayText(job.docReceivedDate),
      vesselArrived: '',
      kolkataClearing: dayText(job.customClearedDate),
      customPointArrived: dayText(job.atBirgunjDate),
      containerReturn: dayText(job.emptyTruckDischargeDate),
      containerDeposit: dayText(job.emptyContainerDepositDate),
      remarks: '',
    },
    billAttached: false,
    pragyapanAttached: false,
  };
}

const total = (items) => Math.round(items.reduce((sum, r) => sum + (Number(r.amount) || 0), 0) * 100) / 100;

// The bill as the screen and the PDF need it, with the total and the words worked out here.
function present(row, job) {
  const items = row.items;
  const sum = total(items);
  return {
    id: row.id,
    jobId: row.jobId,
    billDate: toDateText(row.billDate),
    blNo: job.mblNo || job.hblNo || job.billNumber || '',
    jobNo: job.jobNo || '',
    items,
    steamerBills: row.steamerBills,
    workDetails: row.workDetails,
    billAttached: row.billAttached,
    pragyapanAttached: row.pragyapanAttached,
    total: sum,
    totalWords: sum > 0 ? amountInWords(sum) : '',
    updatedAt: row.updatedAt,
  };
}

async function pdfModel(row, job) {
  return {
    ...present(row, job),
    company: { name: (await getSetting('company.name')) || 'Mass Nepal Logistics Pvt Ltd' },
    workLabels: WORK_LABELS,
  };
}

module.exports = { FIXED_LABELS, ROW_COUNT, WORK_KEYS, WORK_LABELS, startingValues, present, pdfModel, total, prisma };
