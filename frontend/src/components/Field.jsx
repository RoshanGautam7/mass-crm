import PasswordInput from './PasswordInput.jsx';

// One labelled input for forms. Pass options=[{ value, label }] to get a select box.
export default function Field({ label, value, onChange, options, type = 'text', hint, ...rest }) {
  const style = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:border-secondary';
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {options ? (
        <select className={style} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : type === 'password' ? (
        <PasswordInput className={style} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest} />
      ) : (
        <input type={type} className={style} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest} />
      )}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
