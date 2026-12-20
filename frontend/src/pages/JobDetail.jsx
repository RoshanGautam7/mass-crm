import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, downloadFile } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { toast } from '../components/Toast.jsx';
import { BillingBadge, STATUS_PHRASE, StatusBadge, statusIndex } from '../lib/jobs.jsx';
import Badge from '../components/Badge.jsx';
import Button from '../components/Button.jsx';
import Modal from '../components/Modal.jsx';
import Field from '../components/Field.jsx';
import Timeline from '../components/job/Timeline.jsx';
import FollowUp from '../components/job/FollowUp.jsx';
import DocumentationStep from '../components/job/DocumentationStep.jsx';
import ExtraCharges from '../components/job/ExtraCharges.jsx';
import BillTable from '../components/job/BillTable.jsx';
import BillModal from '../components/job/BillModal.jsx';
import JobDocuments from '../components/job/JobDocuments.jsx';
import ReimbursableBill from '../components/job/ReimbursableBill.jsx';
import DeleteShipment from '../components/job/DeleteShipment.jsx';

const Item = ({ label, children }) => (
  <div>
    <div className="text-xs font-medium text-slate-500">{label}</div>
    <div className="text-sm font-medium">{children || 'Not set'}</div>
  </div>
);

// What each step says about itself, and what moves the shipment on from it.
const STEPS = [
  { value: 'CONFIRMED', title: 'Confirmed', subtitle: 'Booked and waiting to leave China.', next: 'Mark as departed' },
  { value: 'DEPARTED', title: 'Departed from China', subtitle: 'On its way to the India port. The documentation is done now.', next: 'Mark as at India port' },
  { value: 'AT_INDIA_PORT', title: 'At the India port', subtitle: 'Arrived in India and on its way to Birgunj.', next: 'Mark as at Birgunj' },
  { value: 'AT_BIRGUNJ', title: 'At Birgunj', subtitle: 'At the border. Billing is next, within 14 days.', next: 'Billing is done' },
  { value: 'BILLED', title: 'Billing', subtitle: 'The final bill goes to the customer.', next: 'Mark as at factory' },
  { value: 'AT_FACTORY', title: 'At the factory', subtitle: 'The truck has reached the customer\'s factory.', next: 'Mark as unloaded' },
  { value: 'UNLOADED', title: 'Unloaded', subtitle: 'The goods are unloaded.', next: 'Complete the shipment' },
  { value: 'COMPLETE', title: 'Complete', subtitle: 'The shipment is finished.', next: null },
];

