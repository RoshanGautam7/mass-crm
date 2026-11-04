import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toast } from '../../components/Toast.jsx';
import DataTable from '../../components/DataTable.jsx';
import Button from '../../components/Button.jsx';
import Badge from '../../components/Badge.jsx';

// Every permission the app can check, and which roles have it. This is a reference list.
// Permissions are not made here: each one only works because the app's code checks for it,
// so a new one is added when a new feature is built. Choosing who gets what is done on the Roles tab.
export default function PermissionsTab() {
  const [rows, setRows] = useState([]);

  const load = () => api('/roles/permissions').then(setRows).catch(() => {});
  useEffect(() => { load(); }, []);

  // Only for tidying up one that was added earlier and does nothing.
  async function remove(row) {
    const warning = row.roles.length ? `\n\nIt will be taken away from ${row.roles.length} role${row.roles.length === 1 ? '' : 's'} (${row.roles.join(', ')}).` : '';
    if (!window.confirm(`Remove "${row.label}"?${warning}`)) return;
    try {
      await api(`/roles/permissions/${row.id}`, { method: 'DELETE' });
      toast('success', 'Permission removed.');
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const columns = [
    { key: 'groupName', header: 'Group' },
    {
      key: 'label', header: 'What it allows',
      render: (r) => (
        <span>
          {r.label}
          <span className="block font-mono text-xs text-slate-500">{r.key}</span>
        </span>
      ),
    },
    {
      key: 'usedByText', header: 'Roles that have it',
      render: (r) => {
        if (!r.roles.length) return <span className="text-slate-500">No role yet</span>;
        return <span className="text-sm">{r.roles.join(', ')}</span>;
      },
    },
    {
      key: 'actions', header: '', sortable: false,
      render: (r) => (r.builtIn ? null : (
        <div className="flex items-center justify-end gap-2">
          <Badge tone="warning">Does nothing</Badge>
          <Button variant="danger" onClick={() => remove(r)}>Remove</Button>
        </div>
      )),
    },
  ];

  return (
    <div>
      <p className="mb-4 max-w-3xl text-sm text-slate-600">
        These are all the things the app can check. To give someone one of them, tick it on a role in the Roles tab. New kinds of permission are added when a new feature is built.
      </p>
      <DataTable columns={columns} rows={rows.map((r) => ({ ...r, usedByText: r.roles.join(' ') }))} pageSize={15} />
    </div>
  );
}
