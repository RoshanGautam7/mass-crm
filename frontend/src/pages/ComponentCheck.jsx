import { useState } from 'react';
import { toast } from '../components/Toast.jsx';
import { masterLookup } from '../lib/master.js';
import TypeAhead from '../components/TypeAhead.jsx';
import DataTable from '../components/DataTable.jsx';
import FileUploader from '../components/FileUploader.jsx';
import MoneyField from '../components/MoneyField.jsx';
import PermissionGuard from '../components/PermissionGuard.jsx';

// A page to try each shared piece by hand. Only the type-ahead saves anything (to the real master lists).
const SAMPLE_LINERS = ['MSC', 'Maersk', 'CMA CGM', 'Evergreen', 'COSCO'].map((name, i) => ({ id: i + 1, name }));

const COLUMNS = [
  { key: 'name', header: 'Liner' },
  { key: 'id', header: 'Number' },
];

export default function ComponentCheck() {
  const [liner, setLiner] = useState(null);
  const [port, setPort] = useState(null);
  const [party, setParty] = useState(null);
  const [cost, setCost] = useState('');
  const [selling, setSelling] = useState('');

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-2xl font-semibold">Component check</h1>

      <section>
        <h2 className="mb-2 font-semibold">Toasts</h2>
        <div className="flex flex-wrap gap-2">
          {['success', 'error', 'warning', 'info'].map((type) => (
            <button key={type} type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm capitalize" onClick={() => toast(type, `This is a ${type} message.`)}>
              {type}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Type-ahead (saves to the real master lists)</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <TypeAhead label="Liner" value={liner} onChange={setLiner} {...masterLookup('liners')} />
          <TypeAhead label="India arrival port" value={port} onChange={setPort} {...masterLookup('ports', { type: 'INDIA_ARRIVAL' })} />
          <TypeAhead label="Party" value={party} onChange={setParty} {...masterLookup('parties')} />
        </div>
        <p className="mt-2 text-sm text-slate-500">Selected: {[liner, port, party].map((x) => x?.name || 'nothing').join(' / ')}</p>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Money fields (hidden without permission)</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField label="Cost price" kind="cost" value={cost} onChange={setCost} />
          <MoneyField label="Selling price" kind="selling" value={selling} onChange={setSelling} />
          <MoneyField label="Shown as text" kind="cost" value={cost} />
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Permission guard</h2>
        <PermissionGuard permission="settings.manage"><p className="text-sm">You can see this because you can manage settings.</p></PermissionGuard>
        <PermissionGuard permission="not.a.real.permission"><p className="text-sm">This needs a permission that does not exist. The super admin passes every check, so only the super admin sees it.</p></PermissionGuard>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">File uploader</h2>
        <FileUploader onUpload={async (file) => toast('success', `${file.name} passed the checks. Nothing was saved.`)} />
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Data table</h2>
        <DataTable columns={COLUMNS} rows={SAMPLE_LINERS} pageSize={4} />
      </section>
    </div>
  );
}
