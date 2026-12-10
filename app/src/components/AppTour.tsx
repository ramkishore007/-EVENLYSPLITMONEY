import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { btnPrimary, btnSoft, cx, textMain, textMuted } from '../styles/ui';

/**
 * Interactive help tour: a spotlight walks a new user through the real controls on the Home
 * screen. Elements are found by their `data-tour` attribute, and a step whose element isn't on
 * screen (e.g. no groups yet) is skipped automatically. Skip is available on every step and with Esc.
 */
interface Step { target: string | null; title: string; body: string }
const STEPS: Step[] = [
  { target: null, title: 'Quick tour of EVENLY', body: 'Take a 1-minute walk through the app to see where everything is. You can skip at any time.' },
  { target: 'balance', title: 'Your net balance', body: 'Everything you owe and are owed, across all groups, adds up here. Tap the tiles to open Balances.' },
  { target: 'pending', title: 'Pending confirmations', body: 'Payments waiting for someone to confirm. A balance only changes once the receiver confirms the money arrived.' },
  { target: 'add-expense', title: 'Add an expense', body: 'Record a bill, choose who paid and who shares it, then split it equally, by exact amounts, percentages or shares.' },
  { target: 'settle', title: 'Settle up', body: 'Pay what you owe through any UPI app, or mark a cash payment. The receiver then confirms it.' },
  { target: 'create-group', title: 'Create a group', body: 'Make a group for a trip, your flat or a dinner club, and invite friends by phone or WhatsApp link.' },
  { target: 'smart', title: 'Evenly Smart', body: 'Scan a photo of a bill and EVENLY fills in the merchant, amount and date for you to check.' },
  { target: 'rewards', title: 'Rewards', body: 'Earn coins for every expense or settlement above ₹1,000.' },
  { target: 'groups', title: 'Your groups', body: 'Open a group to see members, balances and expenses. Tap the pin to keep a group at the top.' },
  { target: 'notifications', title: 'Notifications', body: 'New expenses, payment confirmations, disputes and reminders appear here.' },
  { target: 'nav-activity', title: 'Activity', body: 'Search every expense and payment, and filter by Pending, Awaiting, Settled or Disputed.' },
  { target: 'nav-balances', title: 'Balances', body: 'Confirm or dispute payments, pay what you owe and remind people who owe you.' },
  { target: 'nav-profile', title: 'Profile & settings', body: 'Add your UPI ID, change language or dark mode, export data, and replay this tour from Help & Support.' },
  { target: null, title: "You're all set!", body: 'Start by creating a group or adding your first expense.' },
];

const PAD = 8;
const isShown = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
/** Same step targets the bottom bar on phones and the sidebar on tablet/desktop */
const find = (key: string | null): HTMLElement | null => {
  if (!key) return null;
  const a = document.querySelector(`[data-tour="${key}"]`);
  if (isShown(a)) return a;
  const b = document.querySelector(`[data-tour="side-${key}"]`);
  return isShown(b) ? b : null;
};
const visible = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

export default function AppTour() {
  const { finishTour } = useAuth();
  const { t } = useSettings();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [vw, setVw] = useState(window.innerWidth);
  const [vh, setVh] = useState(window.innerHeight);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  // Skip forward/back over steps whose element isn't rendered (e.g. no groups yet)
  const go = useCallback((dir: number) => {
    let n = i + dir;
    while (n > 0 && n < STEPS.length - 1 && STEPS[n].target && !find(STEPS[n].target)) n += dir;
    setI(Math.max(0, Math.min(STEPS.length - 1, n)));
  }, [i]);

  const measure = useCallback(() => {
    setVw(window.innerWidth);
    setVh(window.innerHeight);
    const el = find(step.target);
    if (!visible(el)) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step.target]);

  useLayoutEffect(() => {
    const el = find(step.target);
    if (visible(el)) {
      // elements inside the sticky header / bottom nav never need scrolling
      const sticky = el.closest('header, nav');
      if (!sticky) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    measure();
    const id = setTimeout(measure, 350); // after the smooth scroll settles
    return () => clearTimeout(id);
  }, [i, step.target, measure]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void finishTour();
      if (e.key === 'ArrowRight') { if (last) void finishTour(); else go(1); }
      if (e.key === 'ArrowLeft' && i > 0) go(-1);
    };
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [measure, go, last, i, finishTour]);

  // Card position: below the highlight if there's room, otherwise above; centred when no target
  const cardW = Math.min(340, vw - 32);
  let cardStyle: CSSProperties = { width: cardW, left: (vw - cardW) / 2, top: Math.max(16, vh / 2 - 120) };
  if (rect) {
    const left = Math.min(Math.max(16, rect.left + rect.width / 2 - cardW / 2), vw - cardW - 16);
    const below = rect.top + rect.height + 12;
    cardStyle = vh - below > 230 ? { width: cardW, left, top: below } : { width: cardW, left, bottom: vh - rect.top + 12 };
  }

  const progress = `${i + 1} / ${STEPS.length}`;
  return (
    <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body">
      {/* click-blocker + dim (the spotlight's huge shadow does the dimming when there is a target) */}
      <div className={cx('absolute inset-0', !rect && 'bg-black/55')} />
      {rect && (
        <div
          aria-hidden="true"
          className="absolute rounded-xl ring-2 ring-white/90 pointer-events-none transition-all duration-surface-enter ease-surface-enter"
          style={{ ...rect, boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)' }}
        />
      )}

      <div className="absolute rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-lg p-4 flex flex-col gap-3" style={cardStyle}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className={cx('font-mono text-label-sm', textMuted)}>{progress}</p>
            <h2 id="tour-title" className={cx('font-title text-title-lg', textMain)}>{step.title}</h2>
          </div>
          {!last && (
            <button type="button" onClick={finishTour} aria-label="Skip tour" title="Skip tour" className={cx('w-11 h-11 -mr-2 -mt-2 rounded-full flex items-center justify-center hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container', textMuted)}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <p id="tour-body" className={cx('font-body text-body-md', textMuted)}>{step.body}</p>

        <div className="h-1 rounded-full bg-light-outline-variant dark:bg-dark-outline-variant overflow-hidden" aria-hidden="true">
          <div className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-surface-enter" style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} />
        </div>

        <div className="flex items-center justify-between gap-2">
          {!last ? (
            <button type="button" onClick={finishTour} className={cx('min-h-[44px] px-2 font-label text-label-md', 'text-light-primary dark:text-dark-primary')}>{t('Skip')} tour</button>
          ) : <span />}
          <div className="flex gap-2">
            {i > 0 && <button type="button" onClick={() => go(-1)} className={cx(btnSoft, 'px-4 text-label-md')}>{t('Back')}</button>}
            {last ? (
              <button type="button" onClick={finishTour} className={cx(btnPrimary, 'px-5 text-label-md')}>{t('Get Started')}</button>
            ) : (
              <button type="button" onClick={() => go(1)} className={cx(btnPrimary, 'px-5 text-label-md')}>{i === 0 ? 'Start tour' : t('Next')}</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
