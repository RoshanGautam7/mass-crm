import { useState } from 'react';
import MasterTab from './master/MasterTab.jsx';
import Badge from '../components/Badge.jsx';
import PartyDocuments from '../components/PartyDocuments.jsx';

const PORT_TYPES = [
  { value: 'CHINA_DEPARTURE', label: 'China departure' },
  { value: 'INDIA_ARRIVAL', label: 'India arrival' },
  { value: 'NEPAL_BORDER', label: 'Nepal border' },
];
const portTypeLabel = (value) => PORT_TYPES.find((t) => t.value === value)?.label || value;

const TABS = [
  {
    id: 'liners', label: 'Liners',
    config: {
      path: 'liners', noun: 'Liner', hasActive: true,
      fields: [{ key: 'name', label: 'Name' }, { key: 'contact', label: 'Contact' }],
      columns: [{ key: 'name', header: 'Liner' }, { key: 'contact', header: 'Contact' }],
    },
  },
  {
    id: 'ports', label: 'Ports',
    config: {
      path: 'ports', noun: 'Port', hasActive: true, bulkType: PORT_TYPES,
      fields: [{ key: 'name', label: 'Name' }, { key: 'type', label: 'Port type', options: PORT_TYPES }, { key: 'country', label: 'Country (filled in for you if empty)' }],
      columns: [{ key: 'name', header: 'Port' }, { key: 'type', header: 'Type', render: (r) => portTypeLabel(r.type) }, { key: 'country', header: 'Country' }],
    },
  },
  {
    id: 'parties', label: 'Parties',
    config: {
      path: 'parties', noun: 'Party', hasActive: false,
      fields: [
        { key: 'name', label: 'Name' },
        { key: 'contactPerson', label: 'Contact person' },
        { key: 'phone', label: 'Phone' },
        { key: 'email', label: 'Email' },
        { key: 'factoryAddress', label: 'Factory address' },
        { key: 'panNumber', label: 'PAN number (9 digits)' },
        { key: 'eximCode', label: 'EXIM code' },
      ],
      columns: [
        { key: 'name', header: 'Party' },
        { key: 'contactPerson', header: 'Contact person' },
        { key: 'phone', header: 'Phone' },
        { key: 'panNumber', header: 'PAN number' },
        { key: 'eximCode', header: 'EXIM code' },
        // Which of the two papers are in. A missing one is easy to spot before it is needed for customs.
        {
          key: 'papers', header: 'Papers', sortable: false,
          render: (r) => (
            <span className="flex flex-wrap gap-1">
              {['PAN', 'EXIM'].map((kind) => (r.documents || []).some((d) => d.kind === kind)
                ? <Badge key={kind} tone="success">{kind}</Badge>
                : <Badge key={kind} tone="warning">{kind} missing</Badge>)}
            </span>
          ),
        },
      ],
      renderExtra: (row, reload) => <PartyDocuments party={row} onChange={reload} />,
      newHint: 'After you save the party, you can upload its PAN document and EXIM code document here.',
    },
  },
];

export default function MasterData() {
  const [tab, setTab] = useState('liners');
  const current = TABS.find((t) => t.id === tab);
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Master data</h1>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => (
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
      <MasterTab key={current.id} config={current.config} />
    </div>
  );
}
