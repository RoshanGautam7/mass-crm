import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toast } from '../../components/Toast.jsx';
import DataTable from '../../components/DataTable.jsx';
import Modal from '../../components/Modal.jsx';
import Field from '../../components/Field.jsx';
import Button from '../../components/Button.jsx';
import Badge from '../../components/Badge.jsx';

// One screen for liners, ports and parties. The config says which fields and columns each one has.
//   config: { path, noun, fields: [{ key, label, options? }], columns, hasActive, bulkType?, extraActions?(row, reload),
//             renderExtra?(row, reload), newHint? }
// renderExtra shows more in a record's edit window, for example file uploads. It needs the record to exist,
// so a new record is saved first and its edit window then stays open, and newHint explains that.
export default function MasterTab({ config }) {
  const { path, noun, fields, columns, hasActive, bulkType, extraActions, renderExtra, newHint } = config;
  const blank = Object.fromEntries(fields.map((f) => [f.key, f.options ? f.options[0].value : '']));
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [many, setMany] = useState(null);

  const load = () => api(`/${path}`).then(setRows).catch(() => {});
  useEffect(() => { load(); }, [path]);

  async function save() {
    const { id, ...body } = editing;
    try {
      const saved = await api(id ? `/${path}/${id}` : `/${path}`, { method: id ? 'PUT' : 'POST', body });
      if (!id && renderExtra) {
        // Stay open, now that it exists, so the files can be added straight away.
        toast('success', `${noun} saved. You can now upload its papers below.`);
        setEditing(saved);
      } else {
        toast('success', `${noun} saved.`);
        setEditing(null);
      }
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(row) {
    if (!window.confirm(`Remove ${row.name}?`)) return;
    try {
      await api(`/${path}/${row.id}`, { method: 'DELETE' });
      toast('success', `${noun} removed.`);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function saveMany() {
    const names = many.text.split('\n').map((n) => n.trim()).filter(Boolean);
    try {
      const res = await api(`/${path}/bulk`, { method: 'POST', body: { names, ...(bulkType ? { type: many.type } : {}) } });
      toast('success', `${res.added.length} added.${res.skipped.length ? ` ${res.skipped.length} skipped because they already exist.` : ''}`);
      setMany(null);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const allColumns = [
    ...columns,
    ...(hasActive ? [{ key: 'active', header: 'Status', render: (r) => (r.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Switched off</Badge>) }] : []),
    {
      key: 'actions', header: '', sortable: false,
      render: (r) => (
        <div className="flex justify-end gap-2">
          {extraActions && extraActions(r, load)}
          <Button variant="secondary" onClick={() => setEditing(r)}>Edit</Button>
          <Button variant="danger" onClick={() => remove(r)}>Remove</Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setMany({ text: '', type: bulkType?.[0].value })}>Add many</Button>
        <Button onClick={() => setEditing(blank)}>Add {noun.toLowerCase()}</Button>
      </div>
      <DataTable columns={allColumns} rows={rows} />

      {editing && (
        <Modal title={editing.id ? `Edit ${noun.toLowerCase()}` : `Add ${noun.toLowerCase()}`} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            {fields.map((f) => (
              <Field key={f.key} label={f.label} options={f.options} value={editing[f.key] ?? ''} onChange={(v) => setEditing({ ...editing, [f.key]: v })} />
            ))}
            {hasActive && editing.id && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                Active (switched off ones no longer appear when typing)
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>{editing.id && renderExtra ? 'Close' : 'Cancel'}</Button>
              <Button onClick={save}>Save</Button>
            </div>
            {renderExtra && (editing.id
              ? renderExtra(rows.find((r) => r.id === editing.id) || editing, load)
              : newHint && <p className="rounded-lg bg-surface p-3 text-sm text-slate-600">{newHint}</p>)}
          </div>
        </Modal>
      )}

      {many && (
        <Modal title={`Add many ${noun.toLowerCase()} names`} onClose={() => setMany(null)}>
          <div className="space-y-4">
            {bulkType && <Field label="Port type" options={bulkType} value={many.type} onChange={(type) => setMany({ ...many, type })} />}
            <label className="block">
              <span className="mb-1 block text-sm font-medium">One name on each line</span>
              <textarea rows={8} className="w-full rounded-lg border border-slate-300 px-3 py-2" value={many.text} onChange={(e) => setMany({ ...many, text: e.target.value })} />
              <span className="mt-1 block text-xs text-slate-500">Names that already exist are skipped. You can fill in details later.</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMany(null)}>Cancel</Button>
              <Button onClick={saveMany}>Add all</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
