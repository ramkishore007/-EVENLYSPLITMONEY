import { Outlet, useLocation } from 'react-router-dom';
import { MainHeader } from '../components/Header';
import BottomNav from '../components/BottomNav';
import AppTour from '../components/AppTour';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useAsync } from '../hooks/useAsync';
import { Users } from '../services/api';

const TITLES = { '/': null, '/groups': 'Groups', '/activity': 'Activity', '/balances': 'Balances', '/profile': 'Profile' };

/** Main tabs: shared header + bottom navigation. Dashboard data is loaded once and shared with Home. */
export default function MainLayout() {
  const { pathname } = useLocation();
  const { user, showTour } = useAuth();
  const { t } = useSettings();
  const dashboard = useAsync(() => Users.dashboard(), []);
  const first = user && user.name ? user.name.split(' ')[0] : '';
  const title = TITLES[pathname] ? t(TITLES[pathname]) : `Hey, ${first}!`;
  const count = dashboard.data ? dashboard.data.activeGroupCount : null;
  const sub = `EVENLY · ${count === null ? '…' : `${count} active group${count === 1 ? '' : 's'}`}`;
  return (
    <>
      <MainHeader title={title} sub={sub} />
      <Outlet context={{ dashboard }} />
      <BottomNav />
      {showTour && pathname === '/' && dashboard.data && <AppTour />}
    </>
  );
}
