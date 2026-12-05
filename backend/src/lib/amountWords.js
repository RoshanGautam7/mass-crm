// Turns an amount into words the Nepali / Indian way: crore, lakh, thousand, hundred.
// For example 492510 becomes "FOUR LAKH NINETY TWO THOUSAND FIVE HUNDRED TEN ONLY".
// All money is NPR. Paisa, if any, is added at the end.

const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN',
  'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

// 0..99
function twoDigits(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return TENS[t] + (o ? ` ${ONES[o]}` : '');
}

// 0..999
function threeDigits(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts = [];
  if (h) parts.push(`${ONES[h]} HUNDRED`);
  if (rest) parts.push(twoDigits(rest));
  return parts.join(' ');
}

function integerToWords(n) {
  if (n === 0) return 'ZERO';
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const parts = [];
  if (crore) parts.push(`${integerToWords(crore)} CRORE`); // handles very large amounts by recursing
  if (lakh) parts.push(`${twoDigits(lakh)} LAKH`);
  if (thousand) parts.push(`${twoDigits(thousand)} THOUSAND`);
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
}

// The amount in words, ending with ONLY, with paisa added when there is any.
function amountInWords(amount) {
  const value = Math.abs(Number(amount) || 0);
  const rupees = Math.floor(value);
  const paisa = Math.round((value - rupees) * 100);
  let words = integerToWords(rupees);
  if (paisa) words += ` AND ${twoDigits(paisa)} PAISA`;
  return `${words} ONLY`;
}

module.exports = { amountInWords, integerToWords };
