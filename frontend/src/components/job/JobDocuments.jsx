import { useEffect, useState } from 'react';
import { api, previewFile } from '../../lib/api.js';
import { toast } from '../Toast.jsx';
import Badge from '../Badge.jsx';
import Button from '../Button.jsx';
import FileUploader from '../FileUploader.jsx';

const size = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// One section per document the shipment needs, each with its own files and its own upload box.
// embedded drops the box around it, for use inside a step. onLoaded hands the checklist to the page around it.
export default function JobDocuments({ jobId, canUpload, embedded = false, onLoaded, onChange }) {
  const [data, setData] = useState(null);
  const [documentTypes, setDocumentTypes] = useState([]);

  const load = () => api(`/jobs/${jobId}/documents`).then((d) => { setData(d); onLoaded?.(d); }).catch(() => {});
  useEffect(() => {
    load();
    if (canUpload) api('/document-types').then((l) => setDocumentTypes(l.filter((d) => d.active))).catch(() => {});
  }, [jobId]);

  if (!data) return null;

  async function onUpload(sec, file) {
    const form = new FormData();
    form.append('documentTypeId', sec.id);
    form.append('file', file);
    try {
      await api(`/jobs/${jobId}/documents`, { method: 'POST', form });
      toast('success', `${file.name} uploaded.`);
      load();
    } catch {
      // The error is already shown as a toast.
    }
  }

  async function remove(doc) {
    if (!window.confirm(`Remove ${doc.originalName}?`)) return;
    try {
      const res = await api(`/jobs/${jobId}/documents/${doc.id}`, { method: 'DELETE' });
      // The message says when removing it reopened the documentation sign off.
      toast(res.reopened ? 'warning' : 'success', res.message);
      load();
      onChange?.();
    } catch {
      // The error is already shown as a toast.
    }
  }

  const preview = (doc) => previewFile(`/jobs/${jobId}/documents/${doc.id}/download`).catch(() => {});

  // The shipment's own list comes first. With no list set, every active document type gets a section.
  // A type that has files but is no longer on the list still shows, so nothing uploaded is hidden.
  const wanted = data.checklist.length
    ? data.checklist.map((c) => ({ key: c.documentTypeId, id: c.documentTypeId, name: c.name, required: c.required }))
    : documentTypes.map((t) => ({ key: t.id, id: t.id, name: t.name, required: false }));
  const sections = [...wanted];
  for (const d of data.documents) {
    if (!sections.some((s) => s.name === d.documentType)) sections.push({ key: `old-${d.documentType}`, id: null, name: d.documentType, required: false });
  }

  return (
    <section className={embedded ? '' : 'mb-6 rounded-xl border border-slate-200 p-5'}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className={embedded ? 'font-medium' : 'font-semibold text-primary'}>Documents</h3>
        {data.checklist.length > 0 && (data.missingRequired > 0
          ? <Badge tone="danger">{data.missingRequired} required missing</Badge>
          : <Badge tone="success">All required documents uploaded</Badge>)}
      </div>

      {sections.length === 0 && <p className="text-sm text-slate-500">No document types are set up yet.</p>}

      <div className="space-y-4">
        {sections.map((sec) => {
          const files = data.documents.filter((d) => d.documentType === sec.name);
          return (
            <div key={sec.key} className="rounded-lg border border-slate-200 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-medium">{sec.name}</span>
                {files.length > 0 ? <Badge tone="success">Uploaded</Badge> : sec.required ? <Badge tone="danger">Missing</Badge> : <Badge tone="neutral">Optional</Badge>}
              </div>

              {files.length > 0 && (
                <ul className="mb-3 divide-y divide-slate-100 text-sm">
                  {files.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span>{d.originalName}</span>
                        <span className="text-slate-500"> · {size(d.sizeBytes)}</span>
                        <span className="block text-xs text-slate-500">{new Date(d.uploadedAt).toLocaleString()}{d.uploadedBy ? ` by ${d.uploadedBy}` : ''}</span>
                      </span>
                      <span className="flex gap-2">
                        <Button variant="secondary" className="py-1" onClick={() => preview(d)}>Preview</Button>
                        {canUpload && <Button variant="danger" className="py-1" onClick={() => remove(d)}>Remove</Button>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {canUpload && sec.id && (
                <FileUploader
                  onUpload={(file) => onUpload(sec, file)}
                  allowed={data.limits.allowed}
                  maxMb={data.limits.maxMb}
                  label={files.length ? `Add another ${sec.name} file` : `Choose the ${sec.name} file or drop it here`}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
