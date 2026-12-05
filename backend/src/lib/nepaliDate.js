const NepaliDate = require('nepali-date-converter');
const { toDateText } = require('./dates');

// The Nepali (Bikram Sambat) miti for an AD date, as 'YYYY/MM/DD', or null.
// The AD date is read as its Nepal calendar day (via toDateText), so there is no timezone drift.
// Returns null for dates outside the converter's supported range instead of throwing.
function toMiti(adDate) {
  if (!adDate) return null;
  const text = typeof adDate === 'string' ? adDate.slice(0, 10) : toDateText(adDate);
  const [y, m, d] = text.split('-').map(Number);
  if (!y || !m || !d) return null;
  try {
    const bs = new NepaliDate(new Date(y, m - 1, d)).getBS();
    return `${bs.year}/${String(bs.month + 1).padStart(2, '0')}/${String(bs.date).padStart(2, '0')}`;
  } catch {
    return null;
  }
}

module.exports = { toMiti };
