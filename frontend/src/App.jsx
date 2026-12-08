import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import PermissionGuard from './components/PermissionGuard.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Account from './pages/Account.jsx';
import Profile from './pages/Profile.jsx';
import Jobs from './pages/Jobs.jsx';
import JobForm from './pages/JobForm.jsx';
import JobDetail from './pages/JobDetail.jsx';
import DeletedJobs from './pages/DeletedJobs.jsx';
import Reports from './pages/Reports.jsx';
import Reminders from './pages/Reminders.jsx';
import Todos from './pages/Todos.jsx';
import Feedback from './pages/Feedback.jsx';
import Currency from './pages/Currency.jsx';
import MasterData from './pages/MasterData.jsx';
import DocumentSetup from './pages/DocumentSetup.jsx';
import Access from './pages/Access.jsx';
import Settings from './pages/Settings.jsx';
import ComponentCheck from './pages/ComponentCheck.jsx';

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-slate-500">Loading...</div>;
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="account" element={<Account />} />
        <Route path="profile" element={<Profile />} />
        <Route path="jobs" element={<PermissionGuard permission="jobs.view" redirect><Jobs /></PermissionGuard>} />
        <Route path="jobs/deleted" element={<PermissionGuard anyOf={['jobs.delete', 'audit.view']} redirect><DeletedJobs /></PermissionGuard>} />
        <Route path="jobs/new"element={<PermissionGuard permission="jobs.create" redirect><JobForm /></PermissionGuard>} />
        <Route path="jobs/:id" element={<PermissionGuard permission="jobs.view" redirect><JobDetail /></PermissionGuard>} />
        <Route path="jobs/:id/edit" element={<PermissionGuard permission="jobs.create" redirect><JobForm /></PermissionGuard>} />
        <Route path="reports" element={<PermissionGuard permission="reports.view" redirect><Reports /></PermissionGuard>} />
        <Route path="reminders" element={<PermissionGuard permission="reminders.view" redirect><Reminders /></PermissionGuard>} />
        <Route path="todo" element={<Todos />} />
        <Route path="feedback" element={<PermissionGuard permission="feedback.manage" redirect><Feedback /></PermissionGuard>} />
        <Route path="currency" element={<Currency />} />
        <Route path="master-data" element={<PermissionGuard permission="master.manage" redirect><MasterData /></PermissionGuard>} />
        <Route path="document-setup" element={<PermissionGuard permission="settings.manage" redirect><DocumentSetup /></PermissionGuard>} />
        <Route path="access" element={<PermissionGuard permission="users.manage" redirect><Access /></PermissionGuard>} />
        <Route path="settings" element={<PermissionGuard permission="settings.manage" redirect><Settings /></PermissionGuard>} />
        {import.meta.env.DEV && <Route path="components" element={<PermissionGuard permission="settings.manage" redirect><ComponentCheck /></PermissionGuard>} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
