import { useState } from 'react';
import { toast } from './Toast.jsx';
import Button from './Button.jsx';

const split = (text) => String(text || '').split(',').map((t) => t.trim()).filter(Boolean);

// A list the person builds one entry at a time. Type, press Add (or Enter), and it becomes a tag with a cross to remove it.
// value and onChange use one comma separated text, which is how settings are stored.
//   check(entry) returns a plain English problem, or nothing when the entry is fine
//   suggestions are one click buttons that add a ready made entry, such as everyone with a role
export default function ListInput({ value, onChange, placeholder, check, suggestions = [], suggestionsLabel }) {
  const items = split(value);
  const [text, setText] = useState('');

  function add(raw, skipCheck = false) {
    const entry = raw.trim();
    if (!entry) return;
    const problem = !skipCheck && check ? check(entry) : null;
    if (problem) return toast('error', problem);
    if (items.some((i) => i.toLowerCase() === entry.toLowerCase())) {
      setText('');
      return toast('info', 'That is already in the list.');
    }
    onChange([...items, entry].join(','));
    setText('');
  }

  const remove = (entry) => onChange(items.filter((i) => i !== entry).join(','));
  const unused = suggestions.filter((s) => !items.some((i) => i.toLowerCase() === s.toLowerCase()));

  return (
    <div>
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2"
          placeholder={placeholder}
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text); } }}
        />
        <Button variant="secondary" onClick={() => add(text)}>Add</Button>
      </div>

      {items.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {items.map((entry) => (
            <li key={entry} className="flex items-center gap-1 rounded-full bg-surface py-1 pl-3 pr-1 text-sm">
              <span>{entry.includes('@') || /^[+\d]/.test(entry) ? entry : `${entry} (everyone with this role)`}</span>
              <button type="button" onClick={() => remove(entry)} aria-label={`Remove ${entry}`} title="Remove" className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-ink">×</button>
            </li>
          ))}
        </ul>
      )}
      {items.length === 0 && <p className="mt-2 text-xs text-slate-500">Nobody added yet.</p>}

      {unused.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>{suggestionsLabel}</span>
          {unused.map((s) => (
            <button key={s} type="button" onClick={() => add(s, true)} className="rounded-full border border-slate-300 px-3 py-1 hover:bg-surface">+ {s}</button>
          ))}
        </div>
      )}
    </div>
  );
}
