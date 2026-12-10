import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, ListChecks, Lock, MessageCircle, Pin, PinOff, ReceiptText, Scale, UserPlus } from 'lucide-react';
import { Groups, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import Avatar from '../components/Avatar';
import InviteCard from '../components/InviteCard';
import Modal from '../components/Modal';
import { Field, Input } from '../components/Form';
import { EmptyState, ErrorState, PageLoader } from '../components/StateViews';
import { inr } from '../utils/money';
import { fmtShort } from '../utils/date';
import { badge, btnOutline, btnPrimary, btnSecondary, btnSoft, card, cx, pageMain, textMain, textMuted } from '../utils/ui';

/** TASK VIEW 8: Group detail – totals, members, per-person balances, visible expenses, invite, pin, chat */
export default function GroupDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useSettings();
  const toast = useToast();
  const { data, loading, error, reload, refresh } = useAsync(() => Groups.get(id), [id]);
  const [addOpen, setAddOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [addErr, setAddErr] = useState('');
  const [busy, setBusy] = useState(false);
  const g = data && data.group;
  usePageMeta(g ? g.name : t('Group'), g ? `${g.type} · ${data.members.length} members${g.isHost ? ' · You are host' : ''}` : '');

  if (error) return <main className={pageMain}><ErrorState title="Couldn't open this group" message={error} onRetry={reload} /></main>;
  if (loading && !data) return <PageLoader />;

  const togglePin = async () => {
    try {
      await Groups.pin(g.id, !g.pinned);
      toast(g.pinned ? 'Unpinned' : 'Pinned to the top of your groups');
      refresh();
    } catch (e) {
      toast(errMsg(e));
    }
  };

  const addMember = async () => {
    setAddErr('');
    const digits = mPhone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) return setAddErr('Enter a valid 10-digit mobile number');
    setBusy(true);
    try {
      const r = await Groups.addMember(g.id, { name: mName.trim() || undefined, phone: digits });
      toast(`Added ${r.member.name}`);
      setAddOpen(false);
      setMName('');
      setMPhone('');
      refresh();
    } catch (e) {
      setAddErr(errMsg(e));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const net = data.myNetPaise;
  const linkRow = 'min-h-[44px] rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex items-center justify-between text-left';

  return (
    <main className={pageMain}>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={togglePin} aria-pressed={g.pinned} className={cx(btnOutline, 'px-3 inline-flex items-center gap-1.5 text-label-sm')}>
          {g.pinned ? <Pin size={16} className="fill-current" aria-hidden="true" /> : <PinOff size={16} aria-hidden="true" />} {g.pinned ? 'Pinned' : 'Pin group'}
        </button>
        {g.chatId && (
          <button type="button" onClick={() => navigate(`/chats/${g.chatId}`)} className={cx(btnOutline, 'px-3 inline-flex items-center gap-1.5 text-label-sm')}>
            <MessageCircle size={16} aria-hidden="true" /> Group chat
          </button>
        )}
      </div>

      <div className={cx(card, 'p-4 flex items-center justify-between')}>
        <div>
          <p className={cx('font-body text-body-sm', textMuted)}>{t('Total group spending')}</p>
          <p className={cx('font-headline text-headline-md tabular-nums', textMain)}>{inr(data.totalSpentPaise)}</p>
        </div>
        <div className="text-right">
          <p className={cx('font-title text-title-md tabular-nums', net > 0 ? 'text-success' : net < 0 ? 'text-light-error dark:text-dark-error' : textMuted)}>{net === 0 ? t('Settled') : inr(net, { sign: true })}</p>
          {net !== 0 && <p className={cx('font-body text-body-sm', textMuted)}>{net > 0 ? t('owed to you') : t('you owe')}</p>}
        </div>
      </div>

      {/* Member Avatars */}
      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <div className="flex items-center justify-between">
          <h2 className={cx('font-title text-title-md', textMain)}>{t('Members')} ({data.members.length})</h2>
          <button type="button" onClick={() => setAddOpen(true)} className={cx(btnSoft, 'px-3 py-1.5 text-label-sm inline-flex items-center gap-1')}><UserPlus size={14} aria-hidden="true" /> Add</button>
        </div>
        <div className="flex items-center gap-3 overflow-x-auto pb-1">
          {data.members.map((m) => (
            <div key={m.id} className="flex flex-col items-center gap-1 shrink-0 w-14">
              <Avatar user={m} />
              <span className={cx('font-label text-label-sm truncate max-w-full', textMain)}>{m.isYou ? 'You' : m.name.split(' ')[0]}</span>
              {m.role === 'host' && <span className={cx('font-mono text-[10px] leading-none', textMuted)}>HOST</span>}
              {m.status === 'invited' && <span className={cx('font-mono text-[10px] leading-none', textMuted)}>INVITED</span>}
            </div>
          ))}
        </div>
      </div>

      {data.expenses.length === 0 && data.hiddenPrivateCount === 0 ? (
        <EmptyState icon={ReceiptText} title="No expenses yet" body={`This brand-new group has ${inr(0, { decimals: true })} logged. Add the first bill to start splitting.`}>
          <button type="button" onClick={() => navigate(`/expenses/new?group=${g.id}`)} className={cx(btnPrimary, 'mt-1 px-6 text-label-md')}>Add first expense</button>
        </EmptyState>
      ) : (
        <>
          {/* Per-Person Balances */}
          <div className={cx(card, 'p-4 flex flex-col gap-2.5')}>
            <h2 className={cx('font-title text-title-md', textMain)}>{t('Per-Person Balances')}</h2>
            {data.balances.map((b, i) => (
              <div key={b.user.id} className={cx('flex items-center justify-between py-1 gap-2', i && 'border-t border-light-outline-variant dark:border-dark-outline-variant')}>
                <span className={cx('font-body text-body-md', textMain)}>{b.user.name}</span>
                {b.direction === 'owes_you' && <span className="font-mono text-body-md text-success tabular-nums">owes you {inr(b.amountPaise, { decimals: true })}</span>}
                {b.direction === 'you_owe' && (
                  <button type="button" onClick={() => navigate(`/settle?group=${g.id}&to=${b.user.id}&amount=${b.amountPaise}`)} className="font-mono text-body-md text-light-error dark:text-dark-error tabular-nums underline-offset-2 hover:underline">you owe {inr(b.amountPaise, { decimals: true })}</button>
                )}
                {b.direction === 'settled' && <span className={cx('font-mono text-body-md tabular-nums', textMuted)}>Settled ₹0.00</span>}
              </div>
            ))}
          </div>

          {/* Expense List */}
          <div className={cx(card, 'p-4 flex flex-col gap-2.5')}>
            <h2 className={cx('font-title text-title-md', textMain)}>{t('Group Expenses')}</h2>
            {data.expenses.map((e, i) => (
              <button key={e.id} type="button" onClick={() => navigate(`/expenses/${e.id}`)} className={cx('min-h-[44px] flex items-center justify-between py-1 gap-2 text-left', i && 'border-t border-light-outline-variant dark:border-dark-outline-variant pt-2.5')}>
                <div className="min-w-0">
                  <p className={cx('font-body text-body-md flex items-center gap-1.5', textMain)}><span className="truncate">{e.title}</span>{e.isPrivate && <Lock size={13} aria-label="Private" />}</p>
                  <p className={cx('font-body text-body-sm', textMuted)}>Paid by {e.paidBy.name.split(' ')[0]} · {fmtShort(e.date)}{e.mySharePaise ? ` · your share ${inr(e.mySharePaise)}` : ''}</p>
                </div>
                <span className={cx('font-mono text-body-md tabular-nums shrink-0', textMain)}>{inr(e.amountPaise, { decimals: true })}</span>
              </button>
            ))}
            {data.hiddenPrivateCount > 0 && (
              <p className={cx('font-body text-body-sm pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-1.5', textMuted)}>
                <Lock size={13} aria-hidden="true" /> {data.hiddenPrivateCount} private expense{data.hiddenPrivateCount > 1 ? 's' : ''} between other members {data.hiddenPrivateCount > 1 ? 'are' : 'is'} included in the totals but hidden from you.
              </p>
            )}
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => navigate(`/expenses/new?group=${g.id}`)} className={cx(btnOutline, 'py-3 text-label-md')}>{t('Add Expense')}</button>
        <button type="button" onClick={() => navigate(`/settle?group=${g.id}`)} className={cx(btnPrimary, 'py-3 text-label-md')}>{t('Settle up')}</button>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        <button type="button" onClick={() => navigate(`/tracker?group=${g.id}`)} className={linkRow}>
          <span className={cx('font-title text-title-md inline-flex items-center gap-2', textMain)}><ListChecks size={18} aria-hidden="true" /> Pending Payment Tracker</span><ChevronRight size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => navigate(`/settlement-summary?group=${g.id}`)} className={linkRow}>
          <span className={cx('font-title text-title-md inline-flex items-center gap-2', textMain)}><Scale size={18} aria-hidden="true" /> {t('Settlement Summary')}</span><ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      <InviteCard group={g} />
      {g.isHost && <p className={cx('font-body text-body-sm text-center', textMuted)}><span className={badge.neutral}>Host</span> You can edit and delete expenses in this group.</p>}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add member">
        <Field label="Name" htmlFor="amName"><Input id="amName" value={mName} onChange={(e) => setMName(e.target.value)} placeholder="e.g., Kavya Nair" /></Field>
        <Field label="Mobile number *" htmlFor="amPhone" error={addErr}><Input id="amPhone" type="tel" inputMode="numeric" value={mPhone} onChange={(e) => setMPhone(e.target.value)} placeholder="98765 43210" className="font-mono" invalid={!!addErr} /></Field>
        <p className={cx('font-body text-body-sm', textMuted)}>If they're not on EVENLY yet, they'll see this group as soon as they sign in with this number.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setAddOpen(false)} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy} onClick={addMember} className={cx(btnSecondary, 'flex-1 text-label-md')}>Add</button>
        </div>
      </Modal>
    </main>
  );
}
