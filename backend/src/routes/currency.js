const express = require('express');
const { todayText, addDays } = require('../lib/dates');

// Today's foreign exchange rates, live from Nepal Rastra Bank's public API.
// We call NRB from the server (not the browser) so there is no cross origin problem,
// and keep a short in memory cache so a page refresh does not hit NRB every time.
const router = express.Router();

const NRB_URL = 'https://www.nrb.org.np/api/forex/v1/rates';
const TTL_MS = 30 * 60 * 1000; // rates change once a day, so half an hour is plenty
const cache = new Map(); // requested date -> { at, data }

const fail = (status, message) => Object.assign(new Error(message), { status });

// Asks NRB for a few days up to the wanted date, then keeps the most recent day that has rates.
// This covers weekends and holidays, when the latest rates are from an earlier day.
async function fetchRates(toDate) {
  const from = addDays(toDate, -4);
  let res;
  try {
    res = await fetch(`${NRB_URL}?page=1&per_page=100&from=${from}&to=${toDate}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'MassGroupCRM/1.0' },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw fail(502, 'Could not reach Nepal Rastra Bank. Check that this computer can reach the internet, then try again.');
  }
  if (!res.ok) throw fail(502, 'Nepal Rastra Bank did not return the rates. Please try again in a little while.');
  const json = await res.json().catch(() => null);
  const days = json && json.data && Array.isArray(json.data.payload) ? json.data.payload : [];
  if (!days.length) return null;
  const latest = days.reduce((a, b) => (a && a.date >= b.date ? a : b));
  return {
    date: latest.date,
    publishedOn: latest.published_on || null,
    modifiedOn: latest.modified_on || null,
    rates: (latest.rates || []).map((r) => ({
      iso3: r.currency.iso3,
      name: r.currency.name,
      unit: r.currency.unit,
      buy: r.buy == null ? null : Number(r.buy),
      sell: r.sell == null ? null : Number(r.sell),
    })),
  };
}

router.get('/rates', async (req, res, next) => {
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : todayText();
    const hit = cache.get(date);
    if (hit && Date.now() - hit.at < TTL_MS) return res.json(hit.data);
    const data = await fetchRates(date);
    if (!data) {
      return res.status(404).json({ message: 'No rates have been published for that date yet. Nepal Rastra Bank usually posts the day\'s rates in the morning.' });
    }
    const body = { ...data, requestedDate: date };
    cache.set(date, { at: Date.now(), data: body });
    res.json(body);
  } catch (err) { next(err); }
});

module.exports = router;
