// A time of day. value and onChange use 24 hour text like "10:30", which is how settings are stored.
// presets are quick buttons, for example ['09:00', '10:00', '11:00'].
const nice = (time) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
};

export default function TimeInput({ value, onChange, presets = [], hint = 'Nepal time' }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="time" className="rounded-lg border border-slate-300 px-3 py-2" value={value || ''} onChange={(e) => onChange(e.target.value)} />
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={`rounded-full border px-3 py-1.5 text-sm ${value === p ? 'border-primary bg-primary text-white' : 'border-slate-300 hover:bg-surface'}`}
          >
            {nice(p)}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-500">{value ? `Set to ${nice(value)}. ` : 'Pick a time. '}{hint}.</p>
    </div>
  );
}
