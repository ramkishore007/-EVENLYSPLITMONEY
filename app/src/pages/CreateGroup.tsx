import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { Groups, Users, errMsg } from '../services/api';
import { useUser } from '../context/AuthContext';
import type { Contact } from '../types/api';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import { useRealtime } from '../context/RealtimeContext';
import { Field, Input } from '../components/Form';
import InviteCard from '../components/InviteCard';
import ContactPicker, { type PickedContact } from '../components/ContactPicker';
import { BookUser } from 'lucide-react';
import { GROUP_TYPES } from '../utils/constants';
import { btnPrimary, btnSecondary, card, chipActive, chipIdle, cx, label, pageMain, textError, textMain, textMuted } from '../styles/ui';

/** TASK VIEW 7: Create Group – name validation, type, members (by phone or from your contacts), invite link & WhatsApp share */
export default function CreateGroup() {
  const navigate = useNavigate();
  const user = useUser();
  const { t } = useSettings();
  const toast = useToast();
  const { bump } = useRealtime();
  usePageMeta(t('Create Group'), 'Trips, flats, dinners & more');

  const [name, setName] = useState('');
  const [type, setType] = useState('Trip');
  const [nameError, setNameError] = useState('');
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [memberError, setMemberError] = useState('');
  const [invitees, setInvitees] = useState<{ name: string; phone: string; include: boolean; onEvenly?: boolean }[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; inviteCode: string; inviteLink: string } | null>(null);

  useEffect(() => {
    Users.contacts().then((r) => setContacts(r.contacts)).catch(() => {});
  }, []);

  const validName = (v = name) => {
    const ok = v.trim().length >= 2;
    setNameError(ok ? '' : 'Please enter a group name (at least 2 characters).');
    return ok;
  };

  /** A person you already share a group with is ticked in "From your other groups" rather than listed twice */
  const knownContact = (digits: string, userId?: string) => contacts.find((c) => c.id === userId || (!!c.phone && c.phone.replace(/\D/g, '').endsWith(digits)));

  const addMember = () => {
    setMemberError('');
    const digits = mPhone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) return setMemberError('Enter a valid 10-digit mobile number');
    if (user.phone && user.phone.endsWith(digits)) return setMemberError("That's your own number");
    if (invitees.some((x) => x.phone === digits)) return setMemberError('Already added');
    const known = knownContact(digits);
    if (known) { setPicked({ ...picked, [known.id]: true }); setMName(''); setMPhone(''); return undefined; }
    setInvitees([...invitees, { name: mName.trim(), phone: digits, include: true }]);
    setMName('');
    setMPhone('');
    return undefined;
  };

  /** Merge people picked from the phone book (WhatsApp-style) into the member list */
  const addPicked = (chosen: PickedContact[]) => {
    const next = [...invitees];
    const ticks = { ...picked };
    chosen.forEach((p) => {
      const digits = p.phone.replace(/^\+91/, '');
      if (user.phone && user.phone.endsWith(digits)) return;
      const known = knownContact(digits, p.user?.id);
      if (known) { ticks[known.id] = true; return; }
      const existing = next.find((x) => x.phone === digits);
      if (existing) existing.include = true;
      else next.push({ name: p.user?.name || p.name, phone: digits, include: true, onEvenly: !!p.user });
    });
    setInvitees(next);
    setPicked(ticks);
    setPickerOpen(false);
  };

  const create = async () => {
    if (!validName()) return;
    setBusy(true);
    try {
      const r = await Groups.create({
        name: name.trim(),
        type,
        members: invitees.filter((x) => x.include).map((x) => ({ name: x.name || undefined, phone: x.phone })),
        memberIds: Object.keys(picked).filter((k) => picked[k]),
      });
      setCreated(r.group);
      bump();
      toast(`Created "${r.group.name}"!`);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <main className={pageMain}>
        <div className={cx(card, 'p-6 text-center flex flex-col items-center gap-2')}>
          <CheckCircle2 size={36} className="text-success" aria-hidden="true" />
          <h2 className={cx('font-headline text-headline-md', textMain)}>{created.name} is ready</h2>
          <p className={cx('font-body text-body-sm', textMuted)}>Members you added get a notification. Share the invite link with anyone else.</p>
        </div>
        <InviteCard group={created} />
        <button type="button" onClick={() => navigate(`/groups/${created.id}`, { replace: true })} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>Open Group</button>
      </main>
    );
  }

  const rowCls = 'min-h-[44px] py-2 flex items-center justify-between gap-2';
  return (
    <main className={pageMain}>
      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <Field label="Group name *" htmlFor="cgName" error={nameError}>
          <Input id="cgName" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); if (nameError) validName(e.target.value); }} onBlur={() => name && validName()} placeholder="e.g., Goa Trip" invalid={!!nameError} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className={label}>Group Type</span>
          <div className="flex flex-wrap gap-2">
            {GROUP_TYPES.map((g) => (
              <button key={g} type="button" aria-pressed={type === g} onClick={() => setType(g)} className={cx(type === g ? chipActive : chipIdle, 'px-4')}>{g}</button>
            ))}
          </div>
        </div>
      </div>

      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <div className="flex items-center justify-between gap-2">
          <span className={label}>Members</span>
          <button type="button" onClick={() => setPickerOpen(true)} className={cx(btnPrimary, 'px-4 py-2 text-label-md inline-flex items-center gap-2')}><BookUser size={16} aria-hidden="true" /> Add from contacts</button>
        </div>
        <span className={label}>Or add by name and phone</span>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input aria-label="Member name" value={mName} onChange={(e) => setMName(e.target.value)} placeholder="e.g., Kavya Nair" className="sm:flex-1" />
          <div className="flex gap-2 sm:flex-1">
            <Input aria-label="Member phone" type="tel" inputMode="numeric" value={mPhone} onChange={(e) => setMPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addMember()} placeholder="98765 43210" className="font-mono" invalid={!!memberError} />
            <button type="button" onClick={addMember} className={cx(btnSecondary, 'px-4 py-2 text-label-md')}>Add</button>
          </div>
        </div>
        {memberError && <p role="alert" className={cx('font-body text-body-sm', textError)}>{memberError}</p>}
        <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          <label className={rowCls}><span className={cx('font-body text-body-md', textMain)}>{user.name} (You · host)</span><input type="checkbox" checked disabled className="w-5 h-5 rounded text-light-primary" /></label>
          {invitees.map((x, i) => (
            <label key={x.phone} className={rowCls}>
              <span className="min-w-0">
                <span className={cx('block font-body text-body-md truncate', textMain)}>{x.name || 'Invitee'} · +91 {x.phone.slice(0, 5)} {x.phone.slice(5)}</span>
                <span className={cx('block font-label text-label-sm', x.onEvenly ? 'text-success' : textMuted)}>{x.onEvenly ? 'On EVENLY' : 'Will be invited – joins when they sign up'}</span>
              </span>
              <input type="checkbox" checked={x.include} onChange={() => setInvitees(invitees.map((y, j) => (j === i ? { ...y, include: !y.include } : y)))} className="w-5 h-5 rounded text-light-primary" />
            </label>
          ))}
        </div>
        {contacts.length > 0 && (
          <>
            <span className={cx(label, 'pt-1')}>From your other groups</span>
            <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {contacts.map((c) => (
                <label key={c.id} className={rowCls}>
                  <span className={cx('font-body text-body-md', textMain)}>{c.name}{c.phone ? ` · ${c.phone}` : ''}</span>
                  <input type="checkbox" checked={!!picked[c.id]} onChange={() => setPicked({ ...picked, [c.id]: !picked[c.id] })} className="w-5 h-5 rounded text-light-primary" />
                </label>
              ))}
            </div>
          </>
        )}
      </div>

      <div className={cx(card, 'p-4 flex flex-col gap-1')}>
        <span className={label}>Invite Link &amp; Code</span>
        <p className={cx('font-body text-body-sm', textMuted)}>A unique invite link and code are generated when you create the group – you can then copy it or share it on WhatsApp.</p>
      </div>

      <ContactPicker
        open={pickerOpen}
        title="Add from contacts"
        excludePhones={[
          ...invitees.filter((x) => x.include).map((x) => `+91${x.phone}`),
          ...contacts.filter((c) => picked[c.id] && c.phone).map((c) => `+91${c.phone!.replace(/\D/g, '').slice(-10)}`),
        ]}
        onClose={() => setPickerOpen(false)}
        onConfirm={addPicked}
      />

      <button type="button" disabled={busy} onClick={create} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>{busy ? 'Creating…' : t('Create Group')}</button>
    </main>
  );
}
