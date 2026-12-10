import { useNavigate } from 'react-router-dom';
import { Pin, PinOff } from 'lucide-react';
import { inr } from '../utils/money';
import { cardLg, cx, textMain, textMuted } from '../styles/ui';
import { useSettings } from '../context/SettingsContext';
import type { GroupCard as GroupCardData } from '../types/api';

function BalanceText({ paise }: { paise: number }) {
  const { t } = useSettings();
  if (paise === 0) return (<div className="text-right"><p className={cx('font-label text-label-lg tabular-nums', textMuted)}>{t('Settled')}</p></div>);
  const pos = paise > 0;
  return (
    <div className="text-right shrink-0">
      <p className={cx('font-label text-label-lg tabular-nums', pos ? 'text-success' : 'text-light-error dark:text-dark-error')}>{inr(paise, { sign: true })}</p>
      <p className={cx('font-body text-body-sm', textMuted)}>{t(pos ? 'owed to you' : 'you owe')}</p>
    </div>
  );
}

/** Group card – "cover" (first card on Home, with image) or "row". Pin button is Feature 6. */
export default function GroupCard({ group, variant = 'row', onTogglePin }: { group: GroupCardData; variant?: 'row' | 'cover' | 'list'; onTogglePin?: (g: GroupCardData) => void }) {
  const navigate = useNavigate();
  const open = () => navigate(`/groups/${group.id}`);
  const meta = variant === 'list' ? `Total spent ${inr(group.totalSpentPaise)} · ${group.memberCount} members` : `${group.memberCount} members · ${group.expenseCount} expenses`;

  const pin = onTogglePin && (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onTogglePin(group); }}
      aria-pressed={group.pinned}
      aria-label={group.pinned ? `Unpin ${group.name}` : `Pin ${group.name}`}
      title={group.pinned ? 'Unpin' : 'Pin to top'}
      className={cx('w-11 h-11 -my-2 rounded-full flex items-center justify-center shrink-0', group.pinned ? 'text-light-primary dark:text-dark-primary' : textMuted, 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low')}
    >
      {group.pinned ? <Pin size={18} className="fill-current" aria-hidden="true" /> : <PinOff size={18} aria-hidden="true" />}
    </button>
  );

  return (
    <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())} className={cx(cardLg, 'text-left overflow-hidden cursor-pointer', variant === 'cover' && 'shadow-sm', group.pinned && 'ring-1 ring-light-primary/30 dark:ring-dark-primary/40')}>
      {variant === 'cover' && group.coverImageUrl && <img src={group.coverImageUrl} alt={group.name} className="w-full h-24 object-cover" />}
      <div className="min-h-[44px] p-4 flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-1">
          {pin}
          <div className="min-w-0">
            <h3 className={cx('font-title text-title-md truncate', textMain)}>{group.name}</h3>
            <p className={cx('font-body text-body-sm truncate', textMuted)}>{group.pinned ? 'Pinned · ' : ''}{meta}</p>
          </div>
        </div>
        <BalanceText paise={group.myNetPaise} />
      </div>
    </div>
  );
}
