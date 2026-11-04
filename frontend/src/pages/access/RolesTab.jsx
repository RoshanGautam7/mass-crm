import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { toast } from '../../components/Toast.jsx';
import DataTable from '../../components/DataTable.jsx';
import Modal from '../../components/Modal.jsx';
import Field from '../../components/Field.jsx';
import Button from '../../components/Button.jsx';
import Badge from '../../components/Badge.jsx';
import PermissionPicker from '../../components/PermissionPicker.jsx';

export default function RolesTab() {
  const { can } = useAuth();
  const [rows, setRows] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [editing, setEditing] = useState(null);

  const load = () => api('/roles').then(setRows).catch(() => {});
  useEffect(() => {
    load();
    api('/roles/permissions').then(setPermissions).catch(() => {});
  }, []);

  async function save() {
    const { id, name, description, permissionKeys } = editing;
    try {
      await api(id ? `/roles/${id}` : '/roles', { method: id ? 'PUT' : 'POST', body: { name, description, permissionKeys } });
      toast('success', id ? 'Role saved.' : 'Role added.');
      setEditing(null);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(row) {
    if (!window.confirm(`Remove the ${row.name} role?`)) return;
    try {
      await api(`/roles/${row.id}`, { method: 'DELETE' });
      toast('success', 'Role removed.');
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const columns = [
    { key: 'name', header: 'Role', render: (r) => <span>{r.name} {r.isSuperAdmin && <Badge tone="info">Full access</Badge>}</span> },
    { key: 'description', header: 'Description' },
    { key: 'permissionCount', header: 'Permissions', render: (r) => (r.isSuperAdmin ? 'All' : r.permissionKeys.length) },
    { key: 'userCount', header: 'People' },
    {
      key: 'actions', header: '', sortable: false,
      render: (r) => r.isSuperAdmin ? null : (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setEditing(r)}>Edit</Button>
          <Button variant="danger" onClick={() => remove(r)}>Remove</Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditing({ name: '', description: '', permissionKeys: [] })}>Add role</Button>
      </div>
      <DataTable columns={columns} rows={rows.map((r) => ({ ...r, permissionCount: r.permissionKeys.length }))} />

      {editing && (
        <Modal wide title={editing.id ? 'Edit role' : 'Add role'} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <Field label="Name" value={editing.name} onChange={(name) => setEditing({ ...editing, name })} />
            <Field label="Description" value={editing.description ?? ''} onChange={(description) => setEditing({ ...editing, description })} />
            <div>
              <div className="mb-2 text-sm font-medium">What this role can do</div>
              <PermissionPicker permissions={permissions} value={editing.permissionKeys} grantable={can} onChange={(permissionKeys) => setEditing({ ...editing, permissionKeys })} />
              <p className="mt-3 text-xs text-slate-500">This is everything the app can check. A new kind of permission is added when a new feature is built.</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={save}>Save</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
