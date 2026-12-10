import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Users as UsersIcon } from 'lucide-react';
import { Groups, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { usePageMeta } from '../context/PageContext';
import { useToast } from '../context/ToastContext';
import { useRealtime } from '../context/RealtimeContext';
import { ErrorState, PageLoader } from '../components/StateViews';
import { btnPrimary, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

/** Invite link landing page: /join/:code */
export default function JoinGroup() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { bump } = useRealtime();
  usePageMeta('Join group', code.toUpperCase());
  const { data, loading, error } = useAsync(() => Groups.invite(code), [code], { live: false });
  const [busy, setBusy] = useState(false);

  const join = async () => {
    setBusy(true);
    try {
      const r = await Groups.join(code);
      toast(`Joined ${r.group.name}`);
      bump();
      navigate(`/groups/${r.group.id}`, { replace: true });
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <main className={pageMain}><ErrorState title="Invite not valid" message={error} /></main>;
  if (loading || !data) return <PageLoader />;
  const g = data.group;
  return (
    <main className={pageMain}>
      <div className={cx(card, 'p-6 text-center flex flex-col items-center gap-3')}>
        <div className="w-14 h-14 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center"><UsersIcon size={26} aria-hidden="true" /></div>
        <h2 className={cx('font-headline text-headline-md', textMain)}>{g.name}</h2>
        <p className={cx('font-body text-body-sm', textMuted)}>{g.type} · {g.memberCount} members{g.hostName ? ` · hosted by ${g.hostName}` : ''}</p>
      </div>
      {data.alreadyMember ? (
        <button type="button" onClick={() => navigate(`/groups/${g.id}`, { replace: true })} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>You're already a member · Open group</button>
      ) : (
        <button type="button" disabled={busy} onClick={join} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>{busy ? 'Joining…' : 'Join group'}</button>
      )}
    </main>
  );
}
