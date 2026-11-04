// Module 6 check: reminders, follow up, billing countdown and the daily send. Run with: npm test
require('dotenv').config();
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const settingsGuard = require('./helpers/settings-guard');
const { createUser, giveAccess, makeRole } = require('./helpers/users');
const scheduler = require('../src/lib/scheduler');
const { billingWindow } = require('../src/lib/billingWindow');
const { loadDue, runDailyReminders } = require('../src/lib/reminders');
const { todayText, addDays } = require('../src/lib/dates');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'M6TEST' } } });
  await prisma.shipmentType.deleteMany({ where: { name: { startsWith: 'M6 ' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm6test' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M6 ' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'M6 ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M6 ' } } });
  await prisma.setting.deleteMany({ where: { key: { in: ['reminder.recipients', 'reminder.channels', 'reminder.phones', 'reminder.time'] } } });
}

const nepalNoon = (text) => new Date(`${text}T12:00:00+05:45`);

async function main() {
  await settingsGuard.save();
  await cleanup();

  // Billing countdown, worked by hand. Landed on 2026-11-01.
  const landed = { status: 'AT_BIRGUNJ', atBirgunjDate: nepalNoon('2026-11-01') };
  const at = (day) => billingWindow(landed, nepalNoon(day));
  check('landing day: 14 days left, deadline 15 Nov', at('2026-11-01').daysLeft === 14 && at('2026-11-01').deadline === '2026-11-15' && at('2026-11-01').level === 'ok');
  check('6 days left is still fine', at('2026-11-09').daysLeft === 6 && at('2026-11-09').level === 'ok');
  check('5 days left turns amber', at('2026-11-10').daysLeft === 5 && at('2026-11-10').level === 'warning');
  check('2 days left turns red', at('2026-11-13').daysLeft === 2 && at('2026-11-13').level === 'danger');
  check('on the deadline it is red with 0 left', at('2026-11-15').daysLeft === 0 && at('2026-11-15').level === 'danger');
  check('past the deadline it shows as overdue', at('2026-11-17').daysLeft === -2 && at('2026-11-17').level === 'danger');
  check('no countdown once billed', billingWindow({ ...landed, status: 'BILLED' }) === null);
  check('no countdown before Birgunj', billingWindow({ status: 'DEPARTED', atBirgunjDate: null }) === null);

  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  async function makeUser(tag, roleName, keys, extra = {}) {
    const role = keys
      ? await prisma.role.create({ data: { name: roleName, permissions: { create: (await prisma.permission.findMany({ where: { key: { in: keys } } })).map((p) => ({ permissionId: p.id })) } } })
      : await prisma.role.findUnique({ where: { name: roleName } });
    const user = await createUser({ name: `M6 ${tag}`, email: `m6test.${tag}@massgroup.local`, password: 'Passw0rd!x', roleId: role.id });
    return { id: user.id, token: await login(user.email) };
  }

  const owner = await makeUser('owner', 'Owner');
  const reception = await makeUser('rec', 'Reception', null);
  const nobody = await makeUser('nobody', 'M6 Nobody', ['jobs.view']);
  const O = owner.token;

  const liner = await prisma.liner.create({ data: { name: 'M6 Liner' } });
  const party = await prisma.party.create({ data: { name: 'M6 Party' } });
  const st = await prisma.shipmentType.create({ data: { name: 'M6 Plain' } });
  const china = await prisma.port.findFirst({ where: { name: 'Shanghai' } });
  const india = await prisma.port.findFirst({ where: { name: 'Kolkata', type: 'INDIA_ARRIVAL' } });
  const today = todayText();
  const body = (billNumber, dates) => ({
    billNumber, partyId: party.id, linerId: liner.id, shipmentTypeId: st.id, containerSize: '40 ft', quantity: 1,
    departurePortId: china.id, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: 'RAIL', ...dates,
  });

  // Reminder rows follow the dates on the shipment
  let r = await call('POST', '/jobs', body('M6TEST-1', { etd: addDays(today, 2), etaIndia: addDays(today, 20), etaBirgunj: addDays(today, 30) }), O);
  const jobId = r.data.id;
  check('a shipment with three dates gets three reminders', (await prisma.reminder.count({ where: { jobId } })) === 3);
  r = await call('POST', '/jobs', body('M6TEST-2', {}), O);
  check('a shipment with no dates gets none', (await prisma.reminder.count({ where: { jobId: r.data.id } })) === 0);

  // Which reminders are due, on chosen days
  const dueFor = async (day, extra = {}) => (await loadDue({ now: nepalNoon(day), jobWhere: { id: jobId }, ...extra }));
  const etd = addDays(today, 2);
  check('4 days before: not due yet', (await dueFor(addDays(etd, -4))).length === 0);
  let due = await dueFor(addDays(etd, -3));
  check('3 days before: the ETD reminder starts', due.length === 1 && due[0].kind === 'ETD' && due[0].daysUntil === 3);
  due = await dueFor(addDays(etd, 2));
  check('after the date it stays and shows as overdue', due.length === 1 && due[0].daysUntil === -2);
  due = await dueFor(addDays(addDays(today, 30), -3));
  check('the Birgunj arrival has its own reminder', due.some((d) => d.kind === 'ETA_BIRGUNJ'));

  // Following up
  r = await call('GET', '/reminders', null, reception.token);
  const mine = r.data.reminders.find((x) => x.job.billNumber === 'M6TEST-1');
  check('reception sees the reminder, with no money fields', r.status === 200 && !!mine && !/costPrice|sellingPrice|finalBill|profit/.test(JSON.stringify(r.data)));
  r = await call('POST', `/reminders/${mine.id}/follow-up`, null, nobody.token);
  check('someone without the follow up permission is refused', r.status === 403);
  r = await call('POST', `/reminders/${mine.id}/follow-up`, null, reception.token);
  check('reception marks it followed up', r.status === 200);
  const row = await prisma.reminder.findUnique({ where: { id: mine.id } });
  check('it records who and when', row.followedUp && row.followedUpById === reception.id && !!row.followedUpAt);
  r = await call('POST', `/reminders/${mine.id}/follow-up`, null, reception.token);
  check('it cannot be followed up twice', r.status === 400);
  check('a followed up reminder stops appearing', (await dueFor(etd)).length === 0);
  check('but it can still be listed when asked', (await dueFor(etd, { includeFollowedUp: true })).length === 1);
  r = await call('GET', '/reminders?showAll=1', null, reception.token);
  check('the screen can show followed up reminders with the name', r.data.reminders.find((x) => x.id === mine.id)?.followedUpBy === 'M6 rec');

  // A new date starts a new reminder
  r = await call('PUT', `/jobs/${jobId}`, body('M6TEST-1', { etd: addDays(today, 1), etaIndia: addDays(today, 20), etaBirgunj: addDays(today, 30) }), O);
  const after = await prisma.reminder.findUnique({ where: { id: mine.id } });
  check('changing a date resets the follow up', r.status === 200 && after.followedUp === false && after.followedUpAt === null);
  r = await call('PUT', `/jobs/${jobId}`, body('M6TEST-1', { etd: addDays(today, 1), etaIndia: null, etaBirgunj: addDays(today, 30) }), O);
  check('clearing a date removes its reminder', (await prisma.reminder.count({ where: { jobId } })) === 2);

  // Moving on stops reminders
  await call('POST', `/jobs/${jobId}/status`, { status: 'DEPARTED' }, O);
  check('once departed, the ETD reminder is no longer needed', (await dueFor(addDays(today, 1))).length === 0);

  // Temporary access cutoff
  await call('PUT', `/jobs/${jobId}`, body('M6TEST-1', { etd: addDays(today, 1), etaBirgunj: addDays(today, 30) }), O);
  await prisma.job.update({ where: { id: jobId }, data: { status: 'CONFIRMED', createdAt: new Date('2020-01-01') } });
  const remindersRole = await makeRole('M6 Reminders viewer', ['reminders.view']);
  await giveAccess(nobody.id, remindersRole.id, new Date(`${today}T00:00:00.000+05:45`), new Date(Date.now() + 86400000));
  r = await call('GET', '/reminders', null, nobody.token);
  check('temporary access hides reminders for shipments created before the start date', r.status === 200 && !r.data.reminders.some((x) => x.job.billNumber === 'M6TEST-1'));
  r = await call('GET', '/reminders', null, owner.token);
  check('the owner still sees it', r.data.reminders.some((x) => x.job.billNumber === 'M6TEST-1'));
  await prisma.job.update({ where: { id: jobId }, data: { createdAt: new Date() } });

  // Billing countdown in the shipment data and the reminders screen
  r = await call('POST', '/jobs', body('M6TEST-3', {}), O);
  const birgunjId = r.data.id;
  for (const s of ['DEPARTED', 'AT_INDIA_PORT', 'AT_BIRGUNJ']) {
    // The documentation is signed off while the shipment is on its way to India.
    if (s === 'AT_INDIA_PORT') await call('POST', `/jobs/${birgunjId}/documentation/complete`, null, O);
    await call('POST', `/jobs/${birgunjId}/status`, { status: s }, O);
  }
  await prisma.job.update({ where: { id: birgunjId }, data: { atBirgunjDate: new Date(Date.now() - 12 * 86400000) } });
  r = await call('GET', `/jobs/${birgunjId}`, null, reception.token);
  check('the shipment carries its billing countdown', r.data.billingWindow.daysLeft === 2 && r.data.billingWindow.level === 'danger');
  r = await call('GET', '/reminders', null, reception.token);
  check('the reminders screen lists billing countdowns', r.data.billing.some((b) => b.billNumber === 'M6TEST-3' && b.billingWindow.daysLeft === 2));

  // The daily send, with a fake sender
  await prisma.setting.createMany({ data: [
    { key: 'reminder.recipients', value: 'boss@example.com, Reception, broken@example.com' },
    { key: 'reminder.channels', value: 'email, sms, whatsapp' },
    { key: 'reminder.phones', value: '9800000000' },
  ] });
  const sent = [];
  const fakeSend = async (m) => {
    if (m.to === 'broken@example.com') throw new Error('Mailbox full');
    if (m.channel === 'whatsapp') throw new Error('WhatsApp is not set up yet.');
    sent.push(m);
  };
  const summary = await runDailyReminders({ send: fakeSend });
  const emailsTo = sent.filter((m) => m.channel === 'email').map((m) => m.to).sort();
  check('email goes to listed addresses and to everyone with a listed role', emailsTo.includes('boss@example.com') && emailsTo.includes('m6test.rec@massgroup.local'));
  check('SMS goes to the phone numbers', sent.some((m) => m.channel === 'sms' && m.to === '9800000000'));
  check('one failing recipient does not stop the others', summary.errors.some((e) => e.to === 'broken@example.com') && summary.errors.some((e) => e.channel === 'whatsapp') && summary.sent === sent.length && sent.length >= 3);
  const text = sent[0].message;
  check('the message names the shipments and the billing deadline', text.includes('M6TEST-1') && text.includes('M6TEST-3') && text.includes('Billing window'));
  check('the message uses no long dashes', !/[\u2013\u2014]/.test(text + sent[0].subject));
  const marked = await prisma.reminder.findFirst({ where: { jobId, kind: 'ETD' } });
  check('sent reminders are stamped with the send time', !!marked.lastSent);
  const ran = await prisma.auditLog.findMany({ where: { action: 'reminder_run' }, orderBy: { id: 'desc' }, take: 1 });
  check('each run is written to the audit log', ran.length === 1 && ran[0].after.sent === sent.length);

  await prisma.setting.deleteMany({ where: { key: 'reminder.recipients' } });
  const noOne = await runDailyReminders({ send: fakeSend });
  check('with no recipients it says so instead of failing', noOne.errors.some((e) => e.message.includes('No recipients')));

  // Live reschedule
  r = await call('PUT', '/settings', { 'reminder.time': '11:30' }, O);
  check('saving a send time reschedules at once', r.status === 200 && scheduler.current() === '30 11 * * *');
  r = await call('PUT', '/settings', { 'reminder.time': '09:05' }, O);
  check('and again for another time, no restart', scheduler.current() === '5 9 * * *');
  r = await call('PUT', '/settings', { 'reminder.time': '9:5' }, O);
  check('a bad time is refused and the schedule stays', r.status === 400 && scheduler.current() === '5 9 * * *');
  // Departed shipments whose documentation is not complete
  const strictType = await prisma.shipmentType.create({ data: { name: 'M6 Strict' } });
  const paper = await prisma.documentType.create({ data: { name: 'M6 Paper' } });
  await prisma.shipmentTypeDocument.create({ data: { shipmentTypeId: strictType.id, documentTypeId: paper.id, required: true } });
  const docJob = (await call('POST', '/jobs', { ...body('M6TEST-DOCS', { etd: addDays(today, 5), etaIndia: addDays(today, 20), etaBirgunj: addDays(today, 30) }), shipmentTypeId: strictType.id }, O)).data.id;
  r = await call('GET', '/reminders', null, reception.token);
  check('a shipment that has not departed is not on the documents list', !r.data.documents.some((d) => d.billNumber === 'M6TEST-DOCS'));
  await prisma.job.update({ where: { id: docJob }, data: { status: 'DEPARTED' } });
  r = await call('GET', '/reminders', null, reception.token);
  let listed = r.data.documents.find((d) => d.billNumber === 'M6TEST-DOCS');
  check('once departed it is listed, with the missing document named', !!listed && listed.missing.length === 1 && listed.missing[0] === 'M6 Paper' && listed.party === 'M6 Party');
  check('and the list carries no money', !/costPrice|sellingPrice|finalBill|profit/.test(JSON.stringify(r.data.documents)));
  await prisma.jobDocument.create({ data: { jobId: docJob, documentTypeId: paper.id, originalName: 'p.pdf', filePath: `${docJob}/p.pdf`, sizeBytes: 1 } });
  r = await call('GET', '/reminders', null, reception.token);
  listed = r.data.documents.find((d) => d.billNumber === 'M6TEST-DOCS');
  check('with everything uploaded it stays until signed off', !!listed && listed.missing.length === 0);
  await prisma.job.update({ where: { id: docJob }, data: { documentsDoneAt: new Date() } });
  r = await call('GET', '/reminders', null, reception.token);
  check('and leaves the list once the documentation is signed off', !r.data.documents.some((d) => d.billNumber === 'M6TEST-DOCS'));
  await prisma.jobDocument.deleteMany({ where: { jobId: docJob } });
  await prisma.job.delete({ where: { id: docJob } });
  await prisma.shipmentTypeDocument.deleteMany({ where: { shipmentTypeId: strictType.id } });
  await prisma.shipmentType.delete({ where: { id: strictType.id } });
  await prisma.documentType.delete({ where: { id: paper.id } });

  r = await call('POST', '/reminders/run-now', null, reception.token);
  check('only settings managers can send now', r.status === 403);

  scheduler.stop();
  await cleanup();
  server.close();
  await settingsGuard.restore();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await settingsGuard.restore().catch(() => {}); scheduler.stop(); await cleanup().catch(() => {}); process.exit(1); });
