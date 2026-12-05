import { useState } from 'react';
import '@fontsource-variable/plus-jakarta-sans';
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

  const field = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[15px] transition placeholder:text-slate-400 hover:border-slate-300 focus:border-secondary focus:bg-white focus:ring-4 focus:ring-secondary/15 focus:outline-none focus-visible:outline-none';

  return (
    <div className="grid min-h-screen bg-white font-login antialiased lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel, wide screens only. The arcs echo the logo. */}
      <aside className="relative hidden overflow-hidden bg-slate-950 p-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden="true" className="absolute -top-40 -left-32 h-[32rem] w-[32rem] rounded-full bg-primary/45 blur-3xl" />
        <div aria-hidden="true" className="absolute -right-32 -bottom-40 h-[34rem] w-[34rem] rounded-full bg-secondary/40 blur-3xl" />
        <svg aria-hidden="true" viewBox="0 0 600 600" className="absolute top-1/2 -right-40 w-[44rem] -translate-y-1/2" fill="none">
          <ellipse cx="300" cy="300" rx="270" ry="120" transform="rotate(-18 300 300)" className="stroke-primary/60" strokeWidth="2" />
          <ellipse cx="300" cy="300" rx="220" ry="90" transform="rotate(-18 300 300)" className="stroke-white/10" strokeWidth="1.5" />
          <path d="M60 540C140 320 300 180 560 90" className="stroke-secondary/60" strokeWidth="2" />
        </svg>

        <p className="relative text-sm font-semibold tracking-[0.25em] text-white/70 uppercase">Mass Group CRM</p>
        <div className="relative max-w-lg">
          <h2 className="text-5xl leading-[1.12] font-extrabold tracking-tight">
            Every container, <span className="block text-secondary">anywhere to Nepal.</span>
          </h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-slate-300">Shipment entry, documents and tracking in one place.</p>
        </div>
        <p className="relative text-sm text-slate-400">Service &middot; Industry &middot; Trading</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-10">
        <form onSubmit={submit} className="w-full max-w-sm">
          <Logo className="mx-auto mb-8 h-28 [clip-path:inset(2px)]" />
          <h1 className="text-center text-3xl font-extrabold tracking-tight">Welcome back</h1>
          <p className="mt-2 mb-8 text-center text-sm text-slate-500">Use the email and password you were given.</p>
          <label className="mb-5 block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Email</span>
            <input type="email" required autoFocus autoComplete="username" placeholder="name@company.com" className={field} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="mb-8 block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Password</span>
            <PasswordInput required autoComplete="current-password" placeholder="Enter your password" className={field} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" disabled={busy} className="w-full cursor-pointer rounded-xl bg-primary py-3.5 font-bold text-white shadow-lg shadow-primary/25 transition hover:bg-primary-dark hover:shadow-primary/40 active:scale-[0.99] disabled:cursor-wait disabled:opacity-60">
            {busy ? 'Logging in...' : 'Log in'}
          </button>
        </form>
      </main>
    </div>
  );
}
