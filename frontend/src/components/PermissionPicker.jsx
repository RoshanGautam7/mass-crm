// Tick boxes for permissions, grouped. value is a list of keys.
// Anything not in grantable is shown greyed out, because people can only give what they have.
export default function PermissionPicker({ permissions, value, onChange, grantable }) {
  const groups = [...new Set(permissions.map((p) => p.groupName))];
  const toggle = (key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group}>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</div>
          <div className="space-y-1">
            {permissions.filter((p) => p.groupName === group).map((p) => {
              const locked = grantable && !grantable(p.key) && !value.includes(p.key);
              return (
                <label key={p.key} className={`flex items-start gap-2 text-sm ${locked ? 'opacity-40' : ''}`}>
                  <input type="checkbox" className="mt-1" disabled={locked} checked={value.includes(p.key)} onChange={() => toggle(p.key)} />
                  <span>{p.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
