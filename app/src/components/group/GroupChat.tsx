import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Maximize2, Send } from 'lucide-react';
import type { ChatMessage } from '../../types/api';
import { Chats, errMsg } from '../../services/api';
import { useRealtime } from '../../context/RealtimeContext';
import { useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Avatar from '../Avatar';
import { ErrorState, Skeleton } from '../StateViews';
import { dayLabel, fmtTime } from '../../utils/date';
import { btnPrimary, card, cx, input, textMain, textMuted } from '../../styles/ui';

/**
 * The group chat, embedded in the group page. Live over Socket.IO (joins the chat room while
 * this tab is open); falls back to polling every 8 s when the socket is down, like ChatRoom.
 */
export default function GroupChat({ chatId }: { chatId: string }) {
  const { socket } = useRealtime();
  const user = useUser();
  const toast = useToast();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(!!socket?.connected);
  const scroller = useRef<HTMLDivElement>(null);

  const load = () => Chats.messages(chatId).then((r) => { setMessages(r.messages); setError(''); }).catch((e) => setError(errMsg(e)));

  useEffect(() => { setMessages(null); void load(); }, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!socket) {
      const t = setInterval(load, 8000);
      return () => clearInterval(t);
    }
    const join = () => { socket.emit('chat:join', chatId); setConnected(true); };
    const off = () => setConnected(false);
    join();
    const onMsg = (m: ChatMessage) => {
      if (m.chatId !== chatId) return;
      setMessages((list) => (!list || list.some((x) => x.id === m.id) ? list : [...list, { ...m, mine: m.sender && m.sender.id === user.id }]));
    };
    socket.on('chat:message', onMsg);
    socket.on('connect', join); // re-join after a reconnect
    socket.on('disconnect', off);
    return () => {
      socket.off('chat:message', onMsg);
      socket.off('connect', join);
      socket.off('disconnect', off);
      socket.emit('chat:leave', chatId);
    };
  }, [socket, chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest message in view (scroll the box, not the whole page)
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      const r = await Chats.send(chatId, body);
      setMessages((list) => {
        const l = list || [];
        return l.some((x) => x.id === r.message.id) ? l.map((x) => (x.id === r.message.id ? { ...x, mine: true } : x)) : [...l, r.message];
      });
      setText('');
    } catch (err) {
      toast(errMsg(err));
    } finally {
      setSending(false);
    }
  };

  if (error && !messages) return <ErrorState title="Chat not available" message={error} onRetry={load} />;

  let lastDay = '';
  return (
    <div className={cx(card, 'flex flex-col overflow-hidden')}>
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <p className={cx('font-label text-label-md inline-flex items-center gap-2', textMain)}>
          <span className={cx('w-2 h-2 rounded-full', socket && connected ? 'bg-success' : 'bg-light-outline dark:bg-dark-outline')} aria-hidden="true" />
          {socket && connected ? 'Live' : 'Updating every few seconds'}
        </p>
        <Link to={`/chats/${chatId}`} className={cx('inline-flex items-center gap-1 font-label text-label-sm', textMuted)}><Maximize2 size={14} aria-hidden="true" /> Full screen</Link>
      </div>

      <div ref={scroller} className="h-[52vh] min-h-[280px] overflow-y-auto px-3 py-3 flex flex-col gap-2" aria-live="polite">
        {!messages && <Skeleton rows={3} />}
        {messages && messages.length === 0 && <p className={cx('m-auto text-center font-body text-body-sm', textMuted)}>No messages yet. Say hi to the group 👋</p>}
        {messages?.map((m) => {
          const day = dayLabel(m.createdAt);
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} className="contents">
              {showDay && <p className={cx('self-center my-1 px-2.5 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low font-label text-[11px]', textMuted)}>{day}</p>}
              <div className={cx('max-w-[85%] flex gap-2', m.mine ? 'self-end flex-row-reverse' : 'self-start')}>
                {!m.mine && <Avatar user={m.sender} size="w-7 h-7" className="mt-4" />}
                <div className={cx('flex flex-col min-w-0', m.mine ? 'items-end' : 'items-start')}>
                  {!m.mine && <span className={cx('font-label text-label-sm px-1', textMuted)}>{m.sender.name}</span>}
                  <p className={cx('px-3.5 py-2 rounded-xl font-body text-body-md whitespace-pre-wrap break-words', m.mine ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary rounded-br-sm' : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface rounded-bl-sm')}>{m.text}</p>
                  <span className={cx('font-mono text-[11px] px-1', textMuted)}>{fmtTime(m.createdAt)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={send} className="flex gap-2 p-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant">
        <label htmlFor="groupChatInput" className="sr-only">Message the group</label>
        <input id="groupChatInput" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Message the group…" className={cx(input, '!rounded-full flex-1')} autoComplete="off" />
        <button type="submit" disabled={sending || !text.trim()} aria-label="Send" className={cx(btnPrimary, 'w-11 h-11 !p-0 inline-flex items-center justify-center shrink-0')}><Send size={18} aria-hidden="true" /></button>
      </form>
    </div>
  );
}
