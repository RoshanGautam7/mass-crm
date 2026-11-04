import { useState } from 'react';
import { api } from '../../lib/api.js';
import { toast } from '../Toast.jsx';
import { CHARGE_STAGES } from '../../lib/jobs.jsx';
import Field from '../Field.jsx';
import Button from '../Button.jsx';
import MoneyField, { formatMoney } from '../MoneyField.jsx';

const stageLabel = (v) => CHARGE_STAGES.find((s) => s.value === v)?.label || v;

// Extra charges: a name, our cost and the selling price. Only people who can enter prices can add or remove.
// With a stage, it shows and adds only the charges for that point of the journey (India port or Birgunj),
// which is how the step by step page uses it. Without one it shows all and lets you pick the stage.
export default function ExtraCharges({ job, canEdit, canSeeCost, onChange, stage }) {
  const blank = { stage: stage || 'INDIA_PORT', label: '', cost: '', sellingPrice: '' };
  const [form, setForm] = useState(blank);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const charges = job.extraCharges.filter((c) => !stage || c.stage === stage);

  async function add() {
    try {
      await api(`/jobs/${job.id}/extra-charges`, {
        method: 'POST',
        body: { stage: stage || form.stage, label: form.label, cost: form.cost || 0, sellingPrice: form.sellingPrice || 0 },
      });
      toast('success', 'Extra charge added.');
      setForm(blank);
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(charge) {
    if (!window.confirm(`Remove ${charge.label}?`)) return;
    try {
      await api(`/jobs/${job.id}/extra-charges/${charge.id}`, { method: 'DELETE' });
      toast('success', 'Extra charge removed.');
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <div>
      {charges.length === 0 && <p className="text-sm text-slate-500">No extra charges yet.</p>}
      <ul className="divide-y divide-slate-100">
        {charges.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{c.label} {!stage && <span className="text-slate-500">({stageLabel(c.stage)})</span>}</span>
            <span className="flex items-center gap-4 tabular-nums">
              {canSeeCost && <span className="text-slate-500">Our cost {formatMoney(c.cost)}</span>}
              <span>{formatMoney(c.sellingPrice)}</span>
              {canEdit && <Button variant="danger" className="py-1" onClick={() => remove(c)}>Remove</Button>}
            </span>
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className={`mt-4 grid gap-3 rounded-lg bg-surface p-4 ${stage ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}>
          {!stage && <Field label="Stage" options={CHARGE_STAGES} value={form.stage} onChange={set('stage')} />}
          <Field label="Name of charge" value={form.label} onChange={set('label')} placeholder="For example Detention" />
          <MoneyField label="Our cost" kind="cost" value={form.cost} onChange={set('cost')} />
          <MoneyField label="Selling price" kind="selling" value={form.sellingPrice} onChange={set('sellingPrice')} />
          <div className={stage ? 'sm:col-span-3' : 'sm:col-span-4'}><Button onClick={add}>Add charge</Button></div>
        </div>
      )}
    </div>
  );
}
