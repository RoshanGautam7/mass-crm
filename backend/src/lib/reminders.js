const prisma = require('../db');
const { startOfDay, endOfDay, toDateText, todayText, addDays, daysBetween } = require('./dates');
const { statusIndex } = require('./jobStatus');
const { billingWindow } = require('./billingWindow');
const { getSetting } = require('./settings');
const notify = require('./notify');

// Reminders start this many days before each date.
const REMIND_DAYS = 3;

// Each date on a shipment, and the status that means it has already happened.
const KINDS = {
  ETD: { field: 'etd', label: 'Departure from China (ETD)', doneAt: 'DEPARTED' },
  ETA_INDIA: { field: 'etaIndia', label: 'Arrival at India port', doneAt: 'AT_INDIA_PORT' },
  ETA_BIRGUNJ: { field: 'etaBirgunj', label: 'Arrival at Birgunj', doneAt: 'AT_BIRGUNJ' },
};

// A reminder only matters until the shipment reaches that stage.
const stillRelevant = (reminder) => statusIndex(reminder.job.status) < statusIndex(KINDS[reminder.kind].doneAt);

// Keeps one reminder row per date on the shipment. A changed date starts a fresh reminder.
async function syncReminders(jobId) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: { reminders: true } });
  if (!job) return;
  for (const [kind, { field }] of Object.entries(KINDS)) {
    const existing = job.reminders.find((r) => r.kind === kind);
    const date = job[field];
    if (!date) {
      if (existing) await prisma.reminder.delete({ where: { id: existing.id } });
    } else if (!existing) {
      await prisma.reminder.create({ data: { jobId, kind, dueDate: date } });
    } else if (toDateText(existing.dueDate) !== toDateText(date)) {
      await prisma.reminder.update({ where: { id: existing.id }, data: { dueDate: date, followedUp: false, followedUpById: null, followedUpAt: null, lastSent: null } });
    }
  }
}

async function shape(rows, now) {
  const userIds = rows.map((r) => r.followedUpById).filter(Boolean);
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const nameOf = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const today = todayText(now);
  return rows.map((r) => {
    const due = toDateText(r.dueDate);
    return {
      id: r.id,
      kind: r.kind,
      label: KINDS[r.kind].label,
      dueDate: due,
      daysUntil: daysBetween(today, due),
      followedUp: r.followedUp,
      followedUpAt: r.followedUpAt,
      followedUpBy: nameOf[r.followedUpById] || null,
      lastSent: r.lastSent,
      job: { id: r.job.id, billNumber: r.job.billNumber, party: r.job.party.name, status: r.job.status },
    };
  });
}

// Reminders that are due now: within 3 days of the date or already past it, shipment not yet at that stage.
// jobWhere narrows the shipments (for example the temporary access cutoff).
async function loadDue({ now = new Date(), jobWhere = {}, includeFollowedUp = false, days = REMIND_DAYS } = {}) {
  const limit = endOfDay(addDays(todayText(now), days));
  const rows = await prisma.reminder.findMany({
    where: { dueDate: { lte: limit }, ...(includeFollowedUp ? {} : { followedUp: false }), job: jobWhere },
    include: { job: { include: { party: { select: { name: true } } } } },
    orderBy: { dueDate: 'asc' },
  });
  return shape(rows.filter(stillRelevant), now);
}

// Every follow-up of one shipment, followed up or not, with who did it and when. For the shipment page.
async function loadForJob(jobId, now = new Date()) {
  const rows = await prisma.reminder.findMany({
    where: { jobId },
    include: { job: { include: { party: { select: { name: true } } } } },
    orderBy: { dueDate: 'asc' },
  });
  return shape(rows, now);
}

