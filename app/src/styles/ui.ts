/**
 * Component-level design system: class strings lifted from the prototype so every screen keeps the exact same look.
 */
export const cx = (...a: (string | false | null | undefined | 0)[]): string => a.filter(Boolean).join(' ');

export const textMain = 'text-light-on-surface dark:text-dark-on-surface';
export const textMuted = 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
export const textError = 'text-light-error dark:text-dark-error';
export const textPrimary = 'text-light-primary dark:text-dark-primary';

export const card = 'rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant';
export const cardLg = 'rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant';
export const cardVariant = 'rounded-lg bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant';
export const tileLow = 'rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low';

const btn = 'min-h-[44px] rounded-full font-label disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-state-change';
export const btnPrimary = `${btn} bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary`;
export const btnSecondary = `${btn} bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container`;
export const btnOutline = `${btn} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant ${textMain} hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low`;
export const btnSoft = `${btn} bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant ${textMain}`;
export const btnDanger = `${btn} bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container`;
export const btnSuccess = `${btn} bg-success-container text-on-success-container`;
export const iconBtn = `inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant ${textMain} hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low shrink-0`;

export const input = `w-full min-h-[44px] rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-3.5 py-2.5 font-body text-body-md ${textMain} placeholder:text-light-outline dark:placeholder:text-dark-outline focus:border-light-primary focus:ring-light-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary`;
export const label = `font-label text-label-md ${textMuted}`;

export const chipActive = 'min-h-[44px] px-3.5 py-2 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-label text-label-md';
export const chipIdle = `min-h-[44px] px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant ${textMain} font-label text-label-md`;

export const segActive = 'min-h-[44px] py-2 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-label text-label-sm';
export const segIdle = `min-h-[44px] py-2 rounded-full font-label text-label-sm ${textMuted}`;

export const badge: Record<'pending' | 'success' | 'error' | 'neutral', string> = {
  pending: 'px-2.5 py-1 rounded-full bg-pending-container text-on-pending-container font-label text-label-sm shrink-0',
  success: 'px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0',
  error: 'px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container font-label text-label-sm shrink-0',
  neutral: 'px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm shrink-0',
};

/** Standard screen body. On desktop, single-column screens keep a comfortable reading width. */
export const pageMain = 'flex-1 w-full px-page-margin pt-4 pb-6 flex flex-col gap-4 lg:max-w-3xl lg:mx-auto lg:pt-6';
/** Wide screens (Home, Groups) use the full desktop container for multi-column layouts */
export const pageMainWide = 'flex-1 w-full px-page-margin pt-4 pb-6 flex flex-col gap-4 lg:pt-6';
