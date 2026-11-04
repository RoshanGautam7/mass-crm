import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from '../components/Toast.jsx';
import MasterTab from './master/MasterTab.jsx';
import Modal from '../components/Modal.jsx';
import Button from '../components/Button.jsx';

// Tick which documents a shipment type needs, and whether each one is required.
function RequiredDocuments({ type, onClose, onSaved }) {
  const [documentTypes, setDocumentTypes] = useState([]);
  const [picked, setPicked] = useState(() => Object.fromEntries(type.documents.map((d) => [d.documentTypeId, d.required])));

  useEffect(() => { api('/document-types').then((list) => setDocumentTypes(list.filter((d) => d.active))).catch(() => {}); }, []);

  const toggle = (id) => setPicked((p) => {
    const next = { ...p };
    if (id in next) delete next[id]; else next[id] = true;
    return next;
  });

  async function save() {
    const documents = Object.entries(picked).map(([id, required]) => ({ documentTypeId: Number(id), required }));
    try {
      await api(`/shipment-types/${type.id}/documents`, { method: 'PUT', body: { documents } });
      toast('success', 'Required documents saved.');
      onSaved();
      onClose();
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <Modal title={`Documents for ${type.name}`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Tick every document this type needs. Untick "Required" for ones that are only nice to have.</p>
      <ul className="space-y-2">
        {documentTypes.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={d.id in picked} onChange={() => toggle(d.id)} />
              {d.name}
            </label>
            {d.id in picked && (
              <label className="flex items-center gap-1 text-slate-600">
                <input type="checkbox" checked={picked[d.id]} onChange={(e) => setPicked({ ...picked, [d.id]: e.target.checked })} />
                Required
              </label>
            )}
          </li>
        ))}
        {documentTypes.length === 0 && <li className="text-sm text-slate-500">Add some document types first.</li>}
      </ul>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}

const nameOnly = { fields: [{ key: 'name', label: 'Name' }], columns: [{ key: 'name', header: 'Name' }], hasActive: true };

export default function DocumentSetup() {
  const [tab, setTab] = useState('documents');
  const [editing, setEditing] = useState(null);
  const [version, setVersion] = useState(0);

  const configs = {
    documents: { ...nameOnly, path: 'document-types', noun: 'Document type' },
    shipments: {
      ...nameOnly,
      path: 'shipment-types',
      noun: 'Shipment type',
      columns: [
        { key: 'name', header: 'Name' },
        { key: 'documentCount', header: 'Documents needed', render: (r) => `${r.documents.filter((d) => d.required).length} required, ${r.documents.filter((d) => !d.required).length} optional` },
      ],
      extraActions: (row) => <Button variant="secondary" onClick={() => setEditing(row)}>Required documents</Button>,
    },
  };
  const tabs = [{ id: 'documents', label: 'Document types' }, { id: 'shipments', label: 'Shipment types' }];

  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Document setup</h1>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${tab === t.id ? 'border-primary text-primary' : 'border-transparent text-slate-600 hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <MasterTab key={`${tab}-${version}`} config={configs[tab]} />
      {editing && <RequiredDocuments type={editing} onClose={() => setEditing(null)} onSaved={() => setVersion((v) => v + 1)} />}
    </div>
  );
}
