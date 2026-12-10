import { PAYMENT_STATUS } from '../utils/constants';
import { badge } from '../styles/ui';

/** Payment status badge: Pending · Payment initiated · Awaiting confirmation · Confirmed · Disputed · Resolved */
export default function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = PAYMENT_STATUS[status] || { label: status, tone: 'neutral' as const };
  return <span className={badge[s.tone]}>{label || s.label}</span>;
}
