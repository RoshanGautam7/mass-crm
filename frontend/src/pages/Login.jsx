import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import Logo from '../components/Logo.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await login(email, password);
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-lg">
        <Logo className="mx-auto mb-6 h-28" />
        <h1 className="mb-1 text-center text-xl font-semibold">Log in</h1>
        <p className="mb-6 text-center text-sm text-slate-500">Use the email and password you were given.</p>
        <label className="mb-4 block">
          <span className="mb-1 block text-sm font-medium">Email</span>
          <input type="email" required autoFocus className="w-full rounded-lg border border-slate-300 px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="mb-6 block">
          <span className="mb-1 block text-sm font-medium">Password</span>
          <PasswordInput required className="w-full rounded-lg border border-slate-300 px-3 py-2" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" disabled={busy} className="w-full rounded-lg bg-primary py-2.5 font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
          {busy ? 'Logging in...' : 'Log in'}
        </button>
      </form>
    </div>
  );
}
