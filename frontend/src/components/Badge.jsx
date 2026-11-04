// A small status label. Always an icon and words, never colour alone.
const TONES = {
  success: { cls: 'bg-green-50 text-success', icon: '✓' },
  warning: { cls: 'bg-amber-50 text-amber-700', icon: '!' },
  danger: { cls: 'bg-red-50 text-danger', icon: '✕' },
  info: { cls: 'bg-sky-50 text-secondary', icon: 'i' },
  neutral: { cls: 'bg-surface text-slate-600', icon: '•' },
};

export default function Badge({ tone = 'neutral', children }) {
  const t = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${t.cls}`}>
      <span aria-hidden="true">{t.icon}</span>
      {children}
    </span>
  );
}
