import { Outlet, useLocation } from 'react-router-dom';
import { MainHeader } from '../navigation/Headers';
import AppShell from './AppShell';
import AppTour from '../components/AppTour';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useAsync, type AsyncState } from '../hooks/useAsync';
import { Users } from '../services/api';
import type { Dashboard } from '../types/api';

const TITLES: Record<string, string> = { '/groups': 'Groups', '/activity': 'Activity', '/balances': 'Balances', '/profile': 'Profile' };

export interface MainOutletContext { dashboard: AsyncState<Dashboard> }

/** Main tabs: shared header + navigation. Dashboard data is loaded once and shared with Home/Profile. */
export default function MainLayout() {
  const { pathname } = useLocation();
  const { user, showTour } = useAuth();
  const { t } = useSettings();
  const dashboard = useAsync(() => Users.dashboard(), []);
  const first = user?.name ? user.name.split(' ')[0] : '';
  const title = TITLES[pathname] ? t(TITLES[pathname]) : `Hey, ${first}!`;
  const count = dashboard.data ? dashboard.data.activeGroupCount : null;
  const sub = `EVENLY · ${count === null ? '…' : `${count} active group${count === 1 ? '' : 's'}`}`;
  const ctx: MainOutletContext = { dashboard };
  return (
    <AppShell header={<MainHeader title={title} sub={sub} />}>
      <Outlet context={ctx} />
      {showTour && pathname === '/' && dashboard.data && <AppTour />}
    </AppShell>
  );
}
