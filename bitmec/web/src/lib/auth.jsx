import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      if (!tokenStore.get()) { setLoading(false); return; }
      try {
        const { user: me } = await api('/api/auth/me');
        if (!cancelled) setUser(me);
      } catch {
        tokenStore.clear();
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    restore();
    const onExpired = () => setUser(null);
    window.addEventListener('bitmec:session-expired', onExpired);
    return () => { cancelled = true; window.removeEventListener('bitmec:session-expired', onExpired); };
  }, []);

  const login = useCallback(async (employeeNo, pin) => {
    const { token, user: me } = await api('/api/auth/login', { method: 'POST', body: { employee_no: employeeNo, pin } });
    tokenStore.set(token);
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* session déjà expirée */ }
    tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    login,
    logout,
    can: (permission) => Boolean(user?.permissions?.includes(permission)),
  }), [user, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
