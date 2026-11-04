// Sample data for trying the CRM and for the demo.
//   npm run demo         adds sample parties, liners and shipments (safe to run twice)
//   npm run demo:clear   removes them again, and the earlier DEMO shipments too
require('dotenv').config();
const fs = require('fs/promises');
const path = require('path');
const prisma = require('../src/db');
const config = require('../src/config');
const { syncReminders } = require('../src/lib/reminders');
const { addDays, todayText, startOfDay } = require('../src/lib/dates');

const today = todayText();
const day = (n) => addDays(today, n);
const daysAgo = (n) => new Date(Date.now() - n * 86400000);

const PARTIES = ['Sample Himal Steel', 'Sample Everest Plastics', 'Sample Lumbini Traders', 'Sample Annapurna Foods', 'Sample Terai Pipes'];
const LINERS = ['Sample MSC', 'Sample Maersk', 'Sample COSCO'];

// status, which party and liner, dates (days from today), prices, extras
const JOBS = [
  { n: 1, status: 'CONFIRMED', p: 0, l: 0, mode: 'RAIL', size: '40 ft', qty: 2, etd: 1, eta1: 16, eta2: 26, cost: 900000, sell: 1050000, age: 1 },
  { n: 2, status: 'CONFIRMED', p: 1, l: 1, mode: 'RAIL', size: '20 ft', qty: 1, etd: 12, eta1: 28, eta2: 38, cost: 400000, sell: 470000, age: 2 },
  { n: 3, status: 'DEPARTED', p: 2, l: 0, mode: 'ROAD', size: '40 ft', qty: 3, etd: -6, eta1: 2, eta2: 12, cost: 1300000, sell: 1500000, road: [90000, 120000], age: 8 },
  { n: 4, status: 'DEPARTED', p: 3, l: 2, mode: 'RAIL', size: '40 ft HC', qty: 1, etd: -9, eta1: 3, eta2: 14, cost: 650000, sell: 760000, age: 12 },
  { n: 5, status: 'AT_INDIA_PORT', p: 0, l: 1, mode: 'RAIL', size: '40 ft', qty: 2, etd: -20, eta1: -2, eta2: 8, cost: 880000, sell: 1020000, extras: [['INDIA_PORT', 'Detention', 15000, 22000]], age: 22 },
  { n: 6, status: 'AT_BIRGUNJ', p: 4, l: 2, mode: 'RAIL', size: '40 ft', qty: 4, etd: -34, eta1: -18, eta2: -11, cost: 1700000, sell: 1950000, customs: [350000, 25000], birgunjAgo: 11, age: 36 },
  { n: 7, status: 'AT_BIRGUNJ', p: 1, l: 0, mode: 'ROAD', size: '20 ft', qty: 2, etd: -28, eta1: -14, eta2: -6, cost: 700000, sell: 820000, road: [60000, 80000], birgunjAgo: 4, age: 30 },
  { n: 8, status: 'BILLED', p: 2, l: 1, mode: 'RAIL', size: '40 ft', qty: 2, etd: -40, eta1: -26, eta2: -19, cost: 950000, sell: 1100000, customs: [280000, 20000], extras: [['BIRGUNJ', 'Crane charge', 8000, 12000]], birgunjAgo: 15, billedAgo: 9, age: 42 },
  { n: 9, status: 'AT_FACTORY', p: 3, l: 2, mode: 'ROAD', size: '40 ft', qty: 1, etd: -45, eta1: -30, eta2: -24, cost: 600000, sell: 700000, road: [70000, 95000], birgunjAgo: 18, billedAgo: 12, age: 48 },
  { n: 10, status: 'COMPLETE', p: 0, l: 0, mode: 'RAIL', size: '40 ft HC', qty: 3, etd: -60, eta1: -46, eta2: -39, cost: 1400000, sell: 1600000, birgunjAgo: 33, billedAgo: 27, vehicle: 'BA 2 KHA 4521', age: 62 },
];

