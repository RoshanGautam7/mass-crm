import { useEffect, useRef, useState } from 'react';

// For liners, ports and parties. Never a plain dropdown.
// search(text) returns a list like [{ id, name }]. create(name) saves a new entry to the master list and returns it.
// value is the selected { id, name } or null. onChange gets the new selection.
export default function TypeAhead({ label, value, onChange, search, create, placeholder = 'Start typing...' }) {
  const [text, setText] = useState(value?.name || '');
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  useEffect(() => setText(value?.name || ''), [value]);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const found = await search(text.trim());
      if (!stale) setOptions(found);
    }, 150);
    return () => { stale = true; clearTimeout(timer); };
  }, [text, open, search]);

  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const typed = text.trim();
  const exact = options.some((o) => o.name.toLowerCase() === typed.toLowerCase());
  const showAdd = create && typed && !exact && options.length === 0;

  function pick(option) {
    onChange(option);
    setText(option.name);
    setOpen(false);
  }

  async function addNew() {
    setBusy(true);
    try {
      pick(await create(typed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={box} className="relative">
      {label && <span className="mb-1 block text-sm font-medium">{label}</span>}
      <input
        className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-secondary"
        value={text}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
      />
      {open && (options.length > 0 || showAdd) && (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {options.map((o) => (
            <li key={o.id}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-surface" onClick={() => pick(o)}>
                {o.name}
              </button>
            </li>
          ))}
          {showAdd && (
            <li>
              <button type="button" disabled={busy} className="w-full px-3 py-2 text-left text-sm font-medium text-primary hover:bg-surface" onClick={addNew}>
                + Add new "{typed}"
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
