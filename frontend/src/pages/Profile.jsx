import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { toast } from '../components/Toast.jsx';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/Button.jsx';
import Field from '../components/Field.jsx';
import FileUploader from '../components/FileUploader.jsx';

// The person's own page: photo, name, phone and job title. The email is shown but only an owner or admin changes it.
export default function Profile() {
  const { user, setUser, photoUrl, newPhoto } = useAuth();
  const [form, setForm] = useState({ name: user.name, phone: user.phone || '', jobTitle: user.jobTitle || '' });
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState([]);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const changed = form.name !== user.name || form.phone !== (user.phone || '') || form.jobTitle !== (user.jobTitle || '');

  useEffect(() => { api('/auth/me/access', { quiet: true }).then(setAccess).catch(() => {}); }, []);

  async function save(e) {
    e.preventDefault();
    if (!form.name.trim()) return toast('error', 'Enter your name.');
    setBusy(true);
    try {
      setUser(await api('/auth/me', { method: 'PUT', body: form }));
      toast('success', 'Your details have been saved.');
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  async function uploadPhoto(file) {
    const formData = new FormData();
    formData.append('file', file);
    try {
      setUser(await api('/auth/me/photo', { method: 'POST', form: formData }));
      newPhoto();
      toast('success', 'Your photo has been changed.');
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function removePhoto() {
    if (!window.confirm('Remove your photo?')) return;
    try {
      setUser(await api('/auth/me/photo', { method: 'DELETE' }));
      toast('success', 'Your photo has been removed.');
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl font-semibold">My profile</h1>
      <p className="mb-6 text-sm text-slate-600">Change your photo and details here. Your email and your access are changed by an owner or admin.</p>

      <section className="mb-6 rounded-xl border border-slate-200 p-5">
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <Avatar name={user.name} src={photoUrl} size="h-20 w-20" text="text-2xl" />
          <div>
            <div className="text-lg font-semibold">{user.name}</div>
            <div className="text-sm text-slate-600">{user.jobTitle ? `${user.jobTitle} · ` : ''}{user.role}</div>
          </div>
          {user.hasPhoto && <Button variant="danger" className="ml-auto" onClick={removePhoto}>Remove photo</Button>}
        </div>
        <FileUploader onUpload={uploadPhoto} allowed={['jpg', 'jpeg', 'png']} maxMb={3} label={user.hasPhoto ? 'Choose a new photo or drop it here' : 'Choose a photo or drop it here'} />
      </section>

      <form onSubmit={save} className="mb-6 rounded-xl border border-slate-200 p-5">
        <h2 className="mb-3 font-semibold text-primary">My details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" value={form.name} onChange={set('name')} maxLength={100} />
          <Field label="Job title" value={form.jobTitle} onChange={set('jobTitle')} maxLength={60} placeholder="For example Documents officer" />
          <Field label="Phone" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} placeholder="For example 98XXXXXXXX" />
          <Field label="Email" value={user.email} onChange={() => {}} disabled hint="Only an owner or admin can change your email." />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button type="submit" disabled={busy || !changed}>{busy ? 'Saving...' : 'Save details'}</Button>
          {changed && <button type="button" className="text-sm text-slate-600 hover:underline" onClick={() => setForm({ name: user.name, phone: user.phone || '', jobTitle: user.jobTitle || '' })}>Undo changes</button>}
        </div>
      </form>

      <section className="mb-6 rounded-xl border border-slate-200 p-5">
        <h2 className="mb-3 font-semibold text-primary">My access</h2>
        {access.length === 0 ? (
          <p className="text-sm text-slate-500">No access to show.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {access.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{a.role}</span>
                <span className="text-slate-600">{a.permanent ? 'Permanent' : `${a.startDate} to ${a.endDate}`}{a.status !== 'active' ? ` (${a.status})` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 p-5">
        <h2 className="mb-1 font-semibold text-primary">Password</h2>
        <p className="mb-3 text-sm text-slate-600">Change it when you think someone else knows it.</p>
        <Link to="/account" className="inline-block rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-surface">Change password</Link>
      </section>
    </div>
  );
}
