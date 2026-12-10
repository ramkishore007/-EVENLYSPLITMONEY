import { NavLink } from 'react-router-dom';
import { useSettings } from '../context/SettingsContext';
import { tap } from '../services/platform';
import { PRIMARY_NAV } from './navItems';

/** Mobile (< 768px): the prototype's bottom navigation bar, safe-area aware for notched phones. */
export default function BottomNav() {
  const { t } = useSettings();
  return (
    <nav aria-label="Primary navigation" className="md:hidden sticky bottom-0 w-full z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-t border-light-outline-variant dark:border-dark-outline-variant px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <ul className="grid grid-cols-5 items-center">
        {PRIMARY_NAV.map(({ to, label, icon: Icon, end, tour }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              data-tour={tour}
              onClick={() => tap()}
              className={({ isActive }) => `min-h-[44px] w-full flex flex-col items-center justify-center gap-0.5 py-1 ${isActive ? 'text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}`}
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
