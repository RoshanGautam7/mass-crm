const split = (text) => String(text || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);

// Tick boxes for choosing any of a few options. value and onChange use one comma separated text, as settings are stored.
// options: [{ value, label, hint }]. At least one stays ticked, so the last tick box cannot be switched off.
export default function CheckboxGroup({ value, onChange, options }) {
  const chosen = split(value);

  function toggle(option) {
    const next = chosen.includes(option) ? chosen.filter((c) => c !== option) : [...chosen, option];
    // Keep the order of the options, not the order of clicking.
    onChange(options.map((o) => o.value).filter((v) => next.includes(v)).join(','));
  }

  return (
    <div className="flex flex-wrap gap-3">
      {options.map((o) => {
        const on = chosen.includes(o.value);
        const onlyOne = on && chosen.length === 1;
        return (
          <label key={o.value} className={`flex min-w-[9rem] flex-1 cursor-pointer items-start gap-3 rounded-lg border p-3 ${on ? 'border-primary bg-red-50/40' : 'border-slate-300'} ${onlyOne ? 'cursor-not-allowed' : ''}`}>
            <input type="checkbox" className="mt-1" checked={on} disabled={onlyOne} onChange={() => toggle(o.value)} />
            <span>
              <span className="block text-sm font-medium">{o.label}</span>
              {o.hint && <span className="block text-xs text-slate-500">{o.hint}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}
