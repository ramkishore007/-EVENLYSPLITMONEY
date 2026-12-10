import { assetUrl } from '../services/http';
import { cx } from '../styles/ui';

const TONES = [
  'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container',
  'bg-pending-container text-on-pending-container',
  'bg-success-container text-on-success-container',
  'bg-light-primary-container text-light-on-primary-container',
];

export const initials = (name = '') =>
  name.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function tone(seed = '') {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

interface Props { user: { id?: string; name: string; avatarUrl?: string | null } | null | undefined; size?: string; className?: string }

/** Photo if uploaded, otherwise coloured initials (prototype member row). */
export default function Avatar({ user, size = 'w-11 h-11', className = '' }: Props) {
  if (!user) return null;
  const src = assetUrl(user.avatarUrl);
  if (src) return <img src={src} alt={user.name} className={cx(size, 'rounded-full object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0', className)} />;
  return (
    <div aria-hidden="true" className={cx(size, 'rounded-full flex items-center justify-center font-title text-label-md shrink-0', tone(user.id || user.name), className)}>
      {initials(user.name)}
    </div>
  );
}
