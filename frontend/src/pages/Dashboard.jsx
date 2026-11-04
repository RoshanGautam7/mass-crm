import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { BillingBadge, STATUSES } from '../lib/jobs.jsx';
import Badge from '../components/Badge.jsx';
import MoneyField from '../components/MoneyField.jsx';

function DueBadge({ days }) {
  const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
  if (days < 0) return <Badge tone="danger">{plural(-days)} overdue</Badge>;
  if (days === 0) return <Badge tone="warning">Today</Badge>;
  if (days === 1) return <Badge tone="warning">Tomorrow</Badge>;
  return <Badge tone="info">In {plural(days)}</Badge>;
}

const Card = ({ title, children, className = '' }) => (
  <section className={`rounded-xl border border-slate-200 p-5 ${className}`}>
    <h2 className="mb-3 font-semibold text-primary">{title}</h2>
    {children}
  </section>
);

export default function Dashboard() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => { api('/dashboard').then(setData).catch(() => {}); }, []);

  return (
    <div className="max-w-5xl">
      <h1 className="mb-1 text-2xl font-semibold">Welcome, {user.name}</h1>
      <p className="mb-6 text-slate-600">Here is where things stand today.</p>

      {!data && <p className="text-slate-500">Loading...</p>}
      {data && Object.keys(data).length === 0 && (
        !user.isSuperAdmin && user.permissions.length === 0
          ? <p className="rounded-lg bg-surface p-4 text-slate-700">You have no access right now. Your access may have ended, or it may not have started yet. Please ask the owner.</p>
          : <p className="text-slate-600">Use the menu on the left to get started.</p>
      )}

      {data?.thisMonth && (
        <section className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-5">
            <div className="text-xs font-medium text-slate-500">Shipments created this month</div>
            <div className="text-2xl font-semibold">{data.thisMonth.shipments}</div>
          </div>
          {user.canSeeSelling && <div className="rounded-xl border border-slate-200 p-5"><MoneyField label="Final bills this month" kind="selling" value={data.thisMonth.finalBill} className="[&>div:last-child]:text-2xl" /></div>}
          {user.canSeeCost && <div className="rounded-xl border border-slate-200 p-5"><MoneyField label="Profit this month" kind="cost" value={data.thisMonth.profit} className="[&>div:last-child]:text-2xl" /></div>}
        </section>
      )}

      {data?.followUps !== undefined && (
        <Link to="/reminders" className="mb-6 flex items-center justify-between rounded-xl border border-slate-200 p-5 hover:bg-surface">
          <span className="font-semibold text-primary">Reminders waiting for a follow up</span>
          {data.followUps > 0 ? <Badge tone="warning">{data.followUps} to follow up</Badge> : <Badge tone="success">All followed up</Badge>}
        </Link>
      )}

      {data?.statusCounts && (
        <Card title="Shipments by status" className="mb-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {STATUSES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => navigate(`/jobs?status=${s.value}`)}
                className="rounded-lg bg-surface p-3 text-left hover:bg-slate-200"
              >
                <div className="text-2xl font-semibold">{data.statusCounts[s.value] || 0}</div>
                <div className="text-xs text-slate-600">{s.label}</div>
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {data?.upcoming && (
          <Card title="Coming up in the next 7 days">
            {data.upcoming.length === 0 ? <p className="text-sm text-slate-500">No departures or arrivals due.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.upcoming.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link to={`/jobs/${r.job.id}`} className="hover:underline">
                      <span className="font-medium">{r.job.billNumber}</span>
                      <span className="text-slate-500"> · {r.job.party}</span>
                      <span className="block text-xs text-slate-500">{r.label}, {r.dueDate}</span>
                    </Link>
                    <DueBadge days={r.daysUntil} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {data?.billing && (
          <Card title="Billing windows running low">
            {data.billing.length === 0 ? <p className="text-sm text-slate-500">No shipment is close to its billing deadline.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.billing.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link to={`/jobs/${b.id}`} className="hover:underline">
                      <span className="font-medium">{b.billNumber}</span>
                      <span className="text-slate-500"> · {b.party}</span>
                      <span className="block text-xs text-slate-500">Bill by {b.billingWindow.deadline}</span>
                    </Link>
                    <BillingBadge billing={b.billingWindow} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {can('reports.view') && <p className="mt-6 text-sm"><Link to="/reports" className="font-medium text-secondary hover:underline">Open reports</Link></p>}
    </div>
  );
}
