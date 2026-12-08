import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { toast } from '../components/Toast.jsx';
import Field from '../components/Field.jsx';
import Button from '../components/Button.jsx';
import Badge from '../components/Badge.jsx';

const nepalToday = () => new Date(Date.now() + (5 * 60 + 45) * 60000).toISOString().slice(0, 10);

function DueBadge({ todo }) {
  if (!todo.dueDate || todo.done) return null;
  const days = Math.round((new Date(todo.dueDate) - new Date(nepalToday())) / 86400000);
  if (days < 0) return <Badge tone="danger">{-days} day{days === -1 ? '' : 's'} late</Badge>;
  if (days === 0) return <Badge tone="warning">Today</Badge>;
  return <Badge tone="info">{todo.dueDate}</Badge>;
}

export default function Todos() {
  const { user, can } = useAuth();
  const assigner = can('todos.assign');
  const [people, setPeople] = useState([]);
  const [view, setView] = useState('me'); // 'me', 'all' or a person's id
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ title: '', dueDate: '', assignedToId: '' });
  const [busy, setBusy] = useState(false);

  const load = () => api(`/todos${view === 'me' ? '' : `?userId=${view}`}`).then(setItems).catch(() => {});
  useEffect(() => { load(); }, [view]);
  useEffect(() => { if (assigner) api('/todos/people').then(setPeople).catch(() => {}); }, [assigner]);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { title: form.title, dueDate: form.dueDate || null };
      if (assigner && form.assignedToId) body.assignedToId = Number(form.assignedToId);
      await api('/todos', { method: 'POST', body });
      toast('success', 'Added to the to do list.');
      setForm({ title: '', dueDate: '', assignedToId: form.assignedToId });
      load();
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  async function tick(t) {
    try {
      await api(`/todos/${t.id}`, { method: 'PUT', body: { done: !t.done } });
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(t) {
    if (!window.confirm(`Remove "${t.title}"?`)) return;
    try {
      await api(`/todos/${t.id}`, { method: 'DELETE' });
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const open = items.filter((t) => !t.done);
  const done = items.filter((t) => t.done);
  const showPerson = view === 'all';
  const canRemove = (t) => assigner || (t.createdById === user.id && t.assignedToId === user.id);

  const row = (t) => (
    <li key={t.id} className="flex items-start gap-3 px-4 py-3">
      <input type="checkbox" aria-label={`Mark "${t.title}" as ${t.done ? 'not done' : 'done'}`} className="mt-1 h-5 w-5 cursor-pointer" checked={t.done} onChange={() => tick(t)} />
      <div className="min-w-0 flex-1">
        <div className={t.done ? 'text-slate-400 line-through' : 'font-medium'}>{t.title}</div>
        {t.notes && <div className="text-sm text-slate-600">{t.notes}</div>}
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <DueBadge todo={t} />
          {showPerson && <span>For {t.assignedTo}</span>}
          {t.createdById !== t.assignedToId && t.createdBy && <span>Given by {t.createdBy}</span>}
        </div>
      </div>
      {canRemove(t) && <button type="button" className="text-sm text-slate-500 hover:text-danger" onClick={() => remove(t)}>Remove</button>}
    </li>
  );

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl font-semibold">To do</h1>
      <p className="mb-4 text-sm text-slate-600">
        {assigner ? 'Add items for yourself or give them to anyone on the team.' : 'Your own list. Tick an item when it is done.'}
      </p>

      {assigner && (
        <div className="mb-4 max-w-xs">
          <Field
            label="Whose list"
            value={view}
            onChange={setView}
            options={[{ value: 'me', label: 'My list' }, { value: 'all', label: 'Everyone' }, ...people.filter((p) => p.id !== user.id).map((p) => ({ value: String(p.id), label: p.name }))]}
          />
        </div>
      )}

      <form onSubmit={add} className="mb-6 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-6">
        <div className="sm:col-span-6"><Field label="What needs to be done" value={form.title} onChange={(v) => setForm({ ...form, title: v })} maxLength={200} required /></div>
        <div className="sm:col-span-2"><Field label="Due date (optional)" type="date" value={form.dueDate} onChange={(v) => setForm({ ...form, dueDate: v })} /></div>
        {assigner && (
          <div className="sm:col-span-3">
            <Field label="Give to" value={form.assignedToId} onChange={(v) => setForm({ ...form, assignedToId: v })} options={[{ value: '', label: 'Myself' }, ...people.filter((p) => p.id !== user.id).map((p) => ({ value: String(p.id), label: p.name }))]} />
          </div>
        )}
        <div className="flex items-end"><Button type="submit" disabled={busy || !form.title.trim()}>Add</Button></div>
      </form>

      {items.length === 0 && <p className="text-slate-500">Nothing here yet.</p>}
      {open.length > 0 && <ul className="mb-6 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">{open.map(row)}</ul>}
      {done.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-semibold text-slate-600">Done</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">{done.map(row)}</ul>
        </>
      )}
    </div>
  );
}
