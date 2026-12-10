import { NavLink, useNavigate } from 'react-router-dom';
import { ReceiptText } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useRealtime } from '../context/RealtimeContext';
import { btnPrimary, cx } from '../styles/ui';
import logo from '../assets/evenly-logo.png';
import { PRIMARY_NAV, SECONDARY_NAV, type NavItem } from './navItems';

const linkCls = (active: boolean) =>
  cx(
    'min-h-[44px] flex items-center gap-3 rounded-full px-3 font-label text-label-lg transition-colors duration-state-change',
    'md:justify-center lg:justify-start',
    active
      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
  );

function Item({ item, badge }: { item: NavItem; badge?: number }) {
  const { t } = useSettings();
  const Icon = item.icon;
  return (
    <NavLink to={item.to} end={item.end} data-tour={item.tour ? `side-${item.tour}` : undefined} title={t(item.label)} className={({ isActive }) => linkCls(isActive)}>
      <span className="relative">
        <Icon size={20} aria-hidden="true" />
        {!!badge && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-light-error dark:bg-dark-error" />}
      </span>
      <span className="md:sr-only lg:not-sr-only">{t(item.label)}</span>
    </NavLink>
  );
}

/**
 * Tablet (768–1023px): compact icon rail. Desktop (≥ 1024px): labelled sidebar with the logo
 * and a primary "Add Expense" action. Hidden on phones, which use the bottom bar instead.
 */
export default function SideNav() {
  const { t } = useSettings();
  const { unread } = useRealtime();
  const navigate = useNavigate();
  return (
    <aside className="hidden md:flex sticky top-0 h-screen shrink-0 flex-col gap-6 border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest md:w-20 lg:w-64 px-3 py-6">
      <div className="flex items-center gap-3 md:justify-center lg:justify-start px-1">
        <img src={logo} alt="EVENLY" className="w-11 h-11 rounded-md object-cover bg-[#FCFAF6] object-top" />
        <span className="hidden lg:block font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">EVENLY</span>
      </div>
      <button type="button" onClick={() => navigate('/expenses/new')} title={t('Add Expense')} className={cx(btnPrimary, 'inline-flex items-center justify-center gap-2 text-label-lg lg:px-4')}>
        <ReceiptText size={18} aria-hidden="true" />
        <span className="md:sr-only lg:not-sr-only">{t('Add Expense')}</span>
      </button>
      <nav aria-label="Primary navigation" className="flex flex-col gap-1">
        {PRIMARY_NAV.map((i) => <Item key={i.to} item={i} />)}
      </nav>
      <div className="border-t border-light-outline-variant dark:border-dark-outline-variant" />
      <nav aria-label="More" className="flex flex-col gap-1">
        {SECONDARY_NAV.map((i) => <Item key={i.to} item={i} badge={i.to === '/notifications' ? unread : 0} />)}
      </nav>
    </aside>
  );
}
