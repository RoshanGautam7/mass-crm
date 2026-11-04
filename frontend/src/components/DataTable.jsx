import { useMemo, useState } from 'react';

// columns: [{ key, header, render?(row), sortable? }]. rows: array of objects.
// One table for the whole app. Search, sorting and paging are built in.
export default function DataTable({ columns, rows, pageSize = 10, searchable = true, empty = 'Nothing to show yet.', onRowClick }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(0);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = q ? rows.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q))) : rows;
    if (sort) {
      list = [...list].sort((a, b) => {
        const x = a[sort.key] ?? '';
        const y = b[sort.key] ?? '';
        return (x > y ? 1 : x < y ? -1 : 0) * (sort.desc ? -1 : 1);
      });
    }
    return list;
  }, [rows, columns, query, sort]);

  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = shown.slice(current * pageSize, (current + 1) * pageSize);

  const toggleSort = (key) => setSort((s) => (s?.key === key ? (s.desc ? null : { key, desc: true }) : { key, desc: false }));

  return (
    <div>
      {searchable && (
        <input
          className="mb-3 w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
          placeholder="Search..."
          value={query}
          onChange={(e) => { setQuery(e.target.value); setPage(0); }}
        />
      )}
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-xs uppercase tracking-wide text-slate-600">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className="px-4 py-3 font-semibold">
                  {c.sortable === false ? c.header : (
                    <button type="button" className="uppercase" onClick={() => toggleSort(c.key)}>
                      {c.header}{sort?.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr><td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">{empty}</td></tr>
            )}
            {visible.map((row, i) => (
              <tr
                key={row.id ?? i}
                className={`border-t border-slate-100 ${i % 2 ? 'bg-surface/50' : ''} ${onRowClick ? 'cursor-pointer hover:bg-surface' : ''}`}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className="px-4 py-3">{c.render ? c.render(row) : row[c.key]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-slate-500">{shown.length} rows</span>
          <div className="flex items-center gap-2">
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={current === 0} onClick={() => setPage(current - 1)}>Back</button>
            <span>Page {current + 1} of {pages}</span>
            <button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
