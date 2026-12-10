import { inr } from '../utils/money';
import { cx, textMuted } from '../styles/ui';
import { useSettings } from '../context/SettingsContext';

/** "You owe / Owed to you" pair of tiles (Home + Balances) */
export default function BalanceCard({ owePaise, owedPaise, onClick, variant = 'tiles' }: { owePaise: number; owedPaise: number; onClick?: () => void; variant?: 'tiles' | 'cards' }) {
  const { t } = useSettings();
  const Tile = onClick ? 'button' : 'div';
  const tileCls =
    variant === 'tiles'
      ? 'min-h-[44px] text-left rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
      : 'text-left rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-4';
  return (
    <div className={cx('grid grid-cols-2 gap-3', variant === 'tiles' && 'pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant')}>
      <Tile type={onClick ? 'button' : undefined} onClick={onClick} className={tileCls}>
        <p className={cx('font-body text-body-sm', textMuted)}>{t('You owe')}</p>
        <p className="font-headline text-headline-md text-light-error dark:text-dark-error tabular-nums mt-0.5">{inr(owePaise)}</p>
      </Tile>
      <Tile type={onClick ? 'button' : undefined} onClick={onClick} className={tileCls}>
        <p className={cx('font-body text-body-sm', textMuted)}>{t(variant === 'tiles' ? 'Owed to you' : 'You are owed')}</p>
        <p className="font-headline text-headline-md text-success tabular-nums mt-0.5">{inr(owedPaise)}</p>
      </Tile>
    </div>
  );
}
