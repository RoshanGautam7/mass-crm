// A round picture of the person, or their initials when there is no photo.
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

export default function Avatar({ name, src, size = 'h-9 w-9', text = 'text-sm' }) {
  return src ? (
    <img src={src} alt={`Photo of ${name}`} className={`${size} shrink-0 rounded-full border border-slate-200 object-cover`} />
  ) : (
    <span aria-hidden="true" className={`${size} ${text} flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-white`}>{initials(name)}</span>
  );
}
