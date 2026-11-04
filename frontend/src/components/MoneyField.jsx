import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';

// All money is in NPR, grouped the Nepali way (12,34,567.00).
export const formatMoney = (value) =>
  'Rs ' + Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// kind: 'cost' (cost price, profit) or 'selling' (selling price).
// The field hides itself when the user has no permission for that kind.
// Without onChange it just shows the amount. With onChange it is an input that formats itself when you leave it.
export default function MoneyField({ label, value, onChange, kind = 'cost', className = '' }) {
  const { user } = useAuth();
  const [focused, setFocused] = useState(false);

  const allowed = kind === 'selling' ? user?.canSeeSelling : user?.canSeeCost;
  if (!allowed) return null;

  if (!onChange) {
    return (
      <div className={className}>
        {label && <div className="text-xs font-medium text-slate-500">{label}</div>}
        <div className="font-semibold tabular-nums">{formatMoney(value)}</div>
      </div>
    );
  }

  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1 block text-sm font-medium">{label}</span>}
      <input
        inputMode="decimal"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums focus:border-secondary"
        value={focused ? value ?? '' : value === '' || value == null ? '' : formatMoney(value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
        placeholder="Rs 0.00"
      />
    </label>
  );
}
