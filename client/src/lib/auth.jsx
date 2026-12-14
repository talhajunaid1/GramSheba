// Session state: the signed-in user, login/logout and unread notification count.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setToken, getToken, onUnauthorized } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [unread, setUnread] = useState(0);
  const [ready, setReady] = useState(!getToken());

  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); setReady(true); return null; }
    try { const r = await api('/me'); setUser(r.user); setUnread(r.unread); return r.user; }
    catch (e) { if (e.status === 401 || e.status === 403) { setToken(null); setUser(null); } return null; }
    finally { setReady(true); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => onUnauthorized(() => { setToken(null); setUser(null); }), []);
  // Keep the notification badge fresh while signed in.
  useEffect(() => {
    if (!user) return undefined;
    const id = setInterval(() => { api('/notifications?unread=1&limit=1').then(r => setUnread(r.unread)).catch(() => {}); }, 60000);
    return () => clearInterval(id);
  }, [user]);

  const value = useMemo(() => ({
    user, ready, unread, setUnread, refresh, setUser,
    login: (token, u) => { setToken(token); setUser(u); },
    logout: () => { setToken(null); setUser(null); setUnread(0); }
  }), [user, ready, unread, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
