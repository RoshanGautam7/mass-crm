import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import Field from '../components/Field.jsx';
import DataTable from '../components/DataTable.jsx';

// Today as a Nepal date (UTC+5:45), so the default matches when NRB publishes.
const nepalToday = () => new Date(Date.now() + (5 * 60 + 45) * 60000).toISOString().slice(0, 10);

const fmt = (n) => (n == null ? '' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export default function Currency() {
  const [date, setDate] = useState(nepalToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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

  const columns = [
    { key: 'iso3', header: 'Code' },
    { key: 'name', header: 'Currency' },
    { key: 'unit', header: 'Unit' },
    { key: 'buy', header: 'Buy (NPR)', render: (r) => <span className="tabular-nums">{fmt(r.buy)}</span> },
    { key: 'sell', header: 'Sell (NPR)', render: (r) => <span className="tabular-nums">{fmt(r.sell)}</span> },
  ];

  return (
    <div className="max-w-4xl">
      <h1 className="mb-1 text-2xl font-semibold">Currency exchange rates</h1>
      <p className="mb-4 text-sm text-slate-600">Live from Nepal Rastra Bank. Each rate is in Nepali rupees (NPR) for the unit shown.</p>

      <div className="mb-4 max-w-xs">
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
          <DataTable columns={columns} rows={data.rates} pageSize={40} empty="No rates to show for this date." />
        </>
      )}
    </div>
  );
}
