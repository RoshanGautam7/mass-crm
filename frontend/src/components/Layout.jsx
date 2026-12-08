import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';

// Menu items appear only when the user has the permission. More are added by later modules.
const MENU = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/jobs', label: 'Shipments', permission: 'jobs.view' },
  { to: '/todo', label: 'To do' },
  { to: '/reminders', label: 'Reminders', permission: 'reminders.view' },
  { to: '/currency', label: 'Currency' },
  { to: '/reports', label: 'Reports', permission: 'reports.view' },
  { to: '/master-data', label: 'Master data', permission: 'master.manage' },
  { to: '/document-setup', label: 'Document setup', permission: 'settings.manage' },
  { to: '/access', label: 'Users and access', permission: 'users.manage' },
  { to: '/feedback', label: 'Ideas and bugs', permission: 'feedback.manage' },
  { to: '/settings', label: 'Settings', permission: 'settings.manage' },
  // A tool for trying the shared pieces by hand. Only in the development build.
  ...(import.meta.env.DEV ? [{ to: '/components', label: 'Component check', permission: 'settings.manage' }] : []),
];

export default function Layout() {
  const { user, logout, can, photoUrl } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const menuBox = useRef(null);

  // The profile menu closes on a click anywhere else, on Escape, and when the page changes.
  useEffect(() => {
    const away = (e) => { if (menuBox.current && !menuBox.current.contains(e.target)) setMenu(false); };
    const esc = (e) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => setMenu(false), [pathname]);

  // The browser tab names the screen, like Shipments - Mass Group CRM.
  useEffect(() => {
    const here = MENU.filter((m) => !m.end && pathname.startsWith(m.to)).sort((a, b) => b.to.length - a.to.length)[0];
    const label = pathname === '/account' ? 'Change password' : pathname === '/profile' ? 'My profile' : here?.label;
    document.title = label ? `${label} - Mass Group CRM` : 'Mass Group CRM';
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="no-print border-b border-slate-200 bg-surface md:w-60 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between p-4 md:block">
          <Logo className="h-14 md:h-auto md:w-full" />
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {MENU.filter((m) => !m.permission || can(m.permission)).map((m) => (
            <NavLink
              key={m.to}
              to={m.to}
              end={m.end}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-primary text-white' : 'text-ink hover:bg-white'}`
              }
            >
              {m.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex-1">
        <header className="no-print flex items-center justify-end gap-4 border-b border-slate-200 px-6 py-3 text-sm">
          <div className="relative" ref={menuBox}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menu}
              className="flex items-center gap-3 rounded-full py-1 pl-1 pr-3 hover:bg-surface"
              onClick={() => setMenu((m) => !m)}
            >
              <Avatar name={user.name} src={photoUrl} />
              <span className="text-left leading-tight">
                <span className="block font-semibold">{user.name}</span>
                <span className="block text-xs text-slate-500">{user.role}</span>
              </span>
              <span aria-hidden="true" className="text-xs text-slate-500">▾</span>
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                <div className="flex items-center gap-3 border-b border-slate-100 px-2 pb-3 pt-2">
                  <Avatar name={user.name} src={photoUrl} size="h-12 w-12" text="text-base" />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{user.name}</div>
                    <div className="truncate text-xs text-slate-500">{user.email}</div>
                  </div>
                </div>
                <button type="button" role="menuitem" className="mt-1 block w-full rounded-lg px-3 py-2 text-left hover:bg-surface" onClick={() => navigate('/profile')}>My profile</button>
                <button type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-surface" onClick={() => navigate('/account')}>Change password</button>
                <button type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left text-danger hover:bg-red-50" onClick={logout}>Log out</button>
              </div>
            )}
          </div>
        </header>
        <main className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