export default function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const [job, setJob] = useState(null);
  const [bill, setBill] = useState(null);
  const [showBill, setShowBill] = useState(false);
  const [vehicle, setVehicle] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadBill = () => (user.canSeeSelling ? api(`/jobs/${id}/bill`).then(setBill).catch(() => {}) : null);
  // Everything on this page comes from the one shipment, so after any change it is read again.
  const reload = () => { api(`/jobs/${id}`).then(setJob).catch(() => navigate('/jobs')); loadBill(); };
  useEffect(reload, [id]);

  if (!job) return <div className="text-slate-500">Loading...</div>;

  const index = statusIndex(job.status);
  const billed = index >= statusIndex('BILLED');
  const canMove = can('jobs.status');
  const canFollowUp = can('reminders.followup');
  const followUp = (kind) => job.followUps.find((f) => f.kind === kind);

  async function move(status, vehicleNumber) {
    try {
      await api(`/jobs/${id}/status`, { method: 'POST', body: { status, vehicleNumber } });
      toast('success', `Marked as ${STATUS_PHRASE[status]}.`);
      setVehicle(null);
      reload();
    } catch {
      // The error is already shown as a toast.
    }
  }

  // When a step was reached and by whom, from the history.
  const reached = (value) => [...job.history].reverse().find((h) => (value === 'CONFIRMED' ? h.action === 'create' : h.action === 'status_change' && h.status === value));
  const metaFor = (value) => {
    const h = reached(value);
    return h ? `${value === 'CONFIRMED' ? 'Created' : 'Reached'} ${new Date(h.at).toLocaleString()}${h.by ? ` by ${h.by}` : ''}` : null;
  };

  // Extra charges for one stage. A final price takes none.
  const charges = (stage, where) => {
    if (job.priceFinal) return <p className="rounded-lg bg-surface p-3 text-sm text-slate-600">This shipment has a final price, so nothing is added {where}.</p>;
    if (!job.extraCharges) return <p className="rounded-lg bg-surface p-3 text-sm text-slate-600">Extra charges are shown to people who can see prices.</p>;
    return (
      <div>
        <h4 className="mb-2 font-medium">Extra charges {where}</h4>
        <ExtraCharges job={job} stage={stage} canEdit={can('jobs.create') && user.canSeeCost && !billed} canSeeCost={user.canSeeCost} onChange={reload} />
      </div>
    );
  };

  const billingDone = billed;
  const content = {
    CONFIRMED: (
      <FollowUp followUp={followUp('ETD')} label="departure from China" canFollowUp={canFollowUp} onChange={reload} />
    ),
    DEPARTED: (
      <>
        <DocumentationStep job={job} onChange={reload} />
        <FollowUp followUp={followUp('ETA_INDIA')} label="arrival at the India port" canFollowUp={canFollowUp} onChange={reload} />
      </>
    ),
    AT_INDIA_PORT: (
      <>
        {charges('INDIA_PORT', 'at the India port')}
        <FollowUp followUp={followUp('ETA_BIRGUNJ')} label="arrival at Birgunj" canFollowUp={canFollowUp} onChange={reload} />
      </>
    ),
    AT_BIRGUNJ: (
      <>
        {job.billingWindow && (
          <p className="rounded-lg bg-surface p-3 text-sm">
            Reached Birgunj on {job.billingWindow.startDate}. Bill it by <span className="font-semibold">{job.billingWindow.deadline}</span> to avoid storage charges. <BillingBadge billing={job.billingWindow} />
          </p>
        )}
        <div className="grid gap-4 rounded-lg bg-surface p-4 sm:grid-cols-2">
          <Item label="Party PAN number">{job.party.panNumber}</Item>
          <Item label="Party EXIM code">{job.party.eximCode}</Item>
        </div>
        <JobDocuments jobId={id} canUpload={can('documents.upload')} embedded onChange={reload} />
        {charges('BIRGUNJ', 'at Birgunj')}
        {bill && <div><h4 className="mb-2 font-medium">The bill so far (NPR)</h4><BillTable bill={bill} /></div>}
      </>
    ),
    BILLED: (
      <>
        <p className="text-sm">
          {job.billingDoneDate ? <>Billing was done on {new Date(job.billingDoneDate).toLocaleString()}{reached('BILLED')?.by ? ` by ${reached('BILLED').by}` : ''}.</> : 'Billing is not done yet.'}
        </p>
        {job.invoiceNo != null && <p className="text-sm text-slate-600">Freight invoice number: <span className="font-semibold">{job.invoiceNo}</span>{job.invoiceMiti ? ` (miti ${job.invoiceMiti})` : ''}. Use Invoice (PDF) or Invoice (Excel) above to download it.</p>}
        {bill && (
          <div>
            <div className="mb-2 flex items-center justify-between"><h4 className="font-medium">The final bill (NPR)</h4><Button variant="secondary" className="py-1.5" onClick={() => setShowBill(true)}>Open the bill</Button></div>
            <BillTable bill={bill} />
          </div>
        )}
      </>
    ),
    COMPLETE: job.vehicleNumber ? <Item label="Vehicle number">{job.vehicleNumber}</Item> : null,
  };

  const steps = STEPS.map((s, i) => {
    const state = i < index ? 'done' : i === index ? 'current' : 'upcoming';
    const documentationBlocks = s.value === 'DEPARTED' && !job.documentsDoneAt;
    const footer = canMove && (s.next || i > 0) ? (
      <>
        {s.next && (
          <Button
            disabled={documentationBlocks}
            title={documentationBlocks ? 'Sign off the documentation first' : undefined}
            onClick={() => (s.value === 'UNLOADED' ? setVehicle('') : move(STEPS[i + 1].value))}
          >
            {s.next}
          </Button>
        )}
        {documentationBlocks && <span className="text-sm text-slate-600">Sign off the documentation first.</span>}
      </>
    ) : null;

    return {
      key: s.value,
      title: s.title,
      subtitle: s.subtitle,
      meta: state === 'upcoming' ? null : metaFor(s.value),
      state,
      // The billing step always says whether billing is done, even before it starts.
      badge: s.value === 'BILLED' ? (billingDone ? <Badge tone="success">Billing done</Badge> : <Badge tone="warning">Billing not done yet</Badge>) : null,
      children: state === 'upcoming' ? null : content[s.value],
      footer,
    };
  });

  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Shipment {job.billNumber}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <StatusBadge status={job.status} />
            <BillingBadge billing={job.billingWindow} />
            <Badge tone={job.priceFinal ? 'info' : 'neutral'}>{job.priceFinal ? 'Final price' : 'Price can change'}</Badge>
            <span>{job.party.name}</span>
          </div>
        </div>
        <div className="flex gap-2">
          {bill && <Button variant="secondary" onClick={() => setShowBill(true)}>Final bill</Button>}
          {billed && user.canSeeSelling && <Button variant="secondary" onClick={() => downloadFile(`/jobs/${id}/invoice.pdf`, `invoice-${job.invoiceNo || job.billNumber}.pdf`)}>Invoice (PDF)</Button>}
          {billed && user.canSeeSelling && <Button variant="secondary" onClick={() => downloadFile(`/jobs/${id}/invoice.xlsx`, `invoice-${job.invoiceNo || job.billNumber}.xlsx`)}>Invoice (Excel)</Button>}
          {billed && user.canSeeSelling && <ReimbursableBill jobId={id} billNumber={job.billNumber} canEdit={can('jobs.create') || can('jobs.status')} />}
          {can('jobs.create') && <Button variant="secondary" onClick={() => navigate(`/jobs/${id}/edit`)}>Edit</Button>}
          {can('jobs.delete') && !billed && <Button variant="danger" onClick={() => setDeleting(true)}>Delete</Button>}
        </div>
      </div>

      <section className="mb-8 grid gap-4 rounded-xl border border-slate-200 p-5 sm:grid-cols-3">
        <Item label="Party">{job.party.name}</Item>
        <Item label="Liner">{job.liner.name}</Item>
        <Item label="Shipment type">{job.shipmentType.name}</Item>
        <Item label="Container">{`${job.quantity} x ${job.containerSize}${job.isLcl ? ' (LCL)' : ''}`}{job.containerFill ? ` · ${job.containerFill} filled` : ''}</Item>
        <Item label="Commodity">{job.commodity}</Item>
        <Item label="Booking by">{job.bookingBy === 'MASS' ? 'Mass' : job.bookingBy === 'PARTY' ? 'Party' : null}</Item>
        <Item label="Route">{`${job.departurePort.name} to ${job.indiaPort.name}`}</Item>
        <Item label="Border entry and transport">{`${job.borderEntry === 'BIRGUNJ' ? 'Birgunj' : 'Nepalgunj'}, ${job.transportMode === 'ROAD' ? 'road' : 'rail'}`}</Item>
        <Item label="MBL number">{job.mblNo}</Item>
        <Item label="ETD">{job.etd}</Item>
        <Item label="ETA at India port">{job.etaIndia}</Item>
        <Item label="ETA at Birgunj">{job.etaBirgunj}</Item>
        <Item label="LC date">{job.lcDate}</Item>
        {job.remarks && <div className="sm:col-span-3"><div className="text-xs font-medium text-slate-500">Remarks</div><div className="text-sm font-medium">{job.remarks}</div></div>}
      </section>

      <Timeline steps={steps} />

      <section className="mt-2 rounded-xl border border-slate-200 p-5">
        <h2 className="mb-3 font-semibold text-primary">Activity</h2>
        <ul className="space-y-1 text-sm">
          {job.history.map((h, i) => (
            <li key={i}>
              <span className="text-slate-500">{new Date(h.at).toLocaleString()}</span>{' '}
              {h.action === 'create' ? 'Created' : h.action === 'documentation_complete' ? 'Documentation signed off' : h.action === 'documentation_reopened' ? 'Documentation reopened' : `Marked as ${STATUS_PHRASE[h.status]}`}
              {h.by && <span className="text-slate-500"> by {h.by}</span>}
            </li>
          ))}
        </ul>
      </section>

      {deleting && <DeleteShipment job={job} onClose={() => setDeleting(false)} onDeleted={() => navigate('/jobs')} />}

      {showBill && bill && <BillModal bill={bill} onClose={() => setShowBill(false)} />}

      {vehicle !== null && (
        <Modal title="Complete this shipment" onClose={() => setVehicle(null)}>
          <div className="space-y-4">
            <Field label="Vehicle number" value={vehicle} onChange={setVehicle} placeholder="For example BA 1 KHA 1234" />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setVehicle(null)}>Cancel</Button>
              <Button onClick={() => (vehicle.trim() ? move('COMPLETE', vehicle.trim()) : toast('error', 'Enter the vehicle number.'))}>Complete</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
