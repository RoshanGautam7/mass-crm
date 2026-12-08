import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from '../components/Toast.jsx';
import Field from '../components/Field.jsx';
import Button from '../components/Button.jsx';
import Badge from '../components/Badge.jsx';

const KINDS = [{ value: 'FEATURE', label: 'Feature idea' }, { value: 'BUG', label: 'Bug found' }];
const STATUSES = [{ value: 'NEW', label: 'New' }, { value: 'PLANNED', label: 'Planned' }, { value: 'DONE', label: 'Done' }, { value: 'WONT_DO', label: 'Will not do' }];
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Feedback() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState({ kind: 'FEATURE', title: '', details: '' });
  const [busy, setBusy] = useState(false);

  const load = () => api(`/feedback${filter ? `?kind=${filter}` : ''}`).then(setItems).catch(() => {});
  useEffect(() => { load(); }, [filter]);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/feedback', { method: 'POST', body: form });
      toast('success', form.kind === 'BUG' ? 'Bug saved.' : 'Idea saved.');
      setForm({ ...form, title: '', details: '' });
      load();
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(item, status) {
    try {
      await api(`/feedback/${item.id}`, { method: 'PUT', body: { status } });
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(item) {
    if (!window.confirm(`Remove "${item.title}"?`)) return;
    try {
      await api(`/feedback/${item.id}`, { method: 'DELETE' });
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl font-semibold">Ideas and bugs</h1>
      <p className="mb-4 text-sm text-slate-600">Write down a feature you want or a bug you found. Only the owner and super admin can see this list.</p>

      <form onSubmit={add} className="mb-6 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <Field label="Type" value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={KINDS} />
        <div className="sm:col-span-2"><Field label="Short title" value={form.title} onChange={(v) => setForm({ ...form, title: v })} maxLength={200} required /></div>
        <label className="block sm:col-span-3">
          <span className="mb-1 block text-sm font-medium">Details (optional)</span>
          <textarea rows={3} maxLength={4000} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:border-secondary" value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} placeholder="What happened, or what should it do? Which screen?" />
        </label>
        <div className="sm:col-span-3"><Button type="submit" disabled={busy || !form.title.trim()}>Save</Button></div>
      </form>

      <div className="mb-3 flex gap-2">
        {[{ value: '', label: 'All' }, ...KINDS].map((k) => (
          <button key={k.value} type="button" onClick={() => setFilter(k.value)} className={`rounded-full px-3 py-1 text-sm font-medium ${filter === k.value ? 'bg-primary text-white' : 'bg-surface hover:bg-slate-200'}`}>{k.label}</button>
        ))}
      </div>

      {items.length === 0 && <p className="text-slate-500">Nothing here yet.</p>}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {items.map((f) => (
          <li key={f.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={f.kind === 'BUG' ? 'danger' : 'info'}>{f.kind === 'BUG' ? 'Bug' : 'Idea'}</Badge>
                <span className="font-medium">{f.title}</span>
              </div>
              {f.details && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{f.details}</p>}
              <p className="mt-1 text-xs text-slate-500">{day(f.createdAt)}{f.createdBy ? ` by ${f.createdBy}` : ''}</p>
            </div>
            <div className="flex items-center gap-3">
              <select aria-label="Status" className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm" value={f.status} onChange={(e) => setStatus(f, e.target.value)}>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <button type="button" className="text-sm text-slate-500 hover:text-danger" onClick={() => remove(f)}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
