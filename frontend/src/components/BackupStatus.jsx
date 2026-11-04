import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from './Toast.jsx';
import Badge from './Badge.jsx';
import Button from './Button.jsx';

const size = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// How the last backup went, with a button to take one now. Shown under the Backups settings.
export default function BackupStatus({ refreshKey }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api('/backup/status', { quiet: true }).then(setStatus).catch(() => {});
  useEffect(() => { load(); }, [refreshKey]);

  async function backUp() {
    setBusy(true);
    try {
      const r = await api('/backup/run', { method: 'POST' });
      toast(r.ok ? 'success' : 'error', r.ok ? 'Backup finished.' : `The backup did not finish: ${r.error}`);
      load();
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  const last = status?.last;
  return (
    <div className="mt-4 rounded-lg bg-surface p-4 text-sm">
      {status?.problem && <p className="mb-2"><Badge tone="danger">{status.problem}</Badge></p>}
      {!status?.problem && !last && <p className="mb-2 text-slate-600">No backup has been made yet.</p>}
      {last && (
        <p className="mb-2">
          {last.ok ? <Badge tone="success">Last backup worked</Badge> : <Badge tone="danger">Last backup failed</Badge>}{' '}
          <span className="text-slate-600">{new Date(last.at).toLocaleString()}</span>
          {last.ok ? (
            <span className="block text-slate-600">Database {size(last.dumpBytes)}, {last.uploadsCopied} new uploaded files copied, {last.uploadsTotal} files in total.</span>
          ) : (
            <span className="block">{last.error}</span>
          )}
        </p>
      )}
      {status?.folder && <p className="mb-3 text-xs text-slate-500">Saved in {status.folder}</p>}
      <Button variant="secondary" disabled={busy} onClick={backUp}>{busy ? 'Backing up...' : 'Back up now'}</Button>
      <span className="ml-3 text-xs text-slate-500">Save your changes first. A new backup time takes effect straight away.</span>
    </div>
  );
}
