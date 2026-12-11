import { useNavigate } from 'react-router-dom';
import { Pin, PinOff } from 'lucide-react';
import { inr } from '../utils/money';
import { assetUrl } from '../services/http';
import { cardLg, cx, textMain, textMuted } from '../styles/ui';
import { useSettings } from '../context/SettingsContext';
import type { GroupCard as GroupCardData } from '../types/api';
import Avatar from './Avatar';
import GroupCoverArt from './group/GroupCoverArt';

function BalanceText({ paise }: { paise: number }) {
  const { t } = useSettings();
  if (paise === 0) return (<div className="text-right shrink-0"><p className={cx('font-label text-label-lg tabular-nums', textMuted)}>{t('Settled')}</p><p className={cx('font-body text-body-sm', textMuted)}>₹0</p></div>);
  const pos = paise > 0;
  return (
    <div className="text-right shrink-0">
      <p className={cx('font-label text-label-lg tabular-nums', pos ? 'text-success' : 'text-light-error dark:text-dark-error')}>{inr(paise, { sign: true })}</p>
      <p className={cx('font-body text-body-sm', textMuted)}>{t(pos ? 'owed to you' : 'you owe')}</p>
    </div>
  );
}

/**
 * Group card with a picture banner: the group's cover photo, or an illustration for its type
 * (Trip, Home, Dining, Office, Other) until the host adds one. The group photo (DP) sits on the
 * banner's edge, with member pictures underneath. Pin button is Feature 6.
 * variant 'cover' (first card on Home) has the tallest banner, 'list' (Groups page) shows the total.
 */
export default function GroupCard({ group, variant = 'row', onTogglePin }: { group: GroupCardData; variant?: 'row' | 'cover' | 'list'; onTogglePin?: (g: GroupCardData) => void }) {
  const navigate = useNavigate();
  const open = () => navigate(`/groups/${group.id}`);
  const cover = assetUrl(group.coverUrl ?? group.coverImageUrl);
  const photo = assetUrl(group.photoUrl);
  const meta = variant === 'list'
    ? `${group.memberCount} members · ${inr(group.totalSpentPaise)} spent`
    : `${group.memberCount} members · ${group.expenseCount} expense${group.expenseCount === 1 ? '' : 's'}`;
  const faces = (group.memberPreview || []).slice(0, 4);
  const extra = group.memberCount - faces.length;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())}
      aria-label={`${group.name}, ${meta}`}
      className={cx(cardLg, 'text-left overflow-hidden cursor-pointer transition-shadow hover:shadow-md', variant === 'cover' && 'shadow-sm', group.pinned && 'ring-1 ring-light-primary/30 dark:ring-dark-primary/40')}
    >
      {/* Banner: cover photo or type illustration */}
      <div className={cx('relative w-full overflow-hidden bg-light-surface-container dark:bg-dark-surface-container', variant === 'cover' ? 'h-36' : 'h-24')}>
        {cover ? <img src={cover} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" /> : <GroupCoverArt type={group.coverPreset || group.type} className="absolute inset-0 w-full h-full" />}
        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/25 to-transparent" aria-hidden="true" />
        {onTogglePin && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onTogglePin(group); }}
            aria-pressed={group.pinned}
            aria-label={group.pinned ? `Unpin ${group.name}` : `Pin ${group.name}`}
            title={group.pinned ? 'Unpin' : 'Pin to top'}
            className="absolute right-2 top-2 w-9 h-9 rounded-full bg-black/40 text-white backdrop-blur flex items-center justify-center"
          >
            {group.pinned ? <Pin size={16} className="fill-current" aria-hidden="true" /> : <PinOff size={16} aria-hidden="true" />}
          </button>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-black/40 text-white backdrop-blur px-2.5 py-0.5 font-label text-label-sm">{group.type}{group.isHost ? ' · Host' : ''}</span>
      </div>

      <div className="relative px-4 pb-3.5">
        {/* Group photo (DP) on the banner edge */}
        <div className="-mt-7 mb-1.5 w-14 h-14 rounded-full border-[3px] border-light-surface-container-lowest dark:border-dark-surface-container-lowest overflow-hidden bg-light-primary dark:bg-dark-primary flex items-center justify-center shadow-sm">
          {photo ? <img src={photo} alt={`${group.name} group photo`} className="w-full h-full object-cover" /> : <span className="font-headline text-title-lg text-light-on-primary dark:text-dark-on-primary">{group.name.slice(0, 1).toUpperCase()}</span>}
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className={cx('font-title text-title-md truncate', textMain)}>{group.name}</h3>
            <p className={cx('font-body text-body-sm truncate', textMuted)}>{group.pinned ? 'Pinned · ' : ''}{meta}</p>
            {faces.length > 0 && (
              <div className="mt-2 flex items-center" aria-hidden="true">
                {faces.map((u, i) => <Avatar key={u.id} user={u} size="w-7 h-7" className={cx('!text-[10px] ring-2 ring-light-surface-container-lowest dark:ring-dark-surface-container-lowest', i > 0 && '-ml-2')} />)}
                {extra > 0 && <span className={cx('-ml-2 w-7 h-7 rounded-full flex items-center justify-center font-label text-[10px] bg-light-surface-container dark:bg-dark-surface-container ring-2 ring-light-surface-container-lowest dark:ring-dark-surface-container-lowest', textMain)}>+{extra}</span>}
              </div>
            )}
          </div>
          <BalanceText paise={group.myNetPaise} />
        </div>
      </div>
    </div>
  );
}
