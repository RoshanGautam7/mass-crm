// Business dates are Nepal dates (UTC+5:45), so a start date means midnight in Nepal.
const NEPAL = '+05:45';
const DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/;

const startOfDay = (text) => new Date(`${text}T00:00:00.000${NEPAL}`);
const endOfDay = (text) => new Date(`${text}T23:59:59.999${NEPAL}`);
const toDateText = (date) => new Date(date.getTime() + (5 * 60 + 45) * 60000).toISOString().slice(0, 10);

const todayText = (now = new Date()) => toDateText(now);
// Adds days to a YYYY-MM-DD text.
const addDays = (text, days) => {
  const d = new Date(`${text}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
// Whole days from one YYYY-MM-DD text to another. Negative when the second is earlier.
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

// Permanent access is just a very long period.
const PERMANENT_START = '2001-01-01';
const PERMANENT_END = '2099-12-31';

module.exports = { PERMANENT_START, PERMANENT_END, DATE_TEXT, startOfDay, endOfDay, toDateText, todayText, addDays, daysBetween };
