import { PAYMENT_STATUS } from '../utils/constants';
import { badge } from '../utils/ui';

/** Payment status badge: Pending · Payment initiated · Awaiting confirmation · Confirmed · Disputed · Resolved */
export default function StatusBadge({ status, label }) {
  const s = PAYMENT_STATUS[status] || { label: status, tone: 'neutral' };
  return <span className={badge[s.tone]}>{label || s.label}</span>;
}
