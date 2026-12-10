import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage } from '../types/api';
import { useParams } from 'react-router-dom';
import { Send } from 'lucide-react';
import { Chats, errMsg } from '../services/api';
import { useRealtime } from '../context/RealtimeContext';
import { useUser } from '../context/AuthContext';
import { usePageMeta } from '../context/PageContext';
import { useToast } from '../context/ToastContext';
import { ErrorState, PageLoader } from '../components/StateViews';
import { fmtTime } from '../utils/date';
import { btnPrimary, cx, input, textMuted } from '../styles/ui';

/** A conversation, live over Socket.IO (falls back to polling if the socket is down) */
export default function ChatRoom() {
  const { id = '' } = useParams();
  const { socket } = useRealtime();
  const user = useUser();
  const toast = useToast();
  const [chat, setChat] = useState<{ id: string; type: 'group' | 'direct'; title: string } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  usePageMeta(chat ? chat.title : 'Chat', chat ? (chat.type === 'group' ? 'Group chat' : 'Direct message') : '');

  const load = () => Chats.messages(id).then((r) => { setChat(r.chat); setMessages(r.messages); }).catch((e) => setError(errMsg(e)));

  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!socket) {
      const t = setInterval(load, 8000);
      return () => clearInterval(t);
    }
    socket.emit('chat:join', id);
    const onMsg = (m: ChatMessage) => {
      if (m.chatId !== id) return;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, { ...m, mine: m.sender && m.sender.id === user.id }]));
    };
    socket.on('chat:message', onMsg);
    return () => {
      socket.off('chat:message', onMsg);
      socket.emit('chat:leave', id);
    };
  }, [socket, id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (endRef.current) endRef.current.scrollIntoView({ block: 'end' }); }, [messages.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const r = await Chats.send(id, text.trim());
      setMessages((list) => (list.some((x) => x.id === r.message.id) ? list.map((x) => (x.id === r.message.id ? { ...x, mine: true } : x)) : [...list, r.message]));
      setText('');
    } catch (err) {
      toast(errMsg(err));
    } finally {
      setSending(false);
    }
  };

  if (error) return <main className="flex-1 px-page-margin pt-4"><ErrorState title="Chat not available" message={error} /></main>;
  if (!chat) return <PageLoader />;

  return (
    <main className="flex-1 flex flex-col px-page-margin pt-4 pb-3 gap-3">
      <div className="flex-1 flex flex-col gap-2">
        {messages.length === 0 && <p className={cx('text-center font-body text-body-sm py-8', textMuted)}>No messages yet. Start the conversation!</p>}
        {messages.map((m) => (
          <div key={m.id} className={cx('max-w-[80%] flex flex-col', m.mine ? 'self-end items-end' : 'self-start items-start')}>
            {!m.mine && chat.type === 'group' && <span className={cx('font-label text-label-sm px-1', textMuted)}>{m.sender.name}</span>}
            <p className={cx('px-3.5 py-2 rounded-xl font-body text-body-md whitespace-pre-wrap break-words', m.mine ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary rounded-br-sm' : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface rounded-bl-sm')}>{m.text}</p>
            <span className={cx('font-mono text-[11px] px-1', textMuted)}>{fmtTime(m.createdAt)}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={send} className="sticky bottom-[64px] flex gap-2 bg-light-surface dark:bg-dark-surface py-2">
        <label htmlFor="chatInput" className="sr-only">Message</label>
        <input id="chatInput" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Type a message…" className={cx(input, '!rounded-full flex-1')} autoComplete="off" />
        <button type="submit" disabled={sending || !text.trim()} aria-label="Send" className={cx(btnPrimary, 'w-11 h-11 !p-0 inline-flex items-center justify-center shrink-0')}><Send size={18} aria-hidden="true" /></button>
      </form>
    </main>
  );
}
