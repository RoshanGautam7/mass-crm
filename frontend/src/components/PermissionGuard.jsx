import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';

// <PermissionGuard permission="settings.manage">...</PermissionGuard>
// With redirect, people without permission are sent to the home screen. Without it, the content just does not show.
// The server still checks everything. This only keeps the screens tidy.
export default function PermissionGuard({ permission, anyOf, redirect = false, children }) {
  const { can } = useAuth();
  const keys = anyOf || [permission];
  if (keys.some(can)) return children;
  return redirect ? <Navigate to="/" replace /> : null;
}
