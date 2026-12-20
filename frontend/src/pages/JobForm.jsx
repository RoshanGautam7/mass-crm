import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { masterLookup } from '../lib/master.js';
import { toast } from '../components/Toast.jsx';
import { BORDER_ENTRIES, CONTAINER_SIZES, TRANSPORT_MODES, previewBill, statusIndex } from '../lib/jobs.jsx';
import TypeAhead from '../components/TypeAhead.jsx';
import Field from '../components/Field.jsx';
import MoneyField from '../components/MoneyField.jsx';
import Button from '../components/Button.jsx';

const BOOKING_OPTIONS = [
  { value: '', label: 'Not set' },
  { value: 'MASS', label: 'Mass' },
  { value: 'PARTY', label: 'Party' },
];

const BLANK = {
  billNumber: '', party: null, liner: null, shipmentTypeId: '', containerSize: '40 ft', quantity: '1',
  isLcl: false, containerFill: '', bookingBy: '', commodity: '', remarks: '', lcDate: '',
  departurePort: null, indiaPort: null, borderEntry: 'BIRGUNJ', transportMode: 'RAIL',
  etd: '', etaIndia: '', etaBirgunj: '',
  priceFinal: null, // not chosen yet, so it has to be picked
  invoiceNo: null, // read only, assigned by the server when the shipment is billed
  money: { costPrice: '', sellingPrice: '', roadCost: '', roadSelling: '', customsByUs: false, customsCost: '', customsMgmtFee: '' },
  // Tracking register and invoice details. All optional, filled in as the shipment moves.
  jobNo: '', igmNo: '', ciSubmissionDate: '', shipperName: '', mblNo: '', hblNo: '', lcTtBankDocNo: '',
  containerNo: '', latestStatus: '', docReceivedDate: '', kolkataDocReceivedDate: '', bhairahawaDocReceivedDate: '',
  freeTime: '', customClearedDate: '', customClearedRef: '',
  truckReachedWarehouseDate: '', emptyTruckDischargeDate: '', emptyContainerDepositDate: '',
  invoiceDate: '', transactionDate: '', mop: '', invoiceRemarks: '',
};

// The optional text and date fields, sent to the server as they are (empty becomes nothing).
// isLcl is a boolean, so it is handled on its own, not here.
const EXTRA_FIELDS = [
  'jobNo', 'igmNo', 'ciSubmissionDate', 'shipperName', 'mblNo', 'hblNo', 'lcTtBankDocNo', 'containerNo',
  'latestStatus', 'docReceivedDate', 'kolkataDocReceivedDate', 'bhairahawaDocReceivedDate',
  'freeTime', 'customClearedDate', 'customClearedRef',
  'truckReachedWarehouseDate', 'emptyTruckDischargeDate', 'emptyContainerDepositDate', 'commodity',
  'containerFill', 'bookingBy', 'remarks', 'lcDate',
  'invoiceDate', 'transactionDate', 'mop', 'invoiceRemarks',
];

const Section = ({ title, children }) => (
  <section className="mb-6 rounded-xl border border-slate-200 p-5">
    <h2 className="mb-4 font-semibold text-primary">{title}</h2>
    {children}
  </section>
);

export default function JobForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form, setForm] = useState(BLANK);
  const [shipmentTypes, setShipmentTypes] = useState([]);
  const [status, setStatus] = useState('CONFIRMED');
  const [busy, setBusy] = useState(false);

  // Prices are entered only by people with the money permission, and are locked once billed.
  const locked = statusIndex(status) >= statusIndex('BILLED');
  const showMoney = user.canSeeCost;
  const editableMoney = showMoney && !locked;

  useEffect(() => {
    api('/shipment-types').then((l) => setShipmentTypes(l.filter((t) => t.active))).catch(() => {});
    if (!id) return;
    api(`/jobs/${id}`).then((j) => {
      setStatus(j.status);
      setForm({
        billNumber: j.billNumber, party: j.party, liner: j.liner, shipmentTypeId: String(j.shipmentTypeId),
        containerSize: j.containerSize, quantity: String(j.quantity), isLcl: !!j.isLcl,
        departurePort: j.departurePort, indiaPort: j.indiaPort, borderEntry: j.borderEntry, transportMode: j.transportMode,
        etd: j.etd || '', etaIndia: j.etaIndia || '', etaBirgunj: j.etaBirgunj || '',
        priceFinal: j.priceFinal,
        money: j.money
          ? Object.fromEntries(Object.entries(j.money).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v]))
          : BLANK.money,
        ...Object.fromEntries(EXTRA_FIELDS.map((k) => [k, j[k] || ''])),
        invoiceNo: j.invoiceNo ?? null,
      });
    }).catch(() => navigate('/jobs'));
  }, [id]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const setMoney = (key) => (value) => setForm((f) => ({ ...f, money: { ...f.money, [key]: value } }));
  const typeOptions = [{ value: '', label: 'Choose a type' }, ...shipmentTypes.map((t) => ({ value: t.id, label: t.name }))];

  async function save() {
    const need = [[form.party, 'Choose the party'], [form.liner, 'Choose the liner'], [form.departurePort, 'Choose the departure port'], [form.indiaPort, 'Choose the India port']];
    const missing = need.find(([v]) => !v);
    if (missing) return toast('error', missing[1]);
    if (form.priceFinal === null) return toast('error', 'Choose whether the price is final or can change.');

    const m = form.money;
    const body = {
      billNumber: form.billNumber,
      partyId: form.party.id,
      linerId: form.liner.id,
      shipmentTypeId: Number(form.shipmentTypeId),
      containerSize: form.containerSize,
      quantity: Number(form.quantity),
      isLcl: !!form.isLcl,
      departurePortId: form.departurePort.id,
      indiaPortId: form.indiaPort.id,
      borderEntry: form.borderEntry,
      transportMode: form.transportMode,
      etd: form.etd || null,
      etaIndia: form.etaIndia || null,
      etaBirgunj: form.etaBirgunj || null,
      priceFinal: form.priceFinal,
      ...Object.fromEntries(EXTRA_FIELDS.map((k) => [k, form[k] || null])),
      ...(editableMoney ? {
        money: {
          costPrice: m.costPrice || 0, sellingPrice: m.sellingPrice || 0,
          roadCost: m.roadCost || 0, roadSelling: m.roadSelling || 0,
          customsByUs: !!m.customsByUs, customsCost: m.customsCost || 0, customsMgmtFee: m.customsMgmtFee || 0,
        },
      } : {}),
    };

    setBusy(true);
    try {
      const saved = await api(id ? `/jobs/${id}` : '/jobs', { method: id ? 'PUT' : 'POST', body });
      toast('success', id ? 'Shipment saved.' : 'Shipment created.');
      navigate(`/jobs/${saved.id}`);
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  const preview = previewBill(form);

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-semibold">{id ? `Edit shipment ${form.billNumber}` : 'New shipment'}</h1>

      <Section title="Shipment">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="MBL number" value={form.mblNo} onChange={set('mblNo')} />
          <Field label="Liner bill number" value={form.billNumber} onChange={set('billNumber')} />
          <TypeAhead label="Party" value={form.party} onChange={set('party')} {...masterLookup('parties')} />
          <TypeAhead label="Liner" value={form.liner} onChange={set('liner')} {...masterLookup('liners')} />
        </div>
        {form.party && (
          <div className="mt-4 grid gap-4 rounded-lg bg-surface p-4 sm:grid-cols-2">
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Party PAN number</span>
              <div className="text-sm font-medium">{form.party.panNumber || 'Not set'}</div>
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Party EXIM code</span>
              <div className="text-sm font-medium">{form.party.eximCode || 'Not set'}</div>
            </div>
          </div>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Shipment type" options={typeOptions} value={form.shipmentTypeId} onChange={set('shipmentTypeId')} />
          <Field label="Booking by" options={BOOKING_OPTIONS} value={form.bookingBy} onChange={set('bookingBy')} hint="Who booked this shipment" />
          <Field label="Container size" options={CONTAINER_SIZES} value={form.containerSize} onChange={set('containerSize')} />
          <Field label="Quantity" type="number" min="1" value={form.quantity} onChange={set('quantity')} />
          <Field label="Container fill" value={form.containerFill} onChange={set('containerFill')} placeholder="For example 50% or 18 CBM" hint="How much of the container is filled" />
          <label className="flex items-end gap-2 pb-2 text-sm font-medium">
            <input type="checkbox" checked={!!form.isLcl} onChange={(e) => set('isLcl')(e.target.checked)} />
            LCL (container is only part filled, shared load)
          </label>
          <Field label="Commodity (type of product)" value={form.commodity} onChange={set('commodity')} placeholder="For example methyl cellulose" />
          <Field label="LC date" type="date" value={form.lcDate} onChange={set('lcDate')} />
        </div>
        <div className="mt-4">
          <Field label="Remarks (extra description)" value={form.remarks} onChange={set('remarks')} />
        </div>
      </Section>

      <Section title="Route">
        <div className="grid gap-4 sm:grid-cols-2">
          <TypeAhead label="Departure port (China)" value={form.departurePort} onChange={set('departurePort')} {...masterLookup('ports', { type: 'CHINA_DEPARTURE' })} />
          <TypeAhead label="Arrival port (India)" value={form.indiaPort} onChange={set('indiaPort')} {...masterLookup('ports', { type: 'INDIA_ARRIVAL' })} />
          <Field label="Border entry" options={BORDER_ENTRIES} value={form.borderEntry} onChange={set('borderEntry')} />
          <Field label="Transport from India port" options={TRANSPORT_MODES} value={form.transportMode} onChange={set('transportMode')} />
        </div>
      </Section>

      <Section title="Estimated dates">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="ETD (leaves China)" type="date" value={form.etd} onChange={set('etd')} />
          <Field label="ETA at India port" type="date" value={form.etaIndia} onChange={set('etaIndia')} />
          <Field label="ETA at Birgunj" type="date" value={form.etaBirgunj} onChange={set('etaBirgunj')} />
        </div>
      </Section>

      <Section title="Tracking details">
        <p className="mb-4 text-sm text-slate-600">All optional. These feed the shipment tracking register and are filled in as the shipment moves.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Our job number" value={form.jobNo} onChange={set('jobNo')} />
          <Field label="Shipper" value={form.shipperName} onChange={set('shipperName')} />
          <Field label="IGM number" value={form.igmNo} onChange={set('igmNo')} />
          <Field label="HBL number" value={form.hblNo} onChange={set('hblNo')} />
          <Field label="LC / TT / bank document number" value={form.lcTtBankDocNo} onChange={set('lcTtBankDocNo')} />
          <Field label="Container number(s)" value={form.containerNo} onChange={set('containerNo')} hint="Separate several with commas" />
          <Field label="Free time" value={form.freeTime} onChange={set('freeTime')} placeholder="For example 7 days" />
          <Field label="CI submission date" type="date" value={form.ciSubmissionDate} onChange={set('ciSubmissionDate')} />
          <Field label="Kolkata documents received" type="date" value={form.kolkataDocReceivedDate} onChange={set('kolkataDocReceivedDate')} />
          <Field label="Bhairahawa documents received" type="date" value={form.bhairahawaDocReceivedDate} onChange={set('bhairahawaDocReceivedDate')} />
          <Field label="Customs cleared date" type="date" value={form.customClearedDate} onChange={set('customClearedDate')} />
          <Field label="Customs cleared reference" value={form.customClearedRef} onChange={set('customClearedRef')} placeholder="For example PP M 17106" />
          <Field label="Truck reached warehouse" type="date" value={form.truckReachedWarehouseDate} onChange={set('truckReachedWarehouseDate')} />
          <Field label="Empty truck discharged" type="date" value={form.emptyTruckDischargeDate} onChange={set('emptyTruckDischargeDate')} />
          <Field label="Empty container deposit date" type="date" value={form.emptyContainerDepositDate} onChange={set('emptyContainerDepositDate')} />
        </div>
        <div className="mt-4">
          <Field label="Latest status" value={form.latestStatus} onChange={set('latestStatus')} placeholder="For example Arrived at Birgunj, train no PRIS03" />
        </div>
      </Section>

      <Section title="Price type">
        <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
          {[
            { value: true, title: 'Final price', hint: 'The cost price and selling price are final. They cover everything from the China port to the customer\'s factory, and nothing is added later.' },
            { value: false, title: 'Price can change', hint: 'The price may change on the way. Extra charges are added at the India port and again at Birgunj.' },
          ].map((o) => (
            <label key={o.title} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${form.priceFinal === o.value ? 'border-primary bg-red-50/40' : 'border-slate-300'} ${locked ? 'cursor-not-allowed opacity-60' : ''}`}>
              <input type="radio" name="priceFinal" className="mt-1" checked={form.priceFinal === o.value} onChange={() => set('priceFinal')(o.value)} />
              <span>
                <span className="block font-medium">{o.title}</span>
                <span className="block text-sm text-slate-600">{o.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {locked && <p className="mt-3 text-sm text-slate-600">The price type is locked because this shipment is billed.</p>}
      </Section>

      {showMoney && (
        <Section title="Prices (NPR)">
          {locked && <p className="mb-4 rounded-lg bg-surface p-3 text-sm">Prices are locked because this shipment is billed.</p>}
          <fieldset disabled={!editableMoney} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <MoneyField label="Cost price" kind="cost" value={form.money.costPrice} onChange={setMoney('costPrice')} />
              <MoneyField label="Selling price" kind="selling" value={form.money.sellingPrice} onChange={setMoney('sellingPrice')} />
            </div>
            {form.transportMode === 'ROAD' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <MoneyField label="Truck cost (flat)" kind="cost" value={form.money.roadCost} onChange={setMoney('roadCost')} />
                <MoneyField label="Truck selling amount (flat)" kind="selling" value={form.money.roadSelling} onChange={setMoney('roadSelling')} />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={!!form.money.customsByUs} onChange={(e) => setMoney('customsByUs')(e.target.checked)} />
              We handle customs for this customer
            </label>
            {form.money.customsByUs && (
              <div className="grid gap-4 sm:grid-cols-2">
                <MoneyField label="Customs amount" kind="cost" value={form.money.customsCost} onChange={setMoney('customsCost')} />
                <MoneyField label="Our management fee" kind="selling" value={form.money.customsMgmtFee} onChange={setMoney('customsMgmtFee')} />
              </div>
            )}
          </fieldset>
          <div className="mt-5 grid gap-4 rounded-lg bg-surface p-4 sm:grid-cols-2">
            <MoneyField label="Final bill so far" kind="selling" value={preview.finalBill} />
            <MoneyField label="Profit so far" kind="cost" value={preview.profit} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {form.priceFinal === true
              ? 'This is a final price, so nothing is added later.'
              : 'These cover the shipment from the China port to the customer\'s factory. If the price can change, extra charges are added on the shipment page once it reaches the India port or Birgunj.'}
          </p>
        </Section>
      )}

      <Section title="Invoice details">
        <p className="mb-4 text-sm text-slate-600">For the freight invoice. The invoice number is given automatically when the shipment is billed.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="mb-1 block text-sm font-medium">Invoice number</span>
            <div className="rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm text-slate-700">{form.invoiceNo ?? 'Given when billed'}</div>
          </div>
          <Field label="Invoice date" type="date" value={form.invoiceDate} onChange={set('invoiceDate')} hint="Left empty, it is set to the billing date" />
          <Field label="Transaction date" type="date" value={form.transactionDate} onChange={set('transactionDate')} />
          <Field label="Mode of payment" value={form.mop} onChange={set('mop')} />
        </div>
        <div className="mt-4">
          <Field label="Invoice remarks" value={form.invoiceRemarks} onChange={set('invoiceRemarks')} />
        </div>
      </Section>

      <div className="flex gap-2">
        <Button onClick={save} disabled={busy}>{busy ? 'Saving...' : 'Save shipment'}</Button>
        <Button variant="secondary" onClick={() => navigate(id ? `/jobs/${id}` : '/jobs')}>Cancel</Button>
      </div>
    </div>
  );
}
