const VARIANTS = {
  primary: 'bg-primary text-white hover:bg-primary-dark',
  secondary: 'border border-slate-300 hover:bg-surface',
  danger: 'border border-danger text-danger hover:bg-red-50',
};

export default function Button({ variant = 'primary', className = '', ...rest }) {
  return <button type="button" className={`rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-60 ${VARIANTS[variant]} ${className}`} {...rest} />;
}
