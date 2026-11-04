import { useState } from 'react';
import UsersTab from './access/UsersTab.jsx';
import RolesTab from './access/RolesTab.jsx';
import PermissionsTab from './access/PermissionsTab.jsx';

const TABS = [
  { id: 'users', label: 'Users', Component: UsersTab },
  { id: 'roles', label: 'Roles', Component: RolesTab },
  { id: 'permissions', label: 'Permissions', Component: PermissionsTab },
];

export default function Access() {
  const [tab, setTab] = useState('users');
  const { Component } = TABS.find((t) => t.id === tab);
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Users and access</h1>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${tab === t.id ? 'border-primary text-primary' : 'border-transparent text-slate-600 hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Component />
    </div>
  );
}
