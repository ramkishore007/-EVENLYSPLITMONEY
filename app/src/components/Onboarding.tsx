import { useState } from 'react';
import { Coins, HandCoins, PieChart, ReceiptText, Users, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { btnPrimary, btnSoft, cx, textMain, textMuted } from '../styles/ui';

const STEPS = [
  { icon: Wallet, title: 'Welcome to EVENLY', body: 'Split expenses without confusion.' },
  { icon: Users, title: 'Create Groups', body: 'Create groups for friends, trips, roommates, and family.' },
  { icon: ReceiptText, title: 'Add Expenses', body: 'Record expenses and select participating members.' },
  { icon: PieChart, title: 'Split Fairly', body: 'Split equally, exactly, by percentage, or by shares.' },
  { icon: HandCoins, title: 'Settle Payments', body: 'Track pending balances and confirm payments.' },
  { icon: Coins, title: 'Earn Rewards', body: 'Earn 2 coins for eligible transactions above ₹1,000.' },
];

/** Feature 10: first-run walkthrough. Completion/skip is saved on the user record in MongoDB. */
export default function Onboarding() {
  const { finishOnboarding } = useAuth();
  const { t, lang } = useSettings();
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const Icon = step.icon;
  const last = i === STEPS.length - 1;
  const body = step.title === 'Earn Rewards' && lang === 'ta' ? '₹1,000-க்கு மேற்பட்ட தகுதியான பரிவர்த்தனைகளுக்கு 2 நாணயங்கள் பெறுங்கள்.' : t(step.body);

  return (
    <div className="fixed inset-0 z-50 bg-light-surface dark:bg-dark-surface flex flex-col" role="dialog" aria-modal="true" aria-labelledby="onb-title">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col px-page-margin py-8 gap-8">
        <div className="flex justify-between items-center">
          <span className={cx('font-mono text-mono-md', textMuted)}>{i + 1} / {STEPS.length}</span>
          {!last && (
            <button type="button" onClick={finishOnboarding} className={cx('min-h-[44px] px-3 font-label text-label-md', 'text-light-primary dark:text-dark-primary')}>
              {t('Skip')}
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-6">
          <div className="w-24 h-24 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center">
            <Icon size={44} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-2">
            <h1 id="onb-title" className={cx('font-display text-display-lg-mobile text-balance', textMain)}>{t(step.title)}</h1>
            <p className={cx('font-body text-body-lg text-pretty', textMuted)}>{body}</p>
          </div>
        </div>
        <div className="flex justify-center gap-2" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
          {STEPS.map((s, k) => (
            <span key={s.title} className={cx('h-2 rounded-full transition-all duration-surface-enter', k === i ? 'w-6 bg-light-primary dark:bg-dark-primary' : 'w-2 bg-light-outline-variant dark:bg-dark-outline-variant')} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" disabled={i === 0} onClick={() => setI(i - 1)} className={cx(btnSoft, 'py-3 text-label-lg')}>
            {t('Back')}
          </button>
          {last ? (
            <button type="button" onClick={finishOnboarding} className={cx(btnPrimary, 'py-3 text-label-lg')}>{t('Get Started')}</button>
          ) : (
            <button type="button" onClick={() => setI(i + 1)} className={cx(btnPrimary, 'py-3 text-label-lg')}>{t('Next')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
