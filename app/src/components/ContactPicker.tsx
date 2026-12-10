import { useEffect, useMemo, useState } from 'react';
import { BookUser, Check, Search, UserPlus, X } from 'lucide-react';
import { Users } from '../services/api';
import { errMsg } from '../services/http';
import { ContactsPermissionError, contactsMode, readContacts, type DeviceContact } from '../services/contacts';
import { formatPhone, normalizeIndianPhone } from '../utils/phone';
import { btnPrimary, btnSecondary, btnSoft, cx, iconBtn, input, textError, textMain, textMuted } from '../styles/ui';
import Avatar from './Avatar';
import { Spinner } from './StateViews';
import type { PublicUser } from '../types/api';

export interface PickedContact { name: string; phone: string; user?: PublicUser | null }

interface Props {
  open: boolean;
  title?: string;
  /** E.164 numbers that are already in the group (shown as "Added") */
  excludePhones?: string[];
  confirmLabel?: (n: number) => string;
  onClose: () => void;
  onConfirm: (picked: PickedContact[]) => void | Promise<void>;
}

/**
 * WhatsApp-style contact picker. Shows who is already on EVENLY (looked up by phone number),
 * supports search and multi-select, and always allows typing a number manually.
 */
export default function ContactPicker({ open, title = 'Add people', excludePhones = [], confirmLabel, onClose, onConfirm }: Props) {
  const mode = contactsMode();
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [onEvenly, setOnEvenly] = useState<Map<string, PublicUser>>(new Map());
  const [selected, setSelected] = useState<Map<string, PickedContact>>(new Map());
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mError, setMError] = useState('');
  const [saving, setSaving] = useState(false);
  const excluded = useMemo(() => new Set(excludePhones), [excludePhones]);

  const lookup = async (list: DeviceContact[]) => {
    const phones = list.map((c) => c.phone).filter((p) => !onEvenly.has(p));
    const found = new Map(onEvenly);
    for (let i = 0; i < phones.length; i += 1000) {
      // eslint-disable-next-line no-await-in-loop
      const r = await Users.lookup(phones.slice(i, i + 1000));
      r.matches.forEach((m) => found.set(m.phone, m.user));
    }
    setOnEvenly(found);
    return found;
  };

  const loadDeviceContacts = async (preselect: boolean) => {
    setLoading(true);
    setError('');
    try {
      const list = await readContacts();
      const merged = [...contacts, ...list.filter((c) => !contacts.some((x) => x.phone === c.phone))];
      setContacts(merged);
      const found = await lookup(list);
      if (preselect) {
        const next = new Map(selected);
        list.filter((c) => !excluded.has(c.phone)).forEach((c) => next.set(c.phone, { name: c.name, phone: c.phone, user: found.get(c.phone) || null }));
        setSelected(next);
      }
    } catch (e) {
      setError(e instanceof ContactsPermissionError ? e.message : errMsg(e, 'Could not read contacts'));
    } finally {
      setLoading(false);
    }
  };

  // Native apps load the address book as soon as the picker opens
  useEffect(() => {
    if (!open) return;
    setSelected(new Map());
    setQuery('');
    if (mode === 'list' && contacts.length === 0) void loadDeviceContacts(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (c: DeviceContact) => {
    if (excluded.has(c.phone)) return;
    const next = new Map(selected);
    if (next.has(c.phone)) next.delete(c.phone);
    else next.set(c.phone, { name: c.name, phone: c.phone, user: onEvenly.get(c.phone) || null });
    setSelected(next);
  };

  const addManual = async () => {
    setMError('');
    const phone = normalizeIndianPhone(mPhone);
    if (!phone) { setMError('Enter a valid 10-digit mobile number'); return; }
    if (excluded.has(phone)) { setMError('Already in this group'); return; }
    const c: DeviceContact = { key: phone, name: mName.trim() || formatPhone(phone), phone };
    if (!contacts.some((x) => x.phone === phone)) setContacts([c, ...contacts]);
    let found = onEvenly;
    try { found = await lookup([c]); } catch { /* lookup is best-effort */ }
    setSelected(new Map(selected).set(phone, { name: c.name, phone, user: found.get(phone) || null }));
    setMName('');
    setMPhone('');
  };

  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const visible = contacts.filter((c) => !q || c.name.toLowerCase().includes(q) || (qDigits.length >= 3 && c.phone.includes(qDigits)));
  const registered = visible.filter((c) => onEvenly.has(c.phone));
  const others = visible.filter((c) => !onEvenly.has(c.phone));

  const confirm = async () => {
    setSaving(true);
    try {
      await onConfirm([...selected.values()]);
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const Row = ({ c }: { c: DeviceContact }) => {
    const user = onEvenly.get(c.phone);
    const isSel = selected.has(c.phone);
    const isIn = excluded.has(c.phone);
    return (
      <button type="button" onClick={() => toggle(c)} disabled={isIn} className="w-full min-h-[56px] flex items-center gap-3 py-2 text-left disabled:opacity-60">
        <Avatar user={user ? { ...user, name: user.name || c.name } : { name: c.name, id: c.phone }} size="w-10 h-10" />
        <span className="flex-1 min-w-0">
          <span className={cx('block font-body text-body-md truncate', textMain)}>{c.name}</span>
          <span className={cx('block font-mono text-body-sm', textMuted)}>{formatPhone(c.phone)}{user && user.name !== c.name ? ` · ${user.name} on EVENLY` : ''}</span>
        </span>
        {isIn ? (
          <span className={cx('font-label text-label-sm', textMuted)}>Added</span>
        ) : (
          <span className={cx('w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0', isSel ? 'bg-light-primary border-light-primary text-white dark:bg-dark-primary dark:border-dark-primary dark:text-dark-on-primary' : 'border-light-outline dark:border-dark-outline')}>
            {isSel && <Check size={14} aria-hidden="true" />}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-light-scrim/50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="cp-title">
      <div className="w-full sm:max-w-md h-[92vh] sm:h-[80vh] rounded-t-xl sm:rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant flex flex-col">
        <div className="flex items-center justify-between gap-2 p-4 pb-2">
          <div>
            <h2 id="cp-title" className={cx('font-headline text-headline-md', textMain)}>{title}</h2>
            <p className={cx('font-body text-body-sm', textMuted)}>{selected.size} selected</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={iconBtn}><X size={18} aria-hidden="true" /></button>
        </div>

        <div className="px-4 flex flex-col gap-2">
          {mode !== 'none' && (
            <div className="relative">
              <Search size={16} className={cx('absolute left-3.5 top-1/2 -translate-y-1/2', textMuted)} aria-hidden="true" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or number" aria-label="Search contacts" className={cx(input, '!rounded-full pl-10')} />
            </div>
          )}
          {mode === 'picker' && (
            <button type="button" onClick={() => void loadDeviceContacts(true)} disabled={loading} className={cx(btnSecondary, 'inline-flex items-center justify-center gap-2 py-2.5 text-label-md')}>
              <BookUser size={16} aria-hidden="true" /> Choose from phone contacts
            </button>
          )}
          {mode === 'none' && (
            <p className={cx('rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 font-body text-body-sm', textMuted)}>
              Your phone book is available in the EVENLY Android & iOS apps and in Chrome on Android. Here you can add people by number.
            </p>
          )}
          {error && <p role="alert" className={cx('font-body text-body-sm', textError)}>{error}</p>}
        </div>

        <div className="flex-1 overflow-y-auto px-4 mt-2">
          {loading && <div className={cx('flex items-center gap-2 py-6 justify-center font-body text-body-sm', textMuted)}><Spinner /> Reading contacts…</div>}
          {registered.length > 0 && (
            <>
              <h3 className="font-mono text-mono-md uppercase tracking-wide text-success pt-2">On EVENLY · {registered.length}</h3>
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">{registered.map((c) => <Row key={c.phone} c={c} />)}</div>
            </>
          )}
          {others.length > 0 && (
            <>
              <h3 className={cx('font-mono text-mono-md uppercase tracking-wide pt-3', textMuted)}>Invite to EVENLY · {others.length}</h3>
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">{others.map((c) => <Row key={c.phone} c={c} />)}</div>
            </>
          )}
          {!loading && contacts.length === 0 && mode !== 'none' && !error && (
            <p className={cx('text-center py-6 font-body text-body-sm', textMuted)}>{mode === 'picker' ? 'Tap “Choose from phone contacts”, or add a number below.' : 'No contacts with mobile numbers found.'}</p>
          )}
        </div>

        <div className="p-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex gap-2">
            <input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Name" aria-label="Name" className={cx(input, 'flex-1 min-w-0')} />
            <input value={mPhone} onChange={(e) => setMPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addManual()} placeholder="98765 43210" type="tel" inputMode="numeric" aria-label="Mobile number" className={cx(input, 'flex-1 min-w-0 font-mono')} />
            <button type="button" onClick={() => void addManual()} aria-label="Add number" className={cx(btnSoft, 'px-3 shrink-0')}><UserPlus size={18} aria-hidden="true" /></button>
          </div>
          {mError && <p role="alert" className={cx('font-body text-body-sm', textError)}>{mError}</p>}
          <button type="button" disabled={!selected.size || saving} onClick={() => void confirm()} className={cx(btnPrimary, 'w-full py-3 text-label-lg')}>
            {saving ? 'Adding…' : confirmLabel ? confirmLabel(selected.size) : `Add ${selected.size || ''} ${selected.size === 1 ? 'person' : 'people'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
