import { NavLink } from 'react-router-dom';
import { Home, ReceiptText, User, Users, Wallet } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';

const TABS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/groups', label: 'Groups', icon: Users },
  { to: '/activity', label: 'Activity', icon: ReceiptText },
  { to: '/balances', label: 'Balances', icon: Wallet },
  { to: '/profile', label: 'Profile', icon: User },
];

/** Shared bottom navigation bar (visible on all authenticated screens) */
export default function BottomNav() {
  const { t } = useSettings();
  return (
    <nav aria-label="Primary navigation" className="sticky bottom-0 w-full z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-t border-light-outline-variant dark:border-dark-outline-variant px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <ul className="grid grid-cols-5 items-center">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              data-tour={`nav-${label.toLowerCase()}`}
              to={to}
              end={end}
              className={({ isActive }) =>
                `min-h-[44px] w-full flex flex-col items-center justify-center gap-0.5 py-1 ${isActive ? 'text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}`
              }
            >
              <Icon size={22} aria-hidden="true" />
              <span className="font-label text-label-sm">{t(label)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
