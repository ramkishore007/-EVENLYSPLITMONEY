import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, MessageCircle, Moon, Sun, Wallet } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { cx, iconBtn, textMain, textMuted } from '../styles/ui';
import Avatar from '../components/Avatar';

const headerCls = 'sticky top-0 z-20 bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant px-page-margin pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center justify-between gap-3';

export function ThemeToggle({ small }: { small?: boolean }) {
  const { isDark, toggleTheme } = useSettings();
  const Icon = isDark ? Sun : Moon;
  return (
    <button type="button" onClick={() => toggleTheme()} aria-label="Toggle dark mode" title="Toggle dark mode" className={iconBtn}>
      <Icon size={small ? 18 : 20} aria-hidden="true" />
    </button>
  );
}

/** Demo badge so demo data is never mistaken for real balances */
export function DemoBadge() {
  const { demo } = useAuth();
  if (!demo) return null;
  return <span className="px-2 py-0.5 rounded-full bg-pending-container text-on-pending-container font-mono text-[11px] uppercase tracking-wide shrink-0">Demo</span>;
}

/** Shared top app header on the main tabs (prototype #mainHeader) */
export function MainHeader({ title, sub }: { title: string; sub: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { unread } = useRealtime();
  return (
    <header className={headerCls}>
      <div className="flex items-center gap-3 min-w-0">
        <div className="md:hidden w-11 h-11 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
          <Wallet size={20} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className={cx('font-headline text-title-lg md:text-headline-md truncate', textMain)}>{title}</h1>
          <p className={cx('font-body text-body-sm truncate flex items-center gap-2', textMuted)}><span className="truncate">{sub}</span><DemoBadge /></p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <button type="button" onClick={() => navigate('/chats')} aria-label="Chats" title="Chats" className={cx(iconBtn, 'hidden min-[460px]:inline-flex md:hidden')}>
          <MessageCircle size={20} aria-hidden="true" />
        </button>
        <button type="button" data-tour="notifications" onClick={() => navigate('/notifications')} aria-label={`Notifications and reminders${unread ? `, ${unread} unread` : ''}`} title="Notifications and reminders" className={cx(iconBtn, 'relative')}>
          <Bell size={20} aria-hidden="true" />
          {unread > 0 && <span className="absolute top-2.5 right-2.5 inline-block w-2.5 h-2.5 rounded-full bg-light-error dark:bg-dark-error border-2 border-light-surface-container-lowest dark:border-dark-surface-container-lowest" />}
        </button>
        <button type="button" onClick={() => navigate('/profile')} aria-label={`${user?.name ?? ''} profile`} title="Profile" className="w-11 h-11 rounded-full overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container shrink-0">
          <Avatar user={user} size="w-full h-full" className="border-0" />
        </button>
      </div>
    </header>
  );
}

/** Task-flow contextual header with back button (prototype #taskHeader) */
export function TaskHeader({ title, sub, badge = 'INR ₹' }: { title?: string; sub?: string; badge?: string }) {
  const navigate = useNavigate();
  const goBack = () => {
    if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1);
    else navigate('/');
  };
  return (
    <header className={headerCls}>
      <div className="flex items-center gap-3 min-w-0">
        <button type="button" onClick={goBack} aria-label="Back" title="Go back" className={iconBtn}>
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <h1 className={cx('font-headline text-title-lg truncate flex items-center gap-2', textMain)}><span className="truncate">{title || 'EVENLY'}</span><DemoBadge /></h1>
          {sub && <p className={cx('font-body text-body-sm truncate', textMuted)}>{sub}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <ThemeToggle small />
        {badge && <span className={cx('font-mono text-mono-md hidden min-[400px]:inline', textMuted)}>{badge}</span>}
      </div>
    </header>
  );
}
