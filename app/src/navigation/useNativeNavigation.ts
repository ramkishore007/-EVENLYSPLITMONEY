import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { onDeepLink, onHardwareBack } from '../services/platform';
import { ROOT_PATHS } from './navItems';

/**
 * Native navigation glue (no-op in the browser):
 *  - Android hardware back → router back; exits the app from a root tab
 *  - Deep links (invite links opened from WhatsApp, e.g. https://evenly.in/join/abc) → route
 */
export function useNativeNavigation() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => onHardwareBack(() => {
    if (ROOT_PATHS.includes(pathname) || pathname === '/sign-in') return false; // let the OS exit
    if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1);
    else navigate('/');
    return true;
  }), [pathname, navigate]);

  useEffect(() => onDeepLink((path) => navigate(path)), [navigate]);
}
