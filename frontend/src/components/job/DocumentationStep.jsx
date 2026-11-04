import { useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { toast } from '../Toast.jsx';
import Badge from '../Badge.jsx';
import Button from '../Button.jsx';
import JobDocuments from './JobDocuments.jsx';

// The documentation work between leaving China and reaching the India port: the checklist, the uploads,
// and the sign-off that says it is complete, with who signed it off and when.
export default function DocumentationStep({ job, onChange }) {
  const { can } = useAuth();
  // The required documents still without an upload. Null until the checklist has loaded.
  const [missing, setMissing] = useState(null);
  const canSignOff = can('documents.upload') || can('jobs.status');
  // It can only be complete once every required document is uploaded. The server checks this too.
  const blocked = missing !== null && missing.length > 0;
  const billed = ['BILLED', 'AT_FACTORY', 'UNLOADED', 'COMPLETE'].includes(job.status);

  async function signOff() {
    try {
      await api(`/jobs/${job.id}/documentation/complete`, { method: 'POST' });
      toast('success', 'Documentation marked as complete.');
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function reopen() {
    if (!window.confirm('Reopen the documentation? The shipment cannot reach the India port until it is signed off again.')) return;
    try {
      await api(`/jobs/${job.id}/documentation/complete`, { method: 'DELETE' });
      toast('success', 'Documentation reopened.');
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <div className="space-y-4">
      {can('documents.view') && <JobDocuments
        jobId={job.id}
        canUpload={can('documents.upload') && job.status !== 'COMPLETE'}
        embedded
        onLoaded={(d) => setMissing(d.checklist.filter((c) => c.required && !c.uploaded).map((c) => c.name))}
        onChange={onChange}
      />}

      {job.documentsDoneAt ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success bg-green-50 p-3 text-sm">
          <div>
            <Badge tone="success">Documentation complete</Badge>
            <div className="mt-1 text-xs text-slate-700">
              Signed off by <span className="font-medium">{job.documentsDoneBy || 'someone'}</span> on {new Date(job.documentsDoneAt).toLocaleString()}
            </div>
          </div>
          {canSignOff && !billed && <Button variant="secondary" className="py-1.5" onClick={reopen}>Reopen</Button>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning bg-amber-50 p-3 text-sm">
          <div>
            <Badge tone="warning">Documentation not complete yet</Badge>
            <div className="mt-1 text-xs text-slate-700">
              {blocked
                ? `Upload the required documents first. Still missing: ${missing.join(', ')}.`
                : 'The shipment can reach the India port only after the documentation is signed off.'}
            </div>
          </div>
          {canSignOff && <Button onClick={signOff} disabled={blocked} title={blocked ? 'Upload the required documents first' : undefined}>Documentation is complete</Button>}
        </div>
      )}
    </div>
  );
}
