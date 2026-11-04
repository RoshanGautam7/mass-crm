import { useEffect, useState } from 'react';
import { api, previewFile } from '../lib/api.js';
import { toast } from './Toast.jsx';
import Badge from './Badge.jsx';
import Button from './Button.jsx';
import FileUploader from './FileUploader.jsx';

const SLOTS = [
  { kind: 'PAN', path: 'pan', title: 'PAN document' },
  { kind: 'EXIM', path: 'exim', title: 'EXIM code document' },
];

const size = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// The PAN and EXIM code papers of one party. A new upload replaces the old one. Saved straight away.
export default function PartyDocuments({ party, onChange }) {
  const [limits, setLimits] = useState({ allowed: ['pdf', 'jpg', 'jpeg', 'png'], maxMb: 10 });

  // The allowed types and size come from Settings.
  useEffect(() => { api('/upload-limits', { quiet: true }).then(setLimits).catch(() => {}); }, []);

  async function upload(slot, file) {
    const form = new FormData();
    form.append('file', file);
    try {
      await api(`/parties/${party.id}/documents/${slot.path}`, { method: 'POST', form });
      toast('success', `${slot.title} saved.`);
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(slot) {
    if (!window.confirm(`Remove the ${slot.title} of ${party.name}?`)) return;
    try {
      await api(`/parties/${party.id}/documents/${slot.path}`, { method: 'DELETE' });
      toast('success', `${slot.title} removed.`);
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <section className="border-t border-slate-200 pt-4">
      <h3 className="mb-1 font-semibold text-primary">Papers</h3>
      <p className="mb-3 text-sm text-slate-600">Uploaded files are saved straight away. A new file replaces the old one.</p>
      <div className="space-y-4">
        {SLOTS.map((slot) => {
          const doc = (party.documents || []).find((d) => d.kind === slot.kind);
          return (
            <div key={slot.kind} className="rounded-lg border border-slate-200 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{slot.title}</span>
                {doc ? <Badge tone="success">Uploaded</Badge> : <Badge tone="warning">Missing</Badge>}
              </div>
              {doc && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {doc.originalName} <span className="text-slate-500">· {size(doc.sizeBytes)} · {new Date(doc.uploadedAt).toLocaleDateString()}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button variant="secondary" className="py-1" onClick={() => previewFile(`/parties/${party.id}/documents/${slot.path}/download`).catch(() => {})}>Preview</Button>
                    <Button variant="danger" className="py-1" onClick={() => remove(slot)}>Remove</Button>
                  </span>
                </div>
              )}
              <FileUploader onUpload={(file) => upload(slot, file)} allowed={limits.allowed} maxMb={limits.maxMb} label={doc ? 'Choose a new file to replace it' : 'Choose a file or drop it here'} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
