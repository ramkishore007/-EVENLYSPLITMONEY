import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Notifications } from '../services/api';
import { session, socketOrigin } from '../services/http';
import { isDemo } from '../services/config';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface RealtimeValue {
  socket: Socket | null;
  unread: number;
  setUnread: (n: number) => void;
  version: number;
  bump: () => void;
}
const RealtimeContext = createContext<RealtimeValue>({ socket: null, unread: 0, setUnread: () => undefined, version: 0, bump: () => undefined });

/**
 * Socket.IO connection (real API) + unread notification count.
 * `version` increments when the server pushes a change; data hooks refetch on it.
 * In demo mode there is no server, so the unread count is refreshed on `bump()`.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const [version, setVersion] = useState(0);
  const [socket, setSocket] = useState<Socket | null>(null);

  const refreshUnread = useCallback(() => {
    Notifications.list().then((r) => setUnread(r.unread)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user) { setUnread(0); return undefined; }
    refreshUnread();
    if (isDemo()) return undefined;
    const s = io(socketOrigin(), { auth: { token: session.get() }, transports: ['websocket', 'polling'] });
    setSocket(s);
    s.on('notification', (n: { type: string; title: string }) => {
      setUnread((u) => u + 1);
      setVersion((v) => v + 1);
      if (n.type !== 'chat_message') toast(n.title);
    });
    return () => { s.disconnect(); setSocket(null); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const bump = useCallback(() => {
    setVersion((v) => v + 1);
    if (isDemo()) refreshUnread();
  }, [refreshUnread]);

  const value = useMemo(() => ({ socket, unread, setUnread, version, bump }), [socket, unread, version, bump]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = () => useContext(RealtimeContext);
