import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MessageCircle, ReceiptText, Scale, Users } from 'lucide-react';
import type { Member, PublicUser } from '../types/api';
import { Groups, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import { ErrorState, PageLoader } from '../components/StateViews';
import GroupHero from '../components/group/GroupHero';
import MemberSheet from '../components/group/MemberSheet';
import GroupChat from '../components/group/GroupChat';
import GroupExpenses from '../components/group/GroupExpenses';
import GroupBalances from '../components/group/GroupBalances';
import GroupMembers from '../components/group/GroupMembers';
import PaySheet, { type PayTarget } from '../components/group/PaySheet';
import AutoReminderSheet from '../components/group/AutoReminderSheet';
import { inr } from '../utils/money';
import { btnOutline, btnPrimary, cx, pageMain, textMuted } from '../styles/ui';

const TABS = [
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'balances', label: 'Balances', icon: Scale },
  { id: 'members', label: 'Members', icon: Users },
] as const;
type Tab = (typeof TABS)[number]['id'];

/**
 * TASK VIEW 8: the group page, everything in one place.
 *   Header – cover photo, group photo (DP), name, totals and member pictures (tap → profile + UPI ID)
 *   Chat – the live group chat, embedded
 *   Expenses – splits, receipts, notes and edit history (private expenses stay hidden)
 *   Balances – member-wise balances, pending payment tracker, confirmations, settlement history,
 *              UPI payments (Google Pay, PhonePe, Paytm…) and friendly / harsh auto-reminders
 *   Members – add from contacts, invite link, pin, host controls
 * `?tab=balances` opens a tab directly (used by reminder notifications).
 */
export default function GroupDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { t } = useSettings();
  const toast = useToast();
  const { data, error, reload, refresh, setData } = useAsync(() => Groups.get(id), [id]);
  const [member, setMember] = useState<Member | null>(null);
  const [pay, setPay] = useState<PayTarget | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const g = data && data.group;
  usePageMeta(g ? g.name : t('Group'), g ? `${g.type} · ${data.members.length} members${g.isHost ? ' · You are host' : ''}` : '');

  const requested = params.get('tab') as Tab | null;
  const tab: Tab = requested && TABS.some((x) => x.id === requested) ? requested : g?.chatId ? 'chat' : 'expenses';
  const setTab = (next: Tab) => setParams((p) => { p.set('tab', next); return p; }, { replace: true });

  if (error) return <main className={pageMain}><ErrorState title="Couldn't open this group" message={error} onRetry={reload} /></main>;
  if (!data || !g) return <PageLoader />;

  const togglePin = async () => {
    try {
      await Groups.pin(g.id, !g.pinned);
      toast(g.pinned ? 'Unpinned' : 'Pinned to the top of your groups');
      refresh();
    } catch (e) {
      toast(errMsg(e));
    }
  };

  const openPay = (to: Member | PublicUser, amountPaise: number) => {
    setMember(null);
    const m = data.members.find((x) => x.id === to.id);
    setPay({ groupId: g.id, groupName: g.name, to: { ...to, hasUpi: m?.hasUpi }, amountPaise });
  };

  const iOwe = data.balances.filter((b) => b.direction === 'you_owe');
  const settleUp = () => {
    if (iOwe.length === 1) openPay(iOwe[0].user, iOwe[0].amountPaise);
    else setTab('balances');
  };

  return (
    <main className={cx(pageMain, '!gap-3')}>
      <GroupHero
        data={data}
        onImages={(urls) => setData({ ...data, group: { ...g, ...urls } })}
        onMemberTap={setMember}
      />

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => navigate(`/expenses/new?group=${g.id}`)} className={cx(btnOutline, 'py-2.5 text-label-md')}>{t('Add Expense')}</button>
        <button type="button" onClick={settleUp} disabled={!iOwe.length} className={cx(btnPrimary, 'py-2.5 text-label-md')}>
          {iOwe.length ? `${t('Settle up')} · ${inr(iOwe.reduce((a, b) => a + b.amountPaise, 0))}` : 'Nothing to pay'}
        </button>
      </div>

      <div role="tablist" aria-label="Group sections" className="sticky top-0 z-10 -mx-page-margin lg:mx-0 px-page-margin lg:px-0 py-1.5 bg-light-surface dark:bg-dark-surface grid grid-cols-4 gap-1">
        {TABS.map(({ id: tid, label, icon: Icon }) => (
          <button
            key={tid}
            type="button"
            role="tab"
            id={`tab-${tid}`}
            aria-selected={tab === tid}
            aria-controls={`panel-${tid}`}
            onClick={() => setTab(tid)}
            className={cx('min-h-[44px] rounded-full inline-flex items-center justify-center gap-1.5 font-label text-label-sm', tab === tid ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary' : textMuted)}
          >
            <Icon size={15} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'chat' && (g.chatId ? <GroupChat chatId={g.chatId} /> : <p className={cx('font-body text-body-sm', textMuted)}>Chat isn't available for this group.</p>)}
        {tab === 'expenses' && <GroupExpenses data={data} />}
        {tab === 'balances' && <GroupBalances data={data} onPay={openPay} onReminders={() => setRemindersOpen(true)} />}
        {tab === 'members' && <GroupMembers data={data} onChanged={refresh} onMemberTap={setMember} onTogglePin={togglePin} />}
      </div>

      <MemberSheet
        groupId={g.id}
        member={member}
        onClose={() => setMember(null)}
        onPay={openPay}
        onRemind={() => { setMember(null); setRemindersOpen(true); }}
      />
      <PaySheet target={pay} onClose={() => { setPay(null); refresh(); }} />
      <AutoReminderSheet groupId={g.id} open={remindersOpen} onClose={() => setRemindersOpen(false)} />
    </main>
  );
}
