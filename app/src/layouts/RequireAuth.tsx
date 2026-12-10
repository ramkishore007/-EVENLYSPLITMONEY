import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PageLoader } from '../components/StateViews';
import Onboarding from '../components/Onboarding';

/** Protected routes: requires a session; new users complete their profile, then see onboarding. */
export default function RequireAuth() {
  const { user, ready, showOnboarding } = useAuth();
  const location = useLocation();
  if (!ready) return <PageLoader />;
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  if (!user.name && location.pathname !== '/complete-profile') {
    return <Navigate to="/complete-profile" replace state={{ from: location.pathname + location.search }} />;
  }
  return (
    <>
      <Outlet />
      {showOnboarding && <Onboarding />}
    </>
  );
}

export function PublicOnly({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <PageLoader />;
  if (user) return <Navigate to={(location.state as { from?: string } | null)?.from || '/'} replace />;
  return children;
}
