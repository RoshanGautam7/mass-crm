import { useEffect, useState } from 'react';
import { api, downloadFile } from '../../lib/api.js';
import { toast } from '../Toast.jsx';
import Button from '../Button.jsx';
import Modal from '../Modal.jsx';
import Field from '../Field.jsx';
import { formatMoney } from '../MoneyField.jsx';

const WORK = [
  ['docReceived', 'Doc. Received'], ['vesselArrived', 'Vessel Arrived'], ['kolkataClearing', 'Kolkatta Clearing'],
  ['customPointArrived', 'Custom Point Arrived'], ['containerReturn', 'Container Return'], ['containerDeposit', 'Container Deposit'], ['remarks', 'Remarks'],
];
const FIXED_ROWS = 10; // the first ten particulars are printed on the pad, the last two are blank for anything else

// The reimbursable expenses bill, shown beside the freight invoice. One button makes it, filled in from the shipment.
// After that the same place opens it to type in the amounts, and downloads the PDF.
export default function ReimbursableBill({ jobId, billNumber, canEdit }) {
  const [bill, setBill] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api(`/jobs/${jobId}/reimbursable`, { quiet: true }).then(setBill).catch(() => setBill({ exists: false, ready: false }));
  useEffect(() => { load(); }, [jobId]);

  if (!bill) return null;

  async function create() {
    setBusy(true);
    try {
      const made = await api(`/jobs/${jobId}/reimbursable`, { method: 'POST' });
      setBill(made);
      setForm(made);
      toast('success', 'Reimbursable bill created. Fill in the amounts and save.');
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      const { billDate, items, steamerBills, workDetails, billAttached, pragyapanAttached } = form;
      const saved = await api(`/jobs/${jobId}/reimbursable`, { method: 'PUT', body: { billDate, items, steamerBills, workDetails, billAttached, pragyapanAttached } });
      setBill(saved);
      setForm(null);
      toast('success', 'Reimbursable bill saved.');
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm('Remove this reimbursable bill? Everything typed into it is lost.')) return;
    try {
      await api(`/jobs/${jobId}/reimbursable`, { method: 'DELETE' });
      setForm(null);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const setItem = (i, patch) => setForm({ ...form, items: form.items.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const setList = (i, v) => setForm({ ...form, steamerBills: form.steamerBills.map((s, k) => (k === i ? v : s)) });
  const sum = form ? form.items.reduce((t, r) => t + (Number(r.amount) || 0), 0) : 0;

  return (
    <>
      {!bill.exists && bill.ready && canEdit && <Button variant="secondary" disabled={busy} onClick={create}>Create reimbursable bill</Button>}
      {bill.exists && <Button variant="secondary" onClick={() => downloadFile(`/jobs/${jobId}/reimbursable.pdf`, `reimbursable-${billNumber}.pdf`)}>Reimbursable (PDF)</Button>}
      {bill.exists && canEdit && <Button variant="secondary" onClick={() => setForm(bill)}>Edit reimbursable</Button>}

      {form && (
        <Modal title="Reimbursable expenses" wide onClose={() => setForm(null)}>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><div className="text-xs font-medium text-slate-500">B/L No.</div><div className="text-sm font-medium">{form.blNo || 'Not set'}</div></div>
            <div><div className="text-xs font-medium text-slate-500">Job No.</div><div className="text-sm font-medium">{form.jobNo || 'Not set'}</div></div>
            <Field label="Date" type="date" value={form.billDate} onChange={(v) => setForm({ ...form, billDate: v })} />
          </div>

          <h3 className="mt-5 mb-2 font-medium">Particulars and amounts (NPR)</h3>
          <div className="space-y-2">
            {form.items.map((row, i) => (
              <div key={i} className="grid grid-cols-[2rem_1fr_9rem] items-center gap-2">
                <span className="text-sm text-slate-500">{String(i + 1).padStart(2, '0')}</span>
                {i < FIXED_ROWS
                  ? <span className="text-sm">{row.label}</span>
                  : <input aria-label={`Particular ${i + 1}`} placeholder="Other charge (optional)" maxLength={100} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" value={row.label} onChange={(e) => setItem(i, { label: e.target.value })} />}
                <input aria-label={`Amount for ${row.label || `row ${i + 1}`}`} type="number" min="0" step="0.01" className="rounded-lg border border-slate-300 px-3 py-1.5 text-right text-sm tabular-nums" value={row.amount ?? ''} onChange={(e) => setItem(i, { amount: e.target.value === '' ? null : Number(e.target.value) })} />
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-end gap-3 border-t border-slate-200 pt-3 font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(sum)}</span></div>

          <h3 className="mt-5 mb-2 font-medium">Steamer Agent's Final Bill/Detention Bill No.</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {form.steamerBills.map((s, i) => <Field key={i} label={'abc'[i] + ')'} value={s} maxLength={100} onChange={(v) => setList(i, v)} />)}
          </div>

          <h3 className="mt-5 mb-2 font-medium">Work/Job Details</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {WORK.map(([key, label]) => <Field key={key} label={label} value={form.workDetails[key]} maxLength={200} onChange={(v) => setForm({ ...form, workDetails: { ...form.workDetails, [key]: v } })} />)}
          </div>

          <div className="mt-5 space-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={form.billAttached} onChange={(e) => setForm({ ...form, billAttached: e.target.checked })} /> Original Bi.Bi.Ni. attached</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={form.pragyapanAttached} onChange={(e) => setForm({ ...form, pragyapanAttached: e.target.checked })} /> Original Pragyapan Patra attached</label>
          </div>

          <div className="mt-6 flex flex-wrap justify-between gap-2">
            <Button variant="danger" onClick={remove}>Remove this bill</Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button disabled={busy} onClick={save}>Save</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
