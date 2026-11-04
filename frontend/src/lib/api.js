import { toast } from '../components/Toast.jsx';

const KEY = 'mass-crm-tokens';

export const tokens = {
  get: () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  },
  set: (value) => localStorage.setItem(KEY, JSON.stringify(value)),
  clear: () => localStorage.removeItem(KEY),
};

let onLoggedOut = () => {};
export const setLoggedOutHandler = (fn) => { onLoggedOut = fn; };

let refreshing = null;
async function refresh() {
  const current = tokens.get();
  if (!current) return false;
  refreshing = refreshing || fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: current.refreshToken }),
  }).then(async (res) => {
    if (!res.ok) return false;
    const data = await res.json();
    tokens.set({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return true;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

// api('/settings'), api('/settings', { method: 'PUT', body: {...} })
// Uploads pass form (a FormData). Downloads pass blob: true.
// Errors show a toast and are also thrown, so a screen can react if it wants to.
export async function api(path, { method = 'GET', body, quiet = false, form, blob = false } = {}) {
  const send = () => fetch(`/api${path}`, {
    method,
    headers: {
      ...(body && !form ? { 'Content-Type': 'application/json' } : {}),
      ...(tokens.get() ? { Authorization: `Bearer ${tokens.get().accessToken}` } : {}),
    },
    body: form || (body ? JSON.stringify(body) : undefined),
  });

  let res = await send();
  if (res.status === 401 && !path.startsWith('/auth/') && (await refresh())) res = await send();
  if (res.status === 401 && !path.startsWith('/auth/')) {
    tokens.clear();
    onLoggedOut();
  }

  if (res.ok && blob) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (!quiet) toast('error', data.message || 'Something went wrong.');
    throw Object.assign(new Error(data.message || 'Request failed'), { status: res.status });
  }
  return data;
}

// Opens a file in a new browser tab through the permission-checked endpoint. PDFs and pictures show in the tab.
// The tab is opened first, while the click is still fresh, so the browser does not block it.
export async function previewFile(path) {
  const tab = window.open('', '_blank');
  try {
    const file = await api(path, { blob: true });
    const url = URL.createObjectURL(file);
    if (tab) tab.location.href = url;
    else window.open(url, '_blank');
    // Kept for a minute so the tab has time to load it.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    if (tab) tab.close();
    throw err;
  }
}

// Downloads a file through the permission-checked endpoint and saves it with its own name.
export async function downloadFile(path, filename) {
  const file = await api(path, { blob: true });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
