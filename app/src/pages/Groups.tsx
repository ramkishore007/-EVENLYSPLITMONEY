import { useNavigate } from 'react-router-dom';
import { RefreshCw, UserPlus, Users as UsersIcon } from 'lucide-react';
import { Groups as GroupsApi, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import GroupCard from '../components/GroupCard';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import type { GroupCard as GroupCardData } from '../types/api';
import { btnOutline, btnPrimary, btnSoft, cx, pageMainWide as pageMain } from '../styles/ui';

/** VIEW 2: Groups – real loading / empty / error states; pinned groups first (Feature 6) */
export default function Groups() {
  const navigate = useNavigate();
  const { t } = useSettings();
  const toast = useToast();
  const { data, loading, error, reload, refresh, setData } = useAsync(() => GroupsApi.list(), []);

  const togglePin = async (g: GroupCardData) => {
    if (!data) return;
    // optimistic: move it immediately, then re-sync with the server's order
    setData({ groups: data.groups.map((x) => (x.id === g.id ? { ...x, pinned: !g.pinned } : x)).sort((a, b) => Number(b.pinned) - Number(a.pinned)) });
    try {
      await GroupsApi.pin(g.id, !g.pinned);
      toast(g.pinned ? `Unpinned ${g.name}` : `Pinned ${g.name} to the top`);
    } catch (e) {
      toast(errMsg(e));
    }
    refresh();
  };

  return (
    <main className={pageMain}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => navigate('/groups/new')} className={cx(btnPrimary, 'flex-1 inline-flex items-center justify-center gap-2 py-3 text-label-lg')}>
          <UserPlus size={18} aria-hidden="true" /> {t('Create Group')}
        </button>
        <button type="button" onClick={reload} aria-label="Refresh groups" title="Refresh" className={cx(btnOutline, 'px-3 py-2 inline-flex items-center gap-1.5 text-label-sm')}>
          <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {loading && !data && <Skeleton rows={3} />}
      {error && <ErrorState title="Couldn't load your groups" message="Check your internet connection and try again." onRetry={reload} />}
      {data && data.groups.length === 0 && (
        <EmptyState icon={UsersIcon} title="No groups yet" body="Create a group for your trip, flatmates, or dinner club.">
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate('/groups/new')} className={cx(btnPrimary, 'px-5 py-2.5 text-label-md')}>{t('Create Group')}</button>
            <button type="button" onClick={() => navigate('/help')} className={cx(btnSoft, 'px-4 py-2.5 text-label-md')}>How it works</button>
          </div>
        </EmptyState>
      )}
      {data && data.groups.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.groups.map((g) => <GroupCard key={g.id} group={g} variant="list" onTogglePin={togglePin} />)}
        </div>
      )}
    </main>
  );
}
