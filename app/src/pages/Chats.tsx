import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, Pin, PinOff, Users as UsersIcon } from 'lucide-react';
import { Chats as ChatsApi, Users, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import Avatar from '../components/Avatar';
import Modal from '../components/Modal';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import { timeAgo } from '../utils/date';
import type { ChatSummary, Contact } from '../types/api';
import { btnPrimary, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

/** Feature 7: chat list – group & direct conversations, pinned first (per user) */
export default function Chats() {
  const navigate = useNavigate();
  const { t } = useSettings();
  const toast = useToast();
  usePageMeta(t('Chats'), 'Group & direct messages');
  const { data, loading, error, reload, setData, refresh } = useAsync(() => ChatsApi.list(), []);
  const [picker, setPicker] = useState<Contact[] | null>(null);

  const togglePin = async (c: ChatSummary) => {
    if (!data) return;
    const next = data.chats.map((x) => (x.id === c.id ? { ...x, pinned: !c.pinned } : x)).sort((a, b) => Number(b.pinned) - Number(a.pinned));
    setData({ chats: next });
    try {
      await ChatsApi.pin(c.id, !c.pinned);
    } catch (e) {
      toast(errMsg(e));
    }
    refresh();
  };

  const newDirect = async () => {
    try {
      const r = await Users.contacts();
      setPicker(r.contacts);
    } catch (e) {
      toast(errMsg(e));
    }
  };
  const startWith = async (u: Contact) => {
    try {
      const r = await ChatsApi.direct(u.id);
      navigate(`/chats/${r.chat.id}`);
    } catch (e) {
      toast(errMsg(e));
    }
  };

  return (
    <main className={pageMain}>
      <button type="button" onClick={newDirect} className={cx(btnPrimary, 'w-full py-3 text-label-lg inline-flex items-center justify-center gap-2')}><MessageCircle size={18} aria-hidden="true" /> New direct message</button>
      {loading && !data && <Skeleton rows={3} />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && data.chats.length === 0 && <EmptyState icon={MessageCircle} title="No conversations yet" body="Every group gets a chat automatically. Create or join a group to start." />}
      {data && data.chats.map((c) => (
        <div key={c.id} role="button" tabIndex={0} onClick={() => navigate(`/chats/${c.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/chats/${c.id}`)} className={cx(card, 'p-3 pl-4 flex items-center gap-3 cursor-pointer', c.pinned && 'ring-1 ring-light-primary/30 dark:ring-dark-primary/40')}>
          {c.type === 'direct' ? <Avatar user={c.otherUser} /> : (
            <div className="w-11 h-11 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center shrink-0"><UsersIcon size={18} aria-hidden="true" /></div>
          )}
          <div className="min-w-0 flex-1">
            <p className={cx('font-title text-title-md truncate', textMain)}>{c.title}</p>
            <p className={cx('font-body text-body-sm truncate', textMuted)}>{c.lastMessagePreview || (c.type === 'group' ? 'Group chat' : 'Say hi 👋')}</p>
          </div>
          <span className={cx('font-mono text-body-sm shrink-0', textMuted)}>{timeAgo(c.lastMessageAt)}</span>
          <button type="button" onClick={(e) => { e.stopPropagation(); togglePin(c); }} aria-pressed={c.pinned} aria-label={c.pinned ? `Unpin ${c.title}` : `Pin ${c.title}`} className={cx('w-11 h-11 rounded-full flex items-center justify-center shrink-0', c.pinned ? 'text-light-primary dark:text-dark-primary' : textMuted)}>
            {c.pinned ? <Pin size={18} className="fill-current" /> : <PinOff size={18} />}
          </button>
        </div>
      ))}

      <Modal open={!!picker} onClose={() => setPicker(null)} title="Message someone">
        {picker && picker.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>You can message people who share a group with you.</p>}
        {picker && picker.map((u) => (
          <button key={u.id} type="button" onClick={() => startWith(u)} className="min-h-[44px] flex items-center gap-3 text-left">
            <Avatar user={u} size="w-9 h-9" />
            <span className={cx('font-body text-body-md', textMain)}>{u.name}</span>
          </button>
        ))}
      </Modal>
    </main>
  );
}
