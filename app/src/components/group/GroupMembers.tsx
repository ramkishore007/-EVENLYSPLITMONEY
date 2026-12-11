import { useState } from 'react';
import { Crown, Pencil, Pin, PinOff, UserMinus, UserPlus } from 'lucide-react';
import type { GroupDetail, Member } from '../../types/api';
import { Groups, errMsg } from '../../services/api';
import { shareText } from '../../services/platform';
import { useToast } from '../../context/ToastContext';
import { useRealtime } from '../../context/RealtimeContext';
import Avatar from '../Avatar';
import InviteCard from '../InviteCard';
import Modal, { ConfirmDialog } from '../Modal';
import ContactPicker, { type PickedContact } from '../ContactPicker';
import { Field, Input } from '../Form';
import { badge, btnOutline, btnPrimary, btnSoft, card, cx, textError, textMain, textMuted } from '../../styles/ui';

/**
 * Members, invitations and group settings. Everyone can add people and share the invite;
 * only the host sees the host controls (rename, change photos, hand over host, remove members).
 */
export default function GroupMembers({ data, onChanged, onMemberTap, onTogglePin }: {
  data: GroupDetail;
  onChanged: () => void;
  onMemberTap: (m: Member) => void;
  onTogglePin: () => void;
}) {
  const g = data.group;
  const toast = useToast();
  const { bump } = useRealtime();
  const [addOpen, setAddOpen] = useState(false);
  const [invitePrompt, setInvitePrompt] = useState(0);
  const [rename, setRename] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'remove' | 'host'; member: Member } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const addPicked = async (picked: PickedContact[]) => {
    try {
      const r = await Groups.addMembersBulk(g.id, picked.map((p) => ({ name: p.name, phone: p.phone })));
      setAddOpen(false);
      toast(`Added ${r.added.length} ${r.added.length === 1 ? 'person' : 'people'}${r.already.length ? ` · ${r.already.length} already in the group` : ''}`);
      const invited = r.added.filter((a) => a.invited).length;
      if (invited) setInvitePrompt(invited);
      onChanged();
    } catch (e) {
      toast(errMsg(e));
    }
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      toast(ok);
      setConfirm(null);
      setRename(null);
      bump();
      onChanged();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className={cx(card, 'p-4 flex flex-col gap-2')} aria-label="Members">
        <div className="flex items-center justify-between">
          <h2 className={cx('font-title text-title-md', textMain)}>Members ({data.members.length})</h2>
          <button type="button" onClick={() => setAddOpen(true)} className={cx(btnSoft, 'px-3 py-1.5 text-label-sm inline-flex items-center gap-1')}><UserPlus size={14} aria-hidden="true" /> Add from contacts</button>
        </div>
        {data.members.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2 py-1.5 border-t first:border-t-0 border-light-outline-variant dark:border-dark-outline-variant">
            <button type="button" onClick={() => onMemberTap(m)} className="flex items-center gap-3 min-w-0 text-left min-h-[44px]">
              <Avatar user={m} size="w-10 h-10" className={m.status === 'invited' ? 'opacity-50' : ''} />
              <span className="min-w-0">
                <span className={cx('block font-body text-body-md truncate', textMain)}>{m.isYou ? `${m.name} (you)` : m.name}</span>
                <span className="flex gap-1 mt-0.5">
                  {m.role === 'host' && <span className={badge.neutral}>Host</span>}
                  {m.status === 'invited' && <span className={badge.pending}>Invited</span>}
                  {m.status !== 'invited' && m.hasUpi === false && <span className={cx('font-body text-body-sm', textMuted)}>No UPI ID</span>}
                </span>
              </span>
            </button>
            {g.isHost && !m.isYou && (
              <span className="flex gap-1 shrink-0">
                {m.status === 'active' && (
                  <button type="button" onClick={() => { setErr(''); setConfirm({ kind: 'host', member: m }); }} aria-label={`Make ${m.name} the host`} className={cx(btnOutline, 'w-11 !p-0 inline-flex items-center justify-center')}><Crown size={16} aria-hidden="true" /></button>
                )}
                <button type="button" onClick={() => { setErr(''); setConfirm({ kind: 'remove', member: m }); }} aria-label={`Remove ${m.name}`} className={cx(btnOutline, 'w-11 !p-0 inline-flex items-center justify-center')}><UserMinus size={16} aria-hidden="true" /></button>
              </span>
            )}
          </div>
        ))}
      </section>

      <InviteCard group={g} />

      <section className={cx(card, 'p-4 flex flex-col gap-2')} aria-label="Group settings">
        <h2 className={cx('font-title text-title-md', textMain)}>{g.isHost ? 'Host controls' : 'Group settings'}</h2>
        <button type="button" onClick={onTogglePin} aria-pressed={g.pinned} className={cx(btnOutline, 'w-full text-label-md inline-flex items-center justify-center gap-2')}>
          {g.pinned ? <><PinOff size={16} aria-hidden="true" /> Unpin group</> : <><Pin size={16} aria-hidden="true" /> Pin to the top of my groups</>}
        </button>
        {g.isHost ? (
          <>
            <button type="button" onClick={() => { setErr(''); setRename(g.name); }} className={cx(btnOutline, 'w-full text-label-md inline-flex items-center justify-center gap-2')}><Pencil size={16} aria-hidden="true" /> Rename group</button>
            <ul className={cx('font-body text-body-sm list-disc pl-5', textMuted)}>
              <li>Change the group photo or cover from the top of this page.</li>
              <li>Only you can edit or delete expenses in this group.</li>
              <li>Members can be removed once their balance is settled.</li>
              <li>Private expenses stay visible only to their participants and you.</li>
            </ul>
          </>
        ) : (
          <p className={cx('font-body text-body-sm', textMuted)}>Only the host can edit or delete expenses, rename the group and manage members.</p>
        )}
      </section>

      <ContactPicker open={addOpen} title={`Add to ${g.name}`} excludePhones={[]} onClose={() => setAddOpen(false)} onConfirm={addPicked} />
      <ConfirmDialog
        open={invitePrompt > 0}
        title="Invite them to EVENLY"
        body={`${invitePrompt} ${invitePrompt === 1 ? 'person isn’t' : 'people aren’t'} on EVENLY yet. They're in the group and will see it as soon as they sign up with their number. Send them the invite link?`}
        confirmLabel="Share invite"
        onCancel={() => setInvitePrompt(0)}
        onConfirm={() => { setInvitePrompt(0); void shareText({ title: `Join ${g.name} on EVENLY`, text: `I added you to "${g.name}" on EVENLY to split expenses. Join here:`, url: g.inviteLink }); }}
      />
      <ConfirmDialog
        open={confirm?.kind === 'remove'}
        danger
        busy={busy}
        title={`Remove ${confirm?.member.name ?? ''}?`}
        body="They'll lose access to this group and its chat. This only works once their balance is settled."
        confirmLabel="Remove"
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && void run(() => Groups.removeMember(g.id, confirm.member.id), `${confirm.member.name} removed`)}
      >
        {err && <p role="alert" className={cx('font-body text-body-sm', textError)}>{err}</p>}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.kind === 'host'}
        busy={busy}
        title={`Make ${confirm?.member.name ?? ''} the host?`}
        body="They'll be able to edit and delete expenses and manage members. You'll become a regular member."
        confirmLabel="Make host"
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && void run(() => Groups.transferHost(g.id, confirm.member.id), `${confirm.member.name} is now the host`)}
      >
        {err && <p role="alert" className={cx('font-body text-body-sm', textError)}>{err}</p>}
      </ConfirmDialog>
      <Modal open={rename !== null} onClose={() => setRename(null)} title="Rename group">
        <Field label="Group name" htmlFor="grpName" error={err}>
          <Input id="grpName" value={rename ?? ''} onChange={(e) => setRename(e.target.value)} maxLength={60} />
        </Field>
        <div className="flex gap-2">
          <button type="button" onClick={() => setRename(null)} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy || (rename ?? '').trim().length < 2} onClick={() => void run(() => Groups.update(g.id, { name: (rename ?? '').trim() }), 'Group renamed')} className={cx(btnPrimary, 'flex-1 text-label-md')}>Save</button>
        </div>
      </Modal>
    </div>
  );
}
