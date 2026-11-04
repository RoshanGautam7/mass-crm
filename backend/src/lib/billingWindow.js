const { toDateText, todayText, addDays, daysBetween } = require('./dates');

// Once a shipment is marked At Birgunj, there are 14 days to bill it before storage charges start.
// The countdown stops as soon as the shipment is billed. Change the numbers here only.
const BILLING_DAYS = 14;
const WARN_DAYS = 5; // amber at this many days left or fewer
const URGENT_DAYS = 2; // red at this many days left or fewer, and when overdue

// job needs: status, atBirgunjDate. Returns null when no countdown is running.
function billingWindow(job, now = new Date()) {
  if (job.status !== 'AT_BIRGUNJ' || !job.atBirgunjDate) return null;
  const startDate = toDateText(job.atBirgunjDate);
  const deadline = addDays(startDate, BILLING_DAYS);
  const daysLeft = daysBetween(todayText(now), deadline);
  const level = daysLeft <= URGENT_DAYS ? 'danger' : daysLeft <= WARN_DAYS ? 'warning' : 'ok';
  return { startDate, deadline, daysLeft, level };
}

module.exports = { billingWindow, BILLING_DAYS, WARN_DAYS, URGENT_DAYS };
