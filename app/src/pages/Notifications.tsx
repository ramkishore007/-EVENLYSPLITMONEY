import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, ChevronRight } from 'lucide-react';
import { Notifications as NotificationsApi, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import { useRealtime } from '../context/RealtimeContext';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import { timeAgo } from '../utils/date';
import type { NotificationItem } from '../types/api';
import { btnSoft, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

/** Notifications inbox (header bell) + entry to Smart Reminders */
export default function Notifications() {
  const navigate = useNavigate();
  const { t } = useSettings();
  const toast = useToast();
  const { setUnread } = useRealtime();
  usePageMeta(t('Notifications'), 'Payments, expenses & reminders');
  const { data, loading, error, reload, refresh } = useAsync(() => NotificationsApi.list(), []);

  useEffect(() => { if (data) setUnread(data.unread); }, [data, setUnread]);

  const open = async (n: NotificationItem) => {
    if (!n.readAt) NotificationsApi.read(n.id).then(refresh).catch(() => {});
    if (n.link) navigate(n.link);
  };
  const readAll = async () => {
    try {
      await NotificationsApi.readAll();
      setUnread(0);
      refresh();
    } catch (e) {
      toast(errMsg(e));
    }
  };

  return (
    <main className={pageMain}>
      <button type="button" onClick={() => navigate('/reminders')} className="min-h-[44px] rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex items-center justify-between text-left">
        <span className={cx('font-title text-title-md inline-flex items-center gap-2', textMain)}><BellRing size={18} aria-hidden="true" /> {t('Smart Reminders')}</span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      {data && data.unread > 0 && <button type="button" onClick={readAll} className={cx(btnSoft, 'self-end px-4 text-label-sm')}>Mark all as read</button>}
      {loading && !data && <Skeleton rows={4} />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && data.items.length === 0 && <EmptyState icon={Bell} title="You're all caught up" body="Payment confirmations, new expenses and reminders will appear here." />}
      {data && data.items.map((n) => (
        <button key={n.id} type="button" onClick={() => open(n)} className={cx(card, 'p-4 flex gap-3 text-left', !n.readAt && 'border-l-4 !border-l-light-primary dark:!border-l-dark-primary')}>
          <div className="min-w-0 flex-1">
            <p className={cx('font-title text-title-md', textMain)}>{n.title}</p>
            {n.body && <p className={cx('font-body text-body-sm', textMuted)}>{n.body}</p>}
            <p className={cx('font-mono text-body-sm pt-1', textMuted)}>{timeAgo(n.createdAt)}</p>
          </div>
          {!n.readAt && <span className="w-2.5 h-2.5 rounded-full bg-light-error dark:bg-dark-error mt-1.5 shrink-0" aria-label="Unread" />}
        </button>
      ))}
    </main>
  );
}
