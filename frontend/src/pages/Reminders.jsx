import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { toast } from '../components/Toast.jsx';
import { BillingBadge, StatusBadge } from '../lib/jobs.jsx';
import DataTable from '../components/DataTable.jsx';
import Badge from '../components/Badge.jsx';
import Button from '../components/Button.jsx';

function DueBadge({ days }) {
  const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
  if (days < 0) return <Badge tone="danger">{plural(-days)} overdue</Badge>;
  if (days === 0) return <Badge tone="warning">Today</Badge>;
  if (days === 1) return <Badge tone="warning">Tomorrow</Badge>;
  return <Badge tone="info">In {plural(days)}</Badge>;
}

export default function Reminders() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState({ reminders: [], billing: [], documents: [] });
  const [showAll, setShowAll] = useState(false);

  const load = () => api(`/reminders${showAll ? '?showAll=1' : ''}`).then(setData).catch(() => {});
  useEffect(() => { load(); }, [showAll]);

  async function followUp(row) {
    try {
      await api(`/reminders/${row.id}/follow-up`, { method: 'POST' });
      toast('success', `${row.job.billNumber} marked as followed up.`);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const reminderColumns = [
    { key: 'billNumber', header: 'Bill number' },
    { key: 'party', header: 'Party' },
    { key: 'label', header: 'What is coming' },
    { key: 'dueDate', header: 'Date' },
    { key: 'daysUntil', header: 'When', render: (r) => <DueBadge days={r.daysUntil} /> },
    {
      key: 'actions', header: '', sortable: false,
      render: (r) => (
        <div className="flex justify-end">
          {r.followedUp
            ? <Badge tone="success">Followed up by {r.followedUpBy || 'someone'}</Badge>
            : can('reminders.followup') && <Button onClick={(e) => { e.stopPropagation(); followUp(r); }}>Followed up</Button>}
        </div>
      ),
    },
  ];

  const billingColumns = [
    { key: 'billNumber', header: 'Bill number' },
    { key: 'party', header: 'Party' },
    { key: 'deadline', header: 'Bill by' },
    { key: 'countdown', header: 'Time left', render: (r) => <BillingBadge billing={r.billingWindow} /> },
  ];

  const documentColumns = [
    { key: 'billNumber', header: 'Bill number' },
    { key: 'party', header: 'Party' },
    { key: 'etaIndia', header: 'ETA India port', render: (r) => r.etaIndia || 'Not set' },
    {
      key: 'what', header: 'What is left',
      render: (r) => (r.missing.length
        ? <span className="flex flex-wrap gap-1">{r.missing.map((m) => <Badge key={m} tone="danger">{m} missing</Badge>)}</span>
        : <Badge tone="warning">All uploaded, needs sign off</Badge>),
    },
  ];

  const reminders = data.reminders.map((r) => ({ ...r, billNumber: r.job.billNumber, party: r.job.party }));
  const billing = data.billing.map((b) => ({ ...b, deadline: b.billingWindow.deadline, countdown: b.billingWindow.daysLeft }));

  return (
    <div className="max-w-5xl">
      <h1 className="mb-1 text-2xl font-semibold">Reminders</h1>
      <p className="mb-6 text-sm text-slate-600">Reminders start 3 days before every departure and arrival date. Press Followed up when someone has dealt with one, and it stops.</p>

      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-primary">Needs a follow up</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            Also show followed up
          </label>
        </div>
        <DataTable columns={reminderColumns} rows={reminders} searchable={false} empty="Nothing needs a follow up right now." onRowClick={(r) => navigate(`/jobs/${r.job.id}`)} />
      </section>

      <section className="mb-8">
        <h2 className="mb-3 font-semibold text-primary">Documents not complete (shipment has departed)</h2>
        <DataTable columns={documentColumns} rows={data.documents || []} searchable={false} empty="Every departed shipment has its documents complete." onRowClick={(r) => navigate(`/jobs/${r.id}`)} />
      </section>

      <section>
        <h2 className="mb-3 font-semibold text-primary">Billing countdown (14 days from reaching Birgunj)</h2>
        <DataTable columns={billingColumns} rows={billing} searchable={false} empty="No shipments are waiting to be billed at Birgunj." onRowClick={(r) => navigate(`/jobs/${r.id}`)} />
      </section>
    </div>
  );
}