async function add() {
  if (await prisma.job.findUnique({ where: { billNumber: 'SAMPLE-001' } })) return console.log('Sample data is already there.');

  const parties = await Promise.all(PARTIES.map((name) => prisma.party.upsert({ where: { name }, update: {}, create: { name, phone: '9800000000', factoryAddress: 'Birgunj' } })));
  const liners = await Promise.all(LINERS.map((name) => prisma.liner.upsert({ where: { name }, update: {}, create: { name } })));
  const types = await prisma.shipmentType.findMany({ orderBy: { id: 'asc' } });
  const china = await prisma.port.findMany({ where: { type: 'CHINA_DEPARTURE' }, orderBy: { id: 'asc' } });
  const india = await prisma.port.findMany({ where: { type: 'INDIA_ARRIVAL' }, orderBy: { id: 'asc' } });
  const admin = await prisma.user.findFirst({ where: { role: { isSuperAdmin: true } } });

  for (const j of JOBS) {
    const job = await prisma.job.create({
      data: {
        billNumber: `SAMPLE-${String(j.n).padStart(3, '0')}`,
        partyId: parties[j.p].id, linerId: liners[j.l].id, shipmentTypeId: types[j.n % types.length].id,
        containerSize: j.size, quantity: j.qty,
        departurePortId: china[j.n % china.length].id, indiaPortId: india[j.n % india.length].id,
        borderEntry: j.n % 4 === 0 ? 'NEPALGUNJ' : 'BIRGUNJ', transportMode: j.mode,
        etd: startOfDay(day(j.etd)), etaIndia: startOfDay(day(j.eta1)), etaBirgunj: startOfDay(day(j.eta2)),
        status: j.status, createdById: admin?.id, createdAt: daysAgo(j.age),
        atBirgunjDate: j.birgunjAgo ? daysAgo(j.birgunjAgo) : null,
        billingDoneDate: j.billedAgo ? daysAgo(j.billedAgo) : null,
        vehicleNumber: j.vehicle || null,
      },
    });
    await prisma.jobMoney.create({
      data: {
        jobId: job.id, costPrice: j.cost, sellingPrice: j.sell,
        roadCost: j.road ? j.road[0] : 0, roadSelling: j.road ? j.road[1] : 0,
        customsByUs: !!j.customs, customsCost: j.customs ? j.customs[0] : 0, customsMgmtFee: j.customs ? j.customs[1] : 0,
      },
    });
    for (const [stage, label, cost, sellingPrice] of j.extras || []) await prisma.jobExtraCharge.create({ data: { jobId: job.id, stage, label, cost, sellingPrice } });
    await syncReminders(job.id);
  }
  console.log(`Added ${JOBS.length} sample shipments, ${PARTIES.length} parties and ${LINERS.length} liners.`);
}

async function clear() {
  const jobs = await prisma.job.findMany({
    where: { OR: [{ billNumber: { startsWith: 'SAMPLE-' } }, { billNumber: { startsWith: 'DEMO-' } }] },
    select: { id: true },
  });
  for (const j of jobs) await fs.rm(path.join(config.uploadDir, String(j.id)), { recursive: true, force: true });
  await prisma.job.deleteMany({ where: { id: { in: jobs.map((j) => j.id) } } });
  // Only the sample parties and liners that no real shipment uses.
  const parties = await prisma.party.deleteMany({ where: { OR: [{ name: { startsWith: 'Sample ' } }, { name: { startsWith: 'Demo ' } }], jobs: { none: {} } } });
  const liners = await prisma.liner.deleteMany({ where: { OR: [{ name: { startsWith: 'Sample ' } }, { name: { startsWith: 'Demo ' } }], jobs: { none: {} } } });
  console.log(`Removed ${jobs.length} shipments, ${parties.count} parties and ${liners.count} liners.`);
}

(process.argv[2] === 'clear' ? clear() : add())
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });
