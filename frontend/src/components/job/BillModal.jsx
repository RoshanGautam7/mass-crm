import Modal from '../Modal.jsx';
import Logo from '../Logo.jsx';
import Button from '../Button.jsx';
import { formatMoney } from '../MoneyField.jsx';

// The bill the customer gets. Selling amounts only, never our cost or profit.
export default function BillModal({ bill, onClose }) {
  return (
    <Modal title="Final bill" wide onClose={onClose}>
      <div className="print-area bg-white p-2">
        <div className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <Logo className="h-24" />
          <div className="text-right text-sm">
            <div className="text-lg font-semibold">Final bill</div>
            <div>Bill number: {bill.billNumber}</div>
            <div>Date: {bill.date}</div>
          </div>
        </div>
        <div className="mb-4 text-sm">
          <div>
            <span className="text-slate-500">Billed to: </span>
            <span className="font-semibold">{bill.party.name}</span>
          </div>
          {bill.commodity && (
            <div className="mt-1">
              <span className="text-slate-500">Commodity: </span>
              <span className="font-medium">{bill.commodity}</span>
            </div>
          )}
          {bill.quantity && (
            <div className="mt-1">
              <span className="text-slate-500">Quantity: </span>
              <span className="font-medium">{bill.quantity}</span>
            </div>
          )}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
              <th className="py-2">Item</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((l) => (
              <tr key={l.key} className="border-b border-slate-100">
                <td className="py-2">{l.label}</td>
                <td className="py-2 text-right tabular-nums">{formatMoney(l.sellingPrice)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-3 text-right font-semibold">Total (NPR)</td>
              <td className="pt-3 text-right text-lg font-bold tabular-nums">{formatMoney(bill.finalBill)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="no-print mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <Button onClick={() => window.print()}>Print</Button>
      </div>
    </Modal>
  );
}
