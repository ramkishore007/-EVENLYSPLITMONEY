import { useNavigate, useOutletContext } from 'react-router-dom';
import type { MainOutletContext } from '../layouts/MainLayout';
import type { GroupCard as GroupCardData } from '../types/api';
import { Clock, History, Banknote, ReceiptText, Sparkles, UserPlus } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { Groups, errMsg } from '../services/api';
import { inr } from '../utils/money';
import { btnOutline, btnPrimary, btnSecondary, cardVariant, cx, textMain, textMuted, textPrimary } from '../styles/ui';
import BalanceCard from '../components/BalanceCard';
import GroupCard from '../components/GroupCard';
import RewardDisplay from '../components/RewardDisplay';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';

/** VIEW 1: Home dashboard – every number comes from /users/me/dashboard (computed from MongoDB) */
export default function Home() {
  const { dashboard } = useOutletContext<MainOutletContext>();
  const { t } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, loading, error, reload, refresh } = dashboard;

  const togglePin = async (g: GroupCardData) => {
    try {
      await Groups.pin(g.id, !g.pinned);
      toast(g.pinned ? `Unpinned ${g.name}` : `Pinned ${g.name}`);
      refresh();
    } catch (e) {
      toast(errMsg(e));
    }
  };

  if (error) return <main className="flex-1 px-page-margin pt-4 pb-6"><ErrorState title="Couldn't load your dashboard" message={error} onRetry={reload} /></main>;

  const net = data ? data.netPaise : 0;
  return (
    <main className="flex-1 w-full px-page-margin pt-4 pb-6 flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:pt-6">
      {/* Left column (desktop): balance, actions, Evenly Smart, rewards */}
      <div className="flex flex-col gap-5">
      {/* Net Balance */}
      <section data-tour="balance" className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-4 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className={cx('font-label text-label-md', textMuted)}>{t('Your net balance')}</p>
            {loading && !data ? (
              <div className="h-9 w-32 rounded bg-light-surface-container dark:bg-dark-surface-container animate-pulse mt-1" />
            ) : (
              <p className={cx('font-display text-display-lg-mobile tabular-nums', net > 0 ? 'text-success' : net < 0 ? 'text-light-error dark:text-dark-error' : textMain)}>{inr(net, { sign: true })}</p>
            )}
          </div>
          {data && (
            <button type="button" data-tour="pending" onClick={() => navigate('/balances')} className="min-h-[44px] inline-flex items-center gap-1 px-3 py-2 rounded-full bg-pending-container text-on-pending-container font-label text-label-md shrink-0">
              <Clock size={14} aria-hidden="true" />
              <span className="tabular-nums">{data.pendingCount} {t('pending')} · {inr(data.pendingAmountPaise)}</span>
            </button>
          )}
        </div>
        <BalanceCard owePaise={data ? data.owePaise : 0} owedPaise={data ? data.owedPaise : 0} onClick={() => navigate('/balances')} />
      </section>

      {/* Quick Actions */}
      <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-2 gap-3">
        <button type="button" data-tour="add-expense" onClick={() => navigate('/expenses/new')} className={cx(btnPrimary, 'inline-flex items-center justify-center gap-2 px-4 py-3 text-label-lg')}>
          <ReceiptText size={18} aria-hidden="true" /><span>{t('Add Expense')}</span>
        </button>
        <button type="button" data-tour="settle" onClick={() => navigate('/balances')} className={cx(btnSecondary, 'inline-flex items-center justify-center gap-2 px-4 py-3 text-label-lg')}>
          <Banknote size={18} aria-hidden="true" /><span>{t('Settle Up')}</span>
        </button>
        <button type="button" data-tour="create-group" onClick={() => navigate('/groups/new')} className={cx(btnOutline, 'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-label-lg')}>
          <UserPlus size={18} aria-hidden="true" /><span>{t('Create Group')}</span>
        </button>
        <button type="button" onClick={() => navigate('/activity')} className={cx(btnOutline, 'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-label-lg')}>
          <History size={18} aria-hidden="true" /><span>{t('View Activity')}</span>
        </button>
      </section>

      {/* Evenly Smart */}
      <section data-tour="smart" className={cx(cardVariant, 'p-4 flex items-center justify-between gap-3')}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
            <Sparkles size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className={cx('font-title text-title-md', textMain)}>{t('Evenly Smart')}</h2>
            <p className={cx('font-body text-body-sm', textMuted)}>{t('Scan a bill to auto-fill & split.')}</p>
          </div>
        </div>
        <button type="button" onClick={() => navigate('/expenses/new?scan=1')} className={cx(btnPrimary, 'px-4 py-2 text-label-md shrink-0')}>{t('Scan')}</button>
      </section>

      {data && <RewardDisplay coins={data.coins} />}
      </div>

      {/* Active Groups */}
      <section data-tour="groups" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className={cx('font-headline text-title-lg', textMain)}>{t('Your Groups')}</h2>
          <button type="button" onClick={() => navigate('/groups')} className={cx('min-h-[44px] px-2 font-label text-label-md hover:underline', textPrimary)}>{t('See all')}</button>
        </div>
        {loading && !data && <Skeleton rows={2} />}
        {data && data.groups.length === 0 && (
          <EmptyState icon={UserPlus} title="No groups yet" body="Create a group for your trip, flatmates, or dinner club.">
            <button type="button" onClick={() => navigate('/groups/new')} className={cx(btnPrimary, 'px-5 py-2.5 text-label-md')}>{t('Create Group')}</button>
          </EmptyState>
        )}
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-1">
          {data && data.groups.slice(0, 4).map((g, i) => <GroupCard key={g.id} group={g} variant={i === 0 ? 'cover' : 'row'} onTogglePin={togglePin} />)}
        </div>
      </section>
    </main>
  );
}
