import { useState } from 'react';
import { api, tokens } from '../lib/api.js';
import { toast } from '../components/Toast.jsx';
import Field from '../components/Field.jsx';
import Button from '../components/Button.jsx';

const BLANK = { currentPassword: '', newPassword: '', confirm: '' };

// Everyone can change their own password here. It ends their other sessions, but not this one.
export default function Account() {
  const [form, setForm] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function save(e) {
    e.preventDefault();
    if (form.newPassword.length < 8) return toast('error', 'The new password needs at least 8 characters.');
    if (form.newPassword !== form.confirm) return toast('error', 'The two new passwords do not match.');
    setBusy(true);
    try {
      const res = await api('/auth/change-password', { method: 'POST', body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      tokens.set({ accessToken: res.accessToken, refreshToken: res.refreshToken });
      toast('success', 'Your password has been changed. You were logged out of any other computers.');
      setForm(BLANK);
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-md">
      <h1 className="mb-1 text-2xl font-semibold">Change password</h1>
      <p className="mb-6 text-sm text-slate-600">Use at least 8 characters. Pick something nobody else would guess.</p>
      <div className="space-y-4">
        <Field label="Current password" type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />
        <Field label="New password" type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} />
        <Field label="New password again" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
        <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Change password'}</Button>
      </div>
    </form>
  );
}
