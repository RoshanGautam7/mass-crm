import { createContext, useContext, useEffect, useState } from 'react';
import { api, setLoggedOutHandler, tokens } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokens.get());
  // The person's own photo, as an address the browser can show. It needs the login, so it is fetched, not linked.
  const [photoUrl, setPhotoUrl] = useState(null);
  const [photoTick, setPhotoTick] = useState(0);

  useEffect(() => {
    if (!user?.hasPhoto) return setPhotoUrl(null);
    let url;
    let gone = false;
    api('/auth/me/photo', { blob: true, quiet: true })
      .then((file) => { url = URL.createObjectURL(file); if (!gone) setPhotoUrl(url); })
      .catch(() => setPhotoUrl(null));
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [user?.id, user?.hasPhoto, photoTick]);

  useEffect(() => {
    setLoggedOutHandler(() => setUser(null));
    if (!tokens.get()) return;
    api('/auth/me', { quiet: true })
      .then(setUser)
      .catch(() => tokens.clear())
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    tokens.set({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    setUser(data.user);
  }

  async function logout() {
    const current = tokens.get();
    if (current) await api('/auth/logout', { method: 'POST', body: { refreshToken: current.refreshToken }, quiet: true }).catch(() => {});
    tokens.clear();
    setUser(null);
  }

  // The super admin can do everything.
  const can = (key) => !!user && (user.isSuperAdmin || user.permissions.includes(key));

  return <AuthContext.Provider value={{ user, loading, login, logout, can, setUser, photoUrl, newPhoto: () => setPhotoTick((n) => n + 1) }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
