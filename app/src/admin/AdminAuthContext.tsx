import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { AdminApi, adminSession, setAdminUnauthorized, type AdminAccount } from './api';
import { PageLoader } from '../components/StateViews';

interface AdminAuth {
  admin: AdminAccount | null;
  permissions: string[];
  can: (p: string) => boolean;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  setToken: (t: string, a: AdminAccount) => void;
}
const Ctx = createContext<AdminAuth | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminAccount | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  const clear = useCallback(() => { adminSession.clear(); setAdmin(null); setPermissions([]); }, []);

  useEffect(() => {
    setAdminUnauthorized(clear);
    if (!adminSession.get()) { setReady(true); return; }
    AdminApi.me().then((r) => { setAdmin(r.admin); setPermissions(r.permissions); }).catch(clear).finally(() => setReady(true));
  }, [clear]);

  const signIn = useCallback(async (email: string, password: string) => {
    const r = await AdminApi.login(email, password);
    adminSession.set(r.token);
    setAdmin(r.admin);
    setPermissions(r.permissions);
  }, []);

  const signOut = useCallback(async () => {
    try { await AdminApi.logout(); } catch { /* token may already be invalid */ }
    clear();
  }, [clear]);

  const value = useMemo<AdminAuth>(() => ({
    admin, permissions, ready, signIn, signOut,
    can: (p) => permissions.includes(p),
    setToken: (t, a) => { adminSession.set(t); setAdmin(a); },
  }), [admin, permissions, ready, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdmin(): AdminAuth {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdmin outside AdminAuthProvider');
  return v;
}

/** Route guard for /admin/* */
export function RequireAdmin({ permission }: { permission?: string }) {
  const { admin, ready, can } = useAdmin();
  const location = useLocation();
  if (!ready) return <PageLoader />;
  if (!admin) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (permission && !can(permission)) return <Navigate to="/admin" replace />;
  return <Outlet />;
}
