import { useState } from 'react';
import { api } from '../../lib/api.js';
import { toast } from '../Toast.jsx';
import Modal from '../Modal.jsx';
import Button from '../Button.jsx';
import Field from '../Field.jsx';

export const DELETE_REASONS = [
  { value: '', label: 'Choose a reason...' },
  { value: 'MISTAKE', label: 'Entered by mistake' },
  { value: 'DUPLICATE', label: 'Duplicate of another shipment' },
  { value: 'WRONG_DETAILS', label: 'Wrong party or shipment details' },
  { value: 'CANCELLED', label: 'The customer cancelled the deal' },
  { value: 'OTHER', label: 'Another reason' },
];

// Asks why a shipment is being deleted. The reason is saved with who did it and when.
export default function DeleteShipment({ job, onClose, onDeleted }) {
  const [category, setCategory] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!category) return toast('error', 'Choose why this shipment is being deleted.');
    if (reason.trim().length < 10) return toast('error', 'Explain the reason in at least 10 characters.');
    setBusy(true);
    try {
      const r = await api(`/jobs/${job.id}`, { method: 'DELETE', body: { category, reason } });
      toast('success', r.message);
      onDeleted();
    } catch (err) {
      toast('error', err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Delete this shipment" onClose={onClose}>
      <div className="space-y-4">
        <p className="rounded-lg border border-danger/40 bg-red-50 p-3 text-sm text-slate-700">
          Shipment <b>{job.billNumber}</b> will be removed with its uploaded documents, charges and follow ups. This cannot be undone. A record of the deletion and your reason is kept.
        </p>
        <Field label="Why is it being deleted?" value={category} onChange={setCategory} options={DELETE_REASONS} />
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Explain what went wrong</span>
          <textarea
            className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-secondary"
            rows={4}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: I picked the wrong party. The real shipment is under a different bill number."
          />
          <span className="mt-1 block text-xs text-slate-500">{reason.trim().length} of 500 characters. At least 10 are needed.</span>
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Keep shipment</Button>
          <Button variant="danger" disabled={busy} onClick={submit}>{busy ? 'Deleting...' : 'Delete shipment'}</Button>
        </div>
      </div>
    </Modal>
  );
}
