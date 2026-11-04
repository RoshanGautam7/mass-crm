const cron = require('node-cron');
const { getSetting } = require('./settings');
const { runDailyReminders } = require('./reminders');
const { runBackup } = require('./backup');

// Two daily jobs, each at a time saved in settings (Nepal time).
// Saving a new time calls reschedule(name), so no restart is needed.
const TIMEZONE = 'Asia/Kathmandu';

const JOBS = {
  reminders: { setting: 'reminder.time', fallback: '10:00', run: () => runDailyReminders() },
  backup: { setting: 'backup.time', fallback: '02:00', run: () => runBackup() },
};

const tasks = {};
const expressions = {};

const toExpression = (time) => {
  const [hour, minute] = time.split(':').map(Number);
  return `${minute} ${hour} * * *`;
};

async function reschedule(name) {
  const job = JOBS[name];
  const time = (await getSetting(job.setting)) || job.fallback;
  const next = toExpression(time);
  if (!cron.validate(next)) throw new Error(`The time ${time} is not valid.`);
  if (tasks[name]) tasks[name].stop();
  expressions[name] = next;
  tasks[name] = cron.schedule(next, () => {
    Promise.resolve(job.run()).catch((err) => console.error(`The ${name} job failed:`, err.message));
  }, { timezone: TIMEZONE });
  return next;
}

// Schedules both jobs.
async function start() {
  return { reminders: await reschedule('reminders'), backup: await reschedule('backup') };
}

function stop() {
  for (const name of Object.keys(tasks)) tasks[name].stop();
  for (const name of Object.keys(tasks)) delete tasks[name];
  for (const name of Object.keys(expressions)) delete expressions[name];
}

const current = (name = 'reminders') => expressions[name] || null;

module.exports = { start, reschedule, stop, current };
