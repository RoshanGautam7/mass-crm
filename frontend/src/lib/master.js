import { api } from './api.js';

// Gives a TypeAhead its search and create functions for liners, ports or parties.
//   <TypeAhead label="Liner" {...masterLookup('liners')} value={...} onChange={...} />
// For ports pass the port type: masterLookup('ports', { type: 'INDIA_ARRIVAL' })
export function masterLookup(path, { type } = {}) {
  const filter = type ? `&type=${type}` : '';
  return {
    search: (text) => api(`/${path}?search=${encodeURIComponent(text)}${filter}`, { quiet: true }).catch(() => []),
    create: (name) => api(`/${path}`, { method: 'POST', body: { name, ...(type ? { type } : {}) } }),
  };
}
