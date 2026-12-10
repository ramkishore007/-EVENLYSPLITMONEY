import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Notifications, socketOrigin, tokenStore } from '../services/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const RealtimeContext = createContext(null);

/**
 * Socket.IO connection + unread notification count.
 * `version` increments whenever something changes server-side (a notification arrives),
 * and data hooks include it in their deps so screens refresh live.
 */
export function RealtimeProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const [version, setVersion] = useState(0);
  const socketRef = useRef(null);
  const [socket, setSocket] = useState(null);

  const refreshUnread = useCallback(() => {
    Notifications.list().then((r) => setUnread(r.unread)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return undefined;
    }
    refreshUnread();
    const s = io(socketOrigin(), { auth: { token: tokenStore.get() }, transports: ['websocket', 'polling'] });
    socketRef.current = s;
    setSocket(s);
    s.on('notification', (n) => {
      setUnread((u) => u + 1);
      setVersion((v) => v + 1);
      if (n.type !== 'chat_message') toast(n.title);
    });
    return () => {
      s.disconnect();
      socketRef.current = null;
      setSocket(null);
    };
  }, [user && user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo(() => ({ socket, unread, setUnread, refreshUnread, version, bump }), [socket, unread, refreshUnread, version, bump]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = () => useContext(RealtimeContext);
