import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, downloadFile } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { BillingBadge, STATUSES, StatusBadge, statusLabel } from '../lib/jobs.jsx';
import DataTable from '../components/DataTable.jsx';
import Button from '../components/Button.jsx';
import Field from '../components/Field.jsx';
import { formatMoney } from '../components/MoneyField.jsx';

export default function Jobs() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  // The dashboard links here with ?status=BILLED and so on.
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get('status') || '');

  useEffect(() => {
    api(`/jobs${status ? `?status=${status}` : ''}`).then(setRows).catch(() => {});
  }, [status]);

  const columns = [
    { key: 'billNumber', header: 'Bill number' },
    { key: 'partyName', header: 'Party' },
    { key: 'linerName', header: 'Liner' },
    { key: 'route', header: 'Route' },
    { key: 'status', header: 'Status', render: (r) => <span className="flex flex-wrap items-center gap-1"><StatusBadge status={r.status} /><BillingBadge billing={r.billingWindow} /></span> },
    { key: 'etd', header: 'ETD', render: (r) => r.etd || '' },
    { key: 'etaBirgunj', header: 'ETA Birgunj', render: (r) => r.etaBirgunj || '' },
    ...(user.canSeeSelling ? [{ key: 'finalBill', header: 'Final bill', render: (r) => formatMoney(r.finalBill) }] : []),
  ];

  const tableRows = rows.map((r) => ({
    ...r,
    partyName: r.party.name,
    linerName: r.liner.name,
    route: `${r.departurePort.name} to ${r.indiaPort.name} to ${r.borderEntry === 'BIRGUNJ' ? 'Birgunj' : 'Nepalgunj'}`,
  }));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Shipments</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadFile(`/reports/tracking.xlsx${status ? `?status=${status}` : ''}`, `tracking-register-${new Date().toISOString().slice(0, 10)}.xlsx`)}>Download register (Excel)</Button>
          {(can('jobs.delete') || can('audit.view')) && <Button variant="secondary" onClick={() => navigate('/jobs/deleted')}>Deleted shipments</Button>}
          {can('jobs.create') && <Button onClick={() => navigate('/jobs/new')}>New shipment</Button>}
        </div>
      </div>
      <div className="mb-4 max-w-xs">
        <Field
          label="Status"
          value={status}
          onChange={setStatus}
          options={[{ value: '', label: 'All statuses' }, ...STATUSES.map((s) => ({ value: s.value, label: statusLabel(s.value) }))]}
        />
      </div>
      <DataTable columns={columns} rows={tableRows} onRowClick={(r) => navigate(`/jobs/${r.id}`)} empty="No shipments yet." />
    </div>
  );
}
