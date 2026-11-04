import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { toast } from '../../components/Toast.jsx';
import DataTable from '../../components/DataTable.jsx';
import Modal from '../../components/Modal.jsx';
import Field from '../../components/Field.jsx';
import Button from '../../components/Button.jsx';
import Badge from '../../components/Badge.jsx';

const FOREVER_START = '2001-01-01';
const FOREVER_END = '2099-12-31';
const todayText = () => new Date(Date.now() + 5.75 * 3600000).toISOString().slice(0, 10);
const show = (text) => new Date(`${text}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// How a period reads in words. Permanent access is just a very long period.
function periodText(a) {
  if (a.startDate <= FOREVER_START && a.endDate >= FOREVER_END) return 'Permanent';
  if (a.endDate >= FOREVER_END) return `From ${show(a.startDate)}, no end date`;
  return `${show(a.startDate)} to ${show(a.endDate)}`;
}

const STATUS = {
  active: <Badge tone="success">Active</Badge>,
  upcoming: <Badge tone="info">Starts later</Badge>,
  ended: <Badge tone="neutral">Ended</Badge>,
};

const blankAccess = () => ({ id: null, roleId: '', permanent: true, startDate: todayText(), endDate: todayText() });

// Role, then permanent or from and to. Used when making a person and when giving or changing access.
function AccessFields({ value, onChange, roleOptions }) {
  return (
    <div className="space-y-3">
      <Field label="Role" options={roleOptions} value={value.roleId} onChange={(roleId) => onChange({ ...value, roleId })} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={value.permanent} onChange={(e) => onChange({ ...value, permanent: e.target.checked })} />
        Permanent (no end date)
      </label>
      {!value.permanent && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From" type="date" value={value.startDate} onChange={(startDate) => onChange({ ...value, startDate })} />
            <Field label="To" type="date" value={value.endDate} onChange={(endDate) => onChange({ ...value, endDate })} />
          </div>
          <p className="text-xs text-slate-500">They only see shipments, documents and history created from the From date. For older records to show, pick an earlier From date.</p>
        </>
      )}
    </div>
  );
}

export default function UsersTab() {
  const { user: me } = useAuth();
  const [rows, setRows] = useState([]);
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(null);
  const [accessForm, setAccessForm] = useState(null);

  const load = () => api('/users').then(setRows).catch(() => {});
  useEffect(() => {
    load();
    api('/roles').then(setRoles).catch(() => {});
  }, []);

  // Only the super admin can hand out the super admin role.
  const roleOptions = [{ value: '', label: 'Choose a role' }, ...roles.filter((r) => !r.isSuperAdmin || me.isSuperAdmin).map((r) => ({ value: r.id, label: r.name }))];

  // The person being edited, fresh from the list so the access list is always up to date.
  const current = editing?.id ? rows.find((r) => r.id === editing.id) : null;
  const isMe = current?.id === me.id;
  const isSuperUser = current?.accesses.some((a) => a.role.isSuperAdmin);
  const canChangeAccess = current && !isMe && (!isSuperUser || me.isSuperAdmin);

  function open(row) {
    setAccessForm(null);
    setEditing(row ? { id: row.id, name: row.name, email: row.email, password: '', active: row.active } : { id: null, name: '', email: '', password: '', active: true, access: blankAccess() });
  }

  const dates = (f) => (f.permanent ? {} : { startDate: f.startDate, endDate: f.endDate });

  async function savePerson() {
    const { id, name, email, password, active, access } = editing;
    if (!id && !access.roleId) return toast('error', 'Choose a role.');
    try {
      if (id) await api(`/users/${id}`, { method: 'PUT', body: { name, email, password, active } });
      else await api('/users', { method: 'POST', body: { name, email, password, roleId: Number(access.roleId), ...dates(access) } });
      toast('success', id ? 'User saved.' : 'User added.');
      setEditing(null);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function saveAccess() {
    if (!accessForm.roleId) return toast('error', 'Choose a role.');
    try {
      const body = { roleId: Number(accessForm.roleId), ...dates(accessForm) };
      await api(accessForm.id ? `/users/${editing.id}/access/${accessForm.id}` : `/users/${editing.id}/access`, { method: accessForm.id ? 'PUT' : 'POST', body });
      toast('success', accessForm.id ? 'Access saved.' : 'Access given.');
      setAccessForm(null);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function stopNow(a) {
    if (!window.confirm(`Stop ${a.role.name} for ${current.name} right now? It stays in the list as ended.`)) return;
    try {
      await api(`/users/${editing.id}/access/${a.id}/stop`, { method: 'POST' });
      toast('success', 'Access stopped.');
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function removeAccess(a) {
    if (!window.confirm(`Remove ${a.role.name} from ${current.name}? It disappears from the list. Stop it instead to keep a record.`)) return;
    try {
      await api(`/users/${editing.id}/access/${a.id}`, { method: 'DELETE' });
      toast('success', 'Access removed.');
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function deleteUser(row) {
    if (!window.confirm(`Delete ${row.name}?\n\nTheir login and access are removed for good. What they did stays in the history, without their name. Switching them off is usually better.`)) return;
    try {
      await api(`/users/${row.id}`, { method: 'DELETE' });
      toast('success', 'User deleted.');
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  // What the table shows for access: what counts now or starts later, and how many have ended.
  const accessChips = (r) => {
    const live = r.accesses.filter((a) => a.status !== 'ended');
    const ended = r.accesses.length - live.length;
    if (!live.length) return <span className="flex flex-wrap items-center gap-1"><Badge tone="danger">No access</Badge>{ended > 0 && <span className="text-xs text-slate-500">{ended} ended</span>}</span>;
    return (
      <span className="flex flex-wrap items-center gap-1">
        {live.map((a) => (
          <Badge key={a.id} tone={a.status === 'active' ? 'success' : 'info'}>
            {a.role.name}
            {a.status === 'upcoming' ? ` from ${show(a.startDate)}` : a.endDate < FOREVER_END ? ` until ${show(a.endDate)}` : ''}
          </Badge>
        ))}
        {ended > 0 && <span className="text-xs text-slate-500">+{ended} ended</span>}
      </span>
    );
  };

  const columns = [
    { key: 'name', header: 'Name' },
    { key: 'email', header: 'Email' },
    { key: 'accessText', header: 'Access', render: accessChips },
    { key: 'active', header: 'Account', render: (r) => (r.active ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Switched off</Badge>) },
    { key: 'lastLoginAt', header: 'Last login', render: (r) => (r.lastLoginAt ? new Date(r.lastLoginAt).toLocaleString() : 'Never') },
    {
      key: 'actions', header: '', sortable: false,
      render: (r) => (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => open(r)}>Edit</Button>
          {r.id !== me.id && (!r.accesses.some((a) => a.role.isSuperAdmin) || me.isSuperAdmin) && <Button variant="danger" onClick={() => deleteUser(r)}>Delete</Button>}
        </div>
      ),
    },
  ];

  // Search and sorting use these plain values.
  const tableRows = rows.map((r) => ({ ...r, accessText: r.accesses.map((a) => a.role.name).join(' ') }));

  return (
    <div>
      <div className="mb-4 flex justify-end"><Button onClick={() => open(null)}>Add user</Button></div>
      <DataTable columns={columns} rows={tableRows} />

      {editing && (
        <Modal wide title={editing.id ? `Edit ${editing.name || 'user'}` : 'Add user'} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" value={editing.name} onChange={(name) => setEditing({ ...editing, name })} />
              <Field label="Email" type="email" value={editing.email} onChange={(email) => setEditing({ ...editing, email })} />
            </div>
            <Field
              label={editing.id ? 'New password' : 'Password'}
              type="password"
              autoComplete="new-password"
              value={editing.password}
              onChange={(password) => setEditing({ ...editing, password })}
              hint={editing.id ? 'Leave empty to keep the current password. A new password logs the person out everywhere.' : 'At least 8 characters.'}
            />
            {editing.id && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                This account is active
              </label>
            )}
            {!editing.id && <AccessFields value={editing.access} onChange={(access) => setEditing({ ...editing, access })} roleOptions={roleOptions} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>{editing.id ? 'Close' : 'Cancel'}</Button>
              <Button onClick={savePerson}>{editing.id ? 'Save details' : 'Add user'}</Button>
            </div>

            {current && (
              <section className="border-t border-slate-200 pt-4">
                <h3 className="mb-1 font-semibold text-primary">Access</h3>
                <p className="mb-3 text-sm text-slate-600">What this person can do today is every role below that is active. Changes here are saved straight away.</p>

                {current.accesses.length === 0 && <p className="mb-3 text-sm text-slate-500">No access given yet.</p>}
                <ul className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {current.accesses.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                      <span>
                        <span className="font-medium">{a.role.name}</span> {STATUS[a.status]}
                        <span className="block text-xs text-slate-500">{periodText(a)}</span>
                      </span>
                      {canChangeAccess && (
                        <span className="flex gap-2">
                          <Button variant="secondary" className="py-1" onClick={() => setAccessForm({ id: a.id, roleId: a.role.id, permanent: a.startDate <= FOREVER_START && a.endDate >= FOREVER_END, startDate: a.startDate, endDate: a.endDate })}>Edit</Button>
                          {a.status !== 'ended' && <Button variant="secondary" className="py-1" onClick={() => stopNow(a)}>Stop now</Button>}
                          <Button variant="danger" className="py-1" onClick={() => removeAccess(a)}>Remove</Button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>

                {!canChangeAccess && (
                  <p className="rounded-lg bg-surface p-3 text-sm">
                    {isMe ? 'You cannot change your own access.' : 'Only the super admin can change a super admin.'}
                  </p>
                )}

                {canChangeAccess && !accessForm && <Button variant="secondary" onClick={() => setAccessForm(blankAccess())}>Give a role</Button>}
                {canChangeAccess && accessForm && (
                  <div className="space-y-3 rounded-lg bg-surface p-4">
                    <div className="font-medium">{accessForm.id ? 'Change this access' : 'Give a role'}</div>
                    <AccessFields value={accessForm} onChange={setAccessForm} roleOptions={roleOptions} />
                    <div className="flex gap-2">
                      <Button onClick={saveAccess}>{accessForm.id ? 'Save access' : 'Give access'}</Button>
                      <Button variant="secondary" onClick={() => setAccessForm(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
