import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { inr } from '../utils/money';
import { badge, btnDanger, card, cx, textMain, textMuted } from '../styles/ui';
import type { ActivityItem } from '../types/api';

const BUCKET_BADGE: Record<string, keyof typeof badge> = { pending: 'pending', awaiting: 'pending', settled: 'success', disputed: 'error' };

/** Activity row for an expense or a payment (prototype "proto-tx" card) */
export default function ExpenseCard({ item }: { item: ActivityItem }) {
  const navigate = useNavigate();
  const isExpense = item.kind === 'expense';
  const title = isExpense ? item.title : item.direction === 'out' ? `You paid ${item.to ? item.to.name : ''}` : `${item.from ? item.from.name : ''} paid you`;
  const sub = isExpense
    ? `${item.groupName} · ${item.paidByYou ? 'Paid by You' : `${item.paidBy ? item.paidBy.name : 'Someone'} paid`} · ${inr(item.amountPaise)}`
    : `${item.groupName} · ${inr(item.amountPaise)} · "${item.title}"${item.utr ? ` · Ref ${item.utr}` : item.method === 'cash' ? ' · Cash' : ''}`;

  const go = () => (isExpense ? navigate(`/expenses/${item.id}`) : navigate('/balances'));

  let action;
  if (isExpense && item.payAction) {
    const { groupId, toUserId, amountPaise } = item.payAction;
    action = (
      <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/settle?group=${groupId}&to=${toUserId}&amount=${amountPaise}`); }} className={cx(btnDanger, 'px-3.5 py-2 text-label-sm tabular-nums shrink-0')}>
        Pay {inr(amountPaise)}
      </button>
    );
  } else {
    action = <span className={badge[BUCKET_BADGE[item.bucket]] || badge.neutral}>{isExpense ? item.statusLabel : item.statusLabel}</span>;
  }

  return (
    <article role="button" tabIndex={0} onClick={go} onKeyDown={(e) => e.key === 'Enter' && go()} className={cx(card, 'p-4 flex items-center justify-between gap-3 cursor-pointer')}>
      <div className="min-w-0">
        <h3 className={cx('font-title text-title-md flex items-center gap-1.5', textMain)}>
          <span className="truncate">{title}</span>
          {item.isPrivate && <Lock size={14} aria-label="Private expense" className="shrink-0" />}
        </h3>
        <p className={cx('font-body text-body-sm', textMuted)}>{sub}</p>
      </div>
      {action}
    </article>
  );
}
