import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { BillingBadge } from '../lib/jobs.jsx';
import DataTable from '../components/DataTable.jsx';
import Field from '../components/Field.jsx';
import Button from '../components/Button.jsx';
import MoneyField, { formatMoney } from '../components/MoneyField.jsx';

const pad = (n) => String(n).padStart(2, '0');
const text = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);

// Quick ranges, so the usual ones are one click.
function quickRanges() {
  const now = new Date();
  return [
    { label: 'This month', from: text(monthStart(now)), to: text(now) },
    { label: 'Last month', from: text(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: text(new Date(now.getFullYear(), now.getMonth(), 0)) },
    { label: 'This year', from: text(new Date(now.getFullYear(), 0, 1)), to: text(now) },
  ];
}

export default function Reports() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [range, setRange] = useState(() => quickRanges()[0]);
  const [data, setData] = useState(null);

  useEffect(() => {
    if (range.from && range.to && range.to >= range.from) {
      api(`/reports?from=${range.from}&to=${range.to}`).then(setData).catch(() => {});
    }
  }, [range.from, range.to]);

  // Money columns only exist for people allowed to see them. The server hides the numbers as well.
  const groupColumns = (header) => [
    { key: 'name', header },
    { key: 'shipments', header: 'Shipments' },
    ...(user.canSeeSelling ? [{ key: 'finalBill', header: 'Final bill', render: (r) => formatMoney(r.finalBill) }] : []),
    ...(user.canSeeCost ? [{ key: 'profit', header: 'Profit', render: (r) => formatMoney(r.profit) }] : []),
  ];

  const billingColumns = [
    { key: 'billNumber', header: 'Bill number' },
    { key: 'party', header: 'Party' },
    { key: 'deadline', header: 'Bill by', render: (r) => r.billingWindow.deadline },
    { key: 'left', header: 'Time left', render: (r) => <BillingBadge billing={r.billingWindow} /> },
  ];

  return (
    <div className="max-w-5xl">
      <h1 className="mb-4 text-2xl font-semibold">Reports</h1>

      <section className="mb-6 rounded-xl border border-slate-200 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="From" type="date" value={range.from} onChange={(from) => setRange({ ...range, from })} />
          <Field label="To" type="date" value={range.to} onChange={(to) => setRange({ ...range, to })} />
          <div className="flex items-end gap-2">
            {quickRanges().map((q) => <Button key={q.label} variant="secondary" onClick={() => setRange(q)}>{q.label}</Button>)}
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">Shipments are counted by the day they were created in the system.</p>
      </section>

      {!data ? <p className="text-slate-500">Loading...</p> : (
        <>
          <section className="mb-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">Total shipments</div>
              <div className="text-2xl font-semibold">{data.totals.shipments}</div>
            </div>
            {user.canSeeSelling && <div className="rounded-xl border border-slate-200 p-5"><MoneyField label="Total final bills" kind="selling" value={data.totals.finalBill} className="[&>div:last-child]:text-2xl" /></div>}
            {user.canSeeCost && <div className="rounded-xl border border-slate-200 p-5"><MoneyField label="Total profit" kind="cost" value={data.totals.profit} className="[&>div:last-child]:text-2xl" /></div>}
          </section>

          <section className="mb-8">
            <h2 className="mb-3 font-semibold text-primary">Profit per party</h2>
            <DataTable columns={groupColumns('Party')} rows={data.perParty} pageSize={8} empty="No shipments in this range." />
          </section>

          <section className="mb-8">
            <h2 className="mb-3 font-semibold text-primary">Shipments per liner</h2>
            <DataTable columns={groupColumns('Liner')} rows={data.perLiner} pageSize={8} empty="No shipments in this range." />
          </section>

          <section className="mb-8">
            <h2 className="mb-3 font-semibold text-primary">Close to or past the 14 day billing deadline</h2>
            <DataTable
              columns={billingColumns}
              rows={data.billing}
              searchable={false}
              empty="No shipment is close to its billing deadline."
              onRowClick={(r) => navigate(`/jobs/${r.id}`)}
            />
            <p className="mt-2 text-xs text-slate-500">This list shows today's position, whatever dates you picked above.</p>
          </section>
        </>
      )}
    </div>
  );
}
