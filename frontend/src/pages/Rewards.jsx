import { Coins } from 'lucide-react';
import { Rewards as RewardsApi } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import { usePageMeta } from '../context/PageContext';
import { ErrorState, PageLoader } from '../components/StateViews';
import { inr } from '../utils/money';
import { fmtDate } from '../utils/date';
import { badge, card, cx, pageMain, textMain, textMuted } from '../utils/ui';

/** Feature 2: Rewards – total coins, per-transaction history, rules (threshold & coins come from server config) */
export default function Rewards() {
  const { t } = useSettings();
  usePageMeta(t('Rewards'), 'EVENLY coins');
  const { data, loading, error, reload } = useAsync(() => RewardsApi.get(), []);
  if (error) return <main className={pageMain}><ErrorState message={error} onRetry={reload} /></main>;
  if (loading && !data) return <PageLoader />;
  return (
    <main className={pageMain}>
      <div className="rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary-container dark:text-dark-on-primary-container p-5 flex items-center justify-between">
        <div>
          <p className="font-label text-label-md opacity-80">Total coins earned</p>
          <p className="font-display text-display-lg tabular-nums">{data.totalCoins}</p>
          <p className="font-body text-body-sm opacity-80">{data.qualifyingCount} qualifying transaction{data.qualifyingCount === 1 ? '' : 's'}</p>
        </div>
        <Coins size={48} aria-hidden="true" className="opacity-80" />
      </div>

      <div className={cx(card, 'p-4 flex flex-col gap-2')}>
        <h2 className={cx('font-title text-title-md', textMain)}>How rewards work</h2>
        <ul className={cx('list-disc pl-5 flex flex-col gap-1 font-body text-body-sm', textMuted)}>
          {data.rules.text.map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>

      <h2 className={cx('font-mono text-mono-md uppercase tracking-wide pt-1', textMuted)}>Reward history</h2>
      {data.history.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>No coins yet – pay for a shared bill or settle a balance above {inr(data.rules.thresholdPaise)} to earn {data.rules.coinsPerTransaction}.</p>}
      {data.history.map((h) => (
        <article key={h.id} className={cx(card, 'p-4 flex items-center justify-between gap-3')}>
          <div className="min-w-0">
            <h3 className={cx('font-title text-title-md truncate', textMain)}>{h.description}</h3>
            <p className={cx('font-body text-body-sm', textMuted)}>{h.sourceType === 'payment' ? 'Settlement' : 'Expense'}{h.groupName ? ` · ${h.groupName}` : ''} · {fmtDate(h.createdAt)}</p>
            {h.status === 'reversed' && <p className="font-body text-body-sm text-light-error dark:text-dark-error">Reversed: {h.reversalReason}</p>}
          </div>
          <span className={h.status === 'reversed' ? badge.neutral : badge.pending}>{h.status === 'reversed' ? <s>+{h.coins}</s> : `+${h.coins}`} coins</span>
        </article>
      ))}
    </main>
  );
}
