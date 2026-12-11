import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, MessageCircle } from 'lucide-react';
import type { Member, MemberProfile } from '../../types/api';
import { Chats, Groups, errMsg } from '../../services/api';
import { copyText } from '../../services/platform';
import { useToast } from '../../context/ToastContext';
import Avatar from '../Avatar';
import Modal from '../Modal';
import { Skeleton } from '../StateViews';
import { inr } from '../../utils/money';
import { fmtDate } from '../../utils/date';
import { badge, btnOutline, btnPrimary, cx, textMain, textMuted } from '../../styles/ui';

/** Opens when a member's picture is tapped: photo, name, EVENLY ID, UPI ID (copy), balance with you. */
export default function MemberSheet({ groupId, member, onClose, onPay, onRemind }: {
  groupId: string;
  member: Member | null;
  onClose: () => void;
  onPay: (to: Member, amountPaise: number) => void;
  onRemind: () => void;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setProfile(null);
    setError('');
    if (!member) return;
    let alive = true;
    Groups.member(groupId, member.id).then((r) => { if (alive) setProfile(r.profile); }).catch((e) => { if (alive) setError(errMsg(e)); });
    return () => { alive = false; };
  }, [groupId, member]);

  if (!member) return null;
  const invited = member.status === 'invited';

  const message = async () => {
    try {
      const r = await Chats.direct(member.id);
      navigate(`/chats/${r.chat.id}`);
    } catch (e) {
      toast(errMsg(e));
    }
  };

  return (
    <Modal open onClose={onClose}>
      <div className="flex flex-col items-center text-center gap-1.5">
        <Avatar user={profile ?? member} size="w-24 h-24" className="text-headline-md" />
        <h2 id="modal-title" className={cx('font-headline text-headline-md mt-1', textMain)}>{member.name}{member.isYou ? ' (you)' : ''}</h2>
        <div className="flex flex-wrap justify-center gap-1.5">
          {member.role === 'host' && <span className={badge.neutral}>Group host</span>}
          {invited && <span className={badge.pending}>Invited · not on EVENLY yet</span>}
        </div>
        {profile?.userCode && <p className={cx('font-mono text-body-sm', textMuted)}>{profile.userCode}</p>}
      </div>

      {error && <p className={cx('font-body text-body-sm text-center', textMuted)}>{error}</p>}
      {!profile && !error && <Skeleton rows={2} />}

      {profile && (
        <>
          <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5">
            <p className={cx('font-label text-label-sm uppercase tracking-wide', textMuted)}>UPI ID</p>
            {profile.upiId ? (
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className={cx('font-mono text-mono-md truncate', textMain)}>{profile.upiId}</span>
                <button type="button" onClick={async () => { if (await copyText(profile.upiId!)) toast(`Copied ${profile.upiId}`); }} className={cx(btnOutline, 'px-3 text-label-sm inline-flex items-center gap-1 shrink-0')}>
                  <Copy size={14} aria-hidden="true" /> Copy
                </button>
              </div>
            ) : (
              <p className={cx('mt-1 font-body text-body-sm', textMuted)}>{invited ? 'They can add one after they sign up.' : 'No UPI ID added yet. Pay them in cash and use “Mark as paid”.'}</p>
            )}
          </div>

          <dl className={cx('grid grid-cols-2 gap-2 font-body text-body-sm', textMuted)}>
            <div>{profile.joinedGroupAt && <><dt>In this group since</dt><dd className={textMain}>{fmtDate(profile.joinedGroupAt)}</dd></>}</div>
            <div className="text-right"><dt>Groups with you</dt><dd className={textMain}>{profile.sharedGroups}</dd></div>
          </dl>

          {!profile.isYou && profile.youOwePaise > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-light-error/40 dark:border-dark-error/40 p-3">
              <span className={cx('font-body text-body-md', textMain)}>You owe <b className="tabular-nums">{inr(profile.youOwePaise, { decimals: true })}</b></span>
              <button type="button" onClick={() => onPay(member, profile.youOwePaise)} className={cx(btnPrimary, 'px-5 text-label-md')}>Pay</button>
            </div>
          )}
          {!profile.isYou && profile.owesYouPaise > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-success/40 p-3">
              <span className={cx('font-body text-body-md', textMain)}>Owes you <b className="tabular-nums text-success">{inr(profile.owesYouPaise, { decimals: true })}</b></span>
              <button type="button" onClick={onRemind} className={cx(btnOutline, 'px-4 text-label-md')}>Remind</button>
            </div>
          )}
          {!profile.isYou && !profile.youOwePaise && !profile.owesYouPaise && (
            <p className={cx('font-body text-body-sm text-center', textMuted)}>You and {member.name.split(' ')[0]} are settled up in this group.</p>
          )}
          {!profile.isYou && !invited && (
            <button type="button" onClick={message} className={cx(btnOutline, 'w-full text-label-md inline-flex items-center justify-center gap-2')}>
              <MessageCircle size={16} aria-hidden="true" /> Message {member.name.split(' ')[0]}
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
