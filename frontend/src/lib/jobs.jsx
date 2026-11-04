import Badge from '../components/Badge.jsx';

export const STATUSES = [
  { value: 'CONFIRMED', label: 'Confirmed', tone: 'neutral' },
  { value: 'DEPARTED', label: 'Departed', tone: 'info' },
  { value: 'AT_INDIA_PORT', label: 'At India port', tone: 'info' },
  { value: 'AT_BIRGUNJ', label: 'At Birgunj', tone: 'info' },
  { value: 'BILLED', label: 'Billed', tone: 'info' },
  { value: 'AT_FACTORY', label: 'At factory', tone: 'info' },
  { value: 'UNLOADED', label: 'Unloaded', tone: 'info' },
  { value: 'COMPLETE', label: 'Complete', tone: 'success' },
];

export const statusIndex = (value) => STATUSES.findIndex((s) => s.value === value);
export const statusLabel = (value) => STATUSES.find((s) => s.value === value)?.label || value;

export function StatusBadge({ status }) {
  const s = STATUSES.find((x) => x.value === status);
  return <Badge tone={s?.tone}>{s?.label || status}</Badge>;
}

export const CONTAINER_SIZES = ['20 ft', '40 ft', '40 ft HC'].map((v) => ({ value: v, label: v }));
export const BORDER_ENTRIES = [{ value: 'BIRGUNJ', label: 'Birgunj' }, { value: 'NEPALGUNJ', label: 'Nepalgunj' }];
export const TRANSPORT_MODES = [{ value: 'RAIL', label: 'Rail' }, { value: 'ROAD', label: 'Road' }];
export const CHARGE_STAGES = [{ value: 'INDIA_PORT', label: 'India port' }, { value: 'BIRGUNJ', label: 'Birgunj' }];

// Quick preview while typing the job form. The server works out the real numbers when saving.
const n = (v) => Number(v) || 0;
export function previewBill({ transportMode, money }) {
  const m = money;
  const base = { cost: n(m.costPrice), selling: n(m.sellingPrice) };
  const road = transportMode === 'ROAD' ? { cost: n(m.roadCost), selling: n(m.roadSelling) } : { cost: 0, selling: 0 };
  const customs = m.customsByUs ? { cost: n(m.customsCost), selling: n(m.customsCost) + n(m.customsMgmtFee) } : { cost: 0, selling: 0 };
  const finalBill = base.selling + road.selling + customs.selling;
  const cost = base.cost + road.cost + customs.cost;
  return { finalBill, profit: finalBill - cost };
}

// The 14 day billing countdown. Amber when running low, red when urgent or overdue. Always an icon and words.
export function BillingBadge({ billing }) {
  if (!billing) return null;
  const { daysLeft, level } = billing;
  const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
  const text = daysLeft < 0 ? `Overdue by ${plural(-daysLeft)}` : daysLeft === 0 ? 'Bill today' : `${plural(daysLeft)} left to bill`;
  return <Badge tone={level === 'danger' ? 'danger' : level === 'warning' ? 'warning' : 'info'}>{text}</Badge>;
}

// How a status reads in a sentence: "Marked as at the India port".
export const STATUS_PHRASE = {
  CONFIRMED: 'confirmed', DEPARTED: 'departed', AT_INDIA_PORT: 'at the India port', AT_BIRGUNJ: 'at Birgunj',
  BILLED: 'billed', AT_FACTORY: 'at the factory', UNLOADED: 'unloaded', COMPLETE: 'complete',
};