// Shipments at Birgunj whose billing countdown is amber or red.
async function loadBillingWarnings({ now = new Date(), jobWhere = {} } = {}) {
  const jobs = await prisma.job.findMany({
    where: { status: 'AT_BIRGUNJ', ...jobWhere },
    include: { party: { select: { name: true } } },
  });
  return jobs
    .map((j) => ({ id: j.id, billNumber: j.billNumber, party: j.party.name, billingWindow: billingWindow(j, now) }))
    .filter((j) => j.billingWindow && j.billingWindow.level !== 'ok')
    .sort((a, b) => a.billingWindow.daysLeft - b.billingWindow.daysLeft);
}

function when(days) {
  if (days > 1) return `in ${days} days`;
  if (days === 1) return 'tomorrow';
  if (days === 0) return 'today';
  return `${-days} day${days === -1 ? '' : 's'} overdue`;
}

function buildMessage(due, billing, now) {
  const lines = [`Mass Group CRM reminders for ${todayText(now)}`, ''];
  if (due.length) {
    lines.push('Shipments that need a follow up:');
    for (const r of due) lines.push(`- ${r.job.billNumber} (${r.job.party}): ${r.label} on ${r.dueDate}, ${when(r.daysUntil)}`);
    lines.push('');
  }
  if (billing.length) {
    lines.push('Billing window running low:');
    for (const j of billing) {
      const w = j.billingWindow;
      const left = w.daysLeft < 0 ? `${-w.daysLeft} day${w.daysLeft === -1 ? '' : 's'} past the deadline` : `${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left`;
      lines.push(`- ${j.billNumber} (${j.party}): ${left}, bill by ${w.deadline}`);
    }
    lines.push('');
  }
  lines.push('Open the CRM and press Followed up once someone has dealt with a reminder.');
  return lines.join('\n');
}

const splitList = (text) => String(text || '').split(',').map((t) => t.trim()).filter(Boolean);

// Emails, or role names that turn into the emails of everyone who has that role, such as Reception.
async function emailRecipients() {
  const emails = new Set();
  for (const item of splitList(await getSetting('reminder.recipients'))) {
    if (item.includes('@')) { emails.add(item); continue; }
    // Everyone who has that role today. Access that has ended or not started yet does not count.
    const now = new Date();
    const people = await prisma.user.findMany({
      where: { active: true, accesses: { some: { startDate: { lte: now }, endDate: { gte: now }, role: { name: { equals: item, mode: 'insensitive' } } } } },
      select: { email: true },
    });
    people.forEach((p) => emails.add(p.email));
  }
  return [...emails];
}

// The daily job. Sends one message per recipient on each channel chosen in settings.
// send can be swapped in tests.
async function runDailyReminders({ now = new Date(), send = notify.send } = {}) {
  const due = await loadDue({ now });
  const billing = await loadBillingWarnings({ now });
  const summary = { reminders: due.length, billing: billing.length, sent: 0, errors: [] };
  if (!due.length && !billing.length) return summary;

  const message = buildMessage(due, billing, now);
  const subject = `Mass Group CRM: ${due.length + billing.length} item${due.length + billing.length === 1 ? '' : 's'} need attention`;
  const channels = splitList((await getSetting('reminder.channels')) || 'email').map((c) => c.toLowerCase());
  const phones = splitList(await getSetting('reminder.phones'));

  for (const channel of channels) {
    const recipients = channel === 'email' ? await emailRecipients() : phones;
    if (!recipients.length) summary.errors.push({ channel, message: 'No recipients are set up for this channel.' });
    for (const to of recipients) {
      try {
        await send({ channel, to, subject, message });
        summary.sent += 1;
      } catch (err) {
        summary.errors.push({ channel, to, message: err.message });
      }
    }
  }

  if (summary.sent > 0 && due.length) {
    await prisma.reminder.updateMany({ where: { id: { in: due.map((d) => d.id) } }, data: { lastSent: now } });
  }
  await prisma.logAction('reminder_run', 'Reminder', null, { reminders: summary.reminders, billing: summary.billing, sent: summary.sent, errors: summary.errors.length });
  return summary;
}

module.exports = { syncReminders, loadDue, loadForJob, loadBillingWarnings, runDailyReminders, buildMessage, emailRecipients, KINDS, REMIND_DAYS };
