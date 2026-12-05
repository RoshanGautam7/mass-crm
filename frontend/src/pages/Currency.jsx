import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import Field from '../components/Field.jsx';

// Today as a Nepal date (UTC+5:45), so the default matches when NRB publishes.
const nepalToday = () => new Date(Date.now() + (5 * 60 + 45) * 60000).toISOString().slice(0, 10);

const fmt = (n) => (n == null ? '' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export default function Currency() {
  const [date, setDate] = useState(nepalToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [code, setCode] = useState('');

  useEffect(() => {
    let gone = false;
    setLoading(true);
    setError(null);
    // quiet: the page shows its own message, so no toast is needed.
    api(`/currency/rates?date=${date}`, { quiet: true })
      .then((d) => { if (!gone) setData(d); })
      .catch((e) => { if (!gone) { setData(null); setError(e.message || 'Could not load the rates.'); } })
      .finally(() => { if (!gone) setLoading(false); });
    return () => { gone = true; };
  }, [date]);

  // Nothing is listed until the user types. A full code shows its details, part of a code or name shows suggestions.
  const typed = code.trim().toUpperCase();
  const rates = data?.rates || [];
  const found = rates.find((r) => r.iso3 === typed);
  const suggestions = typed && !found
    ? rates.filter((r) => r.iso3.startsWith(typed) || r.name.toUpperCase().includes(typed)).slice(0, 8)
    : [];

  return (
    <div className="max-w-4xl">
      <h1 className="mb-1 text-2xl font-semibold">Currency exchange rates</h1>
      <p className="mb-4 text-sm text-slate-600">Live from Nepal Rastra Bank. Each rate is in Nepali rupees (NPR) for the unit shown.</p>

      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Field label="Currency code" value={code} onChange={setCode} placeholder="For example USD or CNY" autoFocus autoComplete="off" />
        <Field label="Date" type="date" value={date} onChange={setDate} max={nepalToday()} />
      </div>

      {loading && <p className="text-slate-500">Loading rates...</p>}
      {!loading && error && (
        <p className="rounded-lg border-l-4 border-warning bg-amber-50 p-3 text-sm text-amber-900">{error}</p>
      )}
      {!loading && data && (
        <>
          <p className="mb-3 text-sm text-slate-600">
            Rates for <span className="font-medium">{data.date}</span>
            {data.requestedDate && data.requestedDate !== data.date ? ` (the latest published up to ${data.requestedDate})` : ''}.
            {data.publishedOn ? ` Published ${data.publishedOn}.` : ''}
          </p>
          {!typed && <p className="text-slate-500">Type a currency code to see its rate.</p>}
          {typed && !found && suggestions.length === 0 && <p className="text-slate-500">No currency matches "{code.trim()}".</p>}
          {suggestions.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {suggestions.map((r) => (
                <li key={r.iso3}>
                  <button type="button" onClick={() => setCode(r.iso3)} className="w-full cursor-pointer px-4 py-2 text-left hover:bg-surface">
                    <span className="font-semibold">{r.iso3}</span> <span className="text-slate-600">{r.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {found && (
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="text-xl font-semibold">{found.iso3} <span className="font-normal text-slate-600">{found.name}</span></h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                {[['Unit', found.unit], ['Buy (NPR)', fmt(found.buy)], ['Sell (NPR)', fmt(found.sell)]].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-slate-500">{label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{value || 'Not given'}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </>
      )}
    </div>
  );
}
