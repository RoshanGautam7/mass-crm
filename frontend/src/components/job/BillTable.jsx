import { useAuth } from '../../lib/auth.jsx';
import { formatMoney } from '../MoneyField.jsx';

// The bill line by line. Our cost, margin and profit columns only exist for people allowed to see cost,
// and the server leaves those numbers out for everyone else.
export default function BillTable({ bill }) {
  const { user } = useAuth();
  const cost = user.canSeeCost;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
            <th className="py-2">Item</th>
            {cost && <th className="py-2 text-right">Our cost</th>}
            <th className="py-2 text-right">Selling</th>
            {cost && <th className="py-2 text-right">Margin</th>}
            {cost && <th className="py-2 text-right">Margin %</th>}
          </tr>
        </thead>
        <tbody>
          {bill.lines.map((l) => (
            <tr key={l.key} className="border-b border-slate-100 tabular-nums">
              <td className="py-2">{l.label}</td>
              {cost && <td className="py-2 text-right">{formatMoney(l.cost)}</td>}
              <td className="py-2 text-right">{formatMoney(l.sellingPrice)}</td>
              {cost && <td className="py-2 text-right">{formatMoney(l.margin)}</td>}
              {cost && <td className="py-2 text-right">{l.marginPercent == null ? '' : `${l.marginPercent}%`}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold tabular-nums">
            <td className="pt-3">Total</td>
            {cost && <td className="pt-3 text-right">{formatMoney(bill.totalCost)}</td>}
            <td className="pt-3 text-right">{formatMoney(bill.finalBill)}</td>
            {cost && <td className="pt-3 text-right">{formatMoney(bill.profit)}</td>}
            {cost && <td className="pt-3 text-right">{bill.marginPercent == null ? '' : `${bill.marginPercent}%`}</td>}
          </tr>
        </tfoot>
      </table>
      {cost && <p className="mt-2 text-xs text-slate-500">Margin and profit are worked out from cost and selling price each time. They are never typed in.</p>}
    </div>
  );
}
