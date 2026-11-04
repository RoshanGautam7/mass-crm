import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { StatusBadge } from '../lib/jobs.jsx';
import DataTable from '../components/DataTable.jsx';
import Button from '../components/Button.jsx';
import Modal from '../components/Modal.jsx';
import { formatMoney } from '../components/MoneyField.jsx';

const when = (d) => new Date(d).toLocaleString();

export default function DeletedJobs() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(null);

  useEffect(() => { api('/jobs/deleted').then(setRows).catch(() => {}); }, []);

  const columns = [
    { key: 'billNumber', header: 'Bill number' },
    { key: 'partyName', header: 'Party' },
    { key: 'status', header: 'Was at', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'categoryLabel', header: 'Why' },
    { key: 'reason', header: 'Explanation', render: (r) => <span className="line-clamp-2 max-w-md">{r.reason}</span> },
    { key: 'deletedBy', header: 'Deleted by', render: (r) => r.deletedBy || 'Unknown' },
    { key: 'deletedAt', header: 'When', render: (r) => when(r.deletedAt) },
  ];

  const s = open?.snapshot;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Deleted shipments</h1>
        <Button variant="secondary" onClick={() => navigate('/jobs')}>Back to shipments</Button>
      </div>
      <p className="mb-4 text-sm text-slate-600">Every shipment that was deleted, with the reason, who did it and when. Select a row to see what it looked like.</p>
      <DataTable columns={columns} rows={rows} onRowClick={setOpen} empty="No shipment has been deleted." />

      {open && (
        <Modal title={`Deleted shipment ${open.billNumber}`} onClose={() => setOpen(null)} wide>
          <div className="space-y-4 text-sm">
            <div className="rounded-lg bg-surface p-3">
              <div className="font-semibold">{open.categoryLabel}</div>
              <p className="mt-1 whitespace-pre-wrap">{open.reason}</p>
              <p className="mt-2 text-slate-500">Deleted by {open.deletedBy || 'unknown'} on {when(open.deletedAt)}. It had reached: <StatusBadge status={open.status} /></p>
            </div>
            {s && (
              <dl className="grid gap-3 sm:grid-cols-2">
                <Row label="Party">{open.partyName}</Row>
                <Row label="Liner">{s.liner}</Row>
                <Row label="Shipment type">{s.shipmentType}</Row>
                <Row label="Container">{`${s.quantity} x ${s.containerSize}`}</Row>
                <Row label="ETD">{s.etd}</Row>
                <Row label="Created">{when(open.jobCreatedAt)}</Row>
                {user.canSeeSelling && s.finalBill !== undefined && <Row label="Final bill">{formatMoney(s.finalBill)}</Row>}
              </dl>
            )}
            {s?.documents?.length > 0 && (
              <div>
                <div className="mb-1 font-medium">Documents that were uploaded</div>
                <ul className="list-disc pl-5">{s.documents.map((d, i) => <li key={i}>{d.type}: {d.fileName}</li>)}</ul>
              </div>
            )}
            <div className="flex justify-end"><Button variant="secondary" onClick={() => setOpen(null)}>Close</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Row({ label, children }) {
  return <div><dt className="text-slate-500">{label}</dt><dd className="font-medium">{children}</dd></div>;
}
