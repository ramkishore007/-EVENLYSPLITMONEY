import { useNavigate } from 'react-router-dom';
import { ChevronRight, Coins } from 'lucide-react';
import { cardVariant, cx, textMain, textMuted } from '../styles/ui';
import { useSettings } from '../context/SettingsContext';

/** Compact rewards summary – links to the full Rewards screen (Feature 2) */
export default function RewardDisplay({ coins = 0 }) {
  const navigate = useNavigate();
  const { t } = useSettings();
  return (
    <button type="button" data-tour="rewards" onClick={() => navigate('/rewards')} className={cx(cardVariant, 'min-h-[44px] p-4 flex items-center justify-between gap-3 text-left w-full')}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-md bg-pending-container text-on-pending-container flex items-center justify-center shrink-0">
          <Coins size={20} aria-hidden="true" />
        </div>
        <div>
          <h2 className={cx('font-title text-title-md', textMain)}>{t('Rewards')}</h2>
          <p className={cx('font-body text-body-sm', textMuted)}>2 coins for every transaction above ₹1,000</p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <span className="font-headline text-headline-md tabular-nums text-pending dark:text-[#F5B04A]">{coins}</span>
        <ChevronRight size={18} className={textMuted} aria-hidden="true" />
      </div>
    </button>
  );
}
