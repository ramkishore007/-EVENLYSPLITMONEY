import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BellRing, Trash2 } from 'lucide-react';
import { Prefs, Reminders as RemindersApi, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useUser } from '../context/AuthContext';
import type { NotificationPrefs, ReminderData } from '../types/api';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import { Field, Select } from '../components/Form';
import { isNative, openExternal } from '../services/platform';
import { EmptyState, ErrorState, PageLoader } from '../components/StateViews';
import { REMINDER_FREQUENCIES } from '../utils/constants';
import { inr } from '../utils/money';
import { fmtShort } from '../utils/date';
import { btnPrimary, btnSuccess, card, cx, label, pageMain, segActive, segIdle, textMain, textMuted } from '../styles/ui';

const FREQ_TEXT: Record<string, string> = { daily: 'daily', every_2_days: 'every 2 days', weekly: 'weekly', once: 'one-time' };

function buildPreview(tone: string, c: ReminderData['candidates'][number] | undefined, freq: string) {
  if (!c) return '';
  const amount = inr(c.amountPaise, { decimals: true });
  return tone === 'firm'
    ? `Hi ${c.debtor.name}, your ${amount} share for ${c.groupName} is overdue. Please settle via UPI today so we can close the group ledger.`
    : `Hey ${c.debtor.name}! Just a friendly reminder (${FREQ_TEXT[freq]}) about your ${amount} share for ${c.groupName}. Settle via UPI whenever convenient!`;
}

const PREF_ROWS: [keyof NotificationPrefs, string, string][] = [
  ['paymentReminders', 'Payment reminders', 'Reminders from members you owe'],
  ['paymentUpdates', 'Payment updates', 'Awaiting confirmation, confirmed, disputed'],
  ['expenseAdded', 'New expenses', 'When someone adds or edits an expense with you'],
  ['chatMessages', 'Chat messages', 'New messages in your chats'],
];

/** TASK VIEW 10: Smart Reminders – recipient, frequency, Friendly/Firm tone, live preview, WhatsApp, schedules */
export default function Reminders() {
  const [params] = useSearchParams();
  const user = useUser();
  const { t } = useSettings();
  const toast = useToast();
  usePageMeta(t('Smart Reminders'), 'Nudge friends, nicely');
  const { data, error, reload } = useAsync(() => RemindersApi.get(), []);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [key, setKey] = useState('');
  const [freq, setFreq] = useState('every_2_days');
  const [tone, setTone] = useState('friendly');
  const [busy, setBusy] = useState(false);

  useEffect(() => { Prefs.get().then((p) => setPrefs(p.notifications)).catch(() => {}); }, []);
  useEffect(() => {
    if (!data || key) return;
    const want = params.get('debtor') && `${params.get('debtor')}|${params.get('group')}`;
    const keys = data.candidates.map((c) => `${c.debtor.id}|${c.groupId}`);
    setKey(want && keys.includes(want) ? want : keys[0] || '');
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = useMemo(() => data?.candidates.find((c) => `${c.debtor.id}|${c.groupId}` === key), [data, key]);
  const preview = buildPreview(tone, current, freq);

  const body = () => ({ debtorId: current!.debtor.id, groupId: current!.groupId, frequency: freq, tone });

  const sendWhatsApp = async () => {
    // web: open the tab synchronously so the popup isn't blocked; native: hand off to WhatsApp
    const w = isNative ? null : window.open('', '_blank');
    setBusy(true);
    try {
      const r = await RemindersApi.sendNow(body());
      if (w) w.location.href = r.whatsappUrl;
      else openExternal(r.whatsappUrl);
      toast(`Reminder sent to ${current!.debtor.name} in EVENLY · opening WhatsApp…`);
    } catch (e) {
      if (w) w.close();
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const saveSchedule = async () => {
    setBusy(true);
    try {
      await RemindersApi.save(body());
      toast('Reminder preferences saved & scheduled!');
      reload();
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const removeSchedule = async (id: string) => {
    try {
      await RemindersApi.remove(id);
      toast('Reminder stopped');
      reload();
    } catch (e) {
      toast(errMsg(e));
    }
  };

  const setPref = async (k: keyof NotificationPrefs, v: boolean) => {
    if (prefs) setPrefs({ ...prefs, [k]: v });
    try {
      const p = await Prefs.update({ notifications: { [k]: v } });
      setPrefs(p.notifications);
    } catch (e) {
      toast(errMsg(e));
    }
  };

  if (error) return <main className={pageMain}><ErrorState message={error} onRetry={reload} /></main>;
  if (!data) return <PageLoader />;

  return (
    <main className={pageMain}>
      {data.candidates.length === 0 ? (
        <EmptyState icon={BellRing} title="No one owes you right now" body="When a member owes you money, you can remind them here or on WhatsApp." />
      ) : (
        <div className={cx(card, 'p-4 flex flex-col gap-4')}>
          <Field label="Recipient" htmlFor="remPerson">
            <Select id="remPerson" value={key} onChange={(e) => setKey(e.target.value)}>
              {data.candidates.map((c) => (
                <option key={`${c.debtor.id}|${c.groupId}`} value={`${c.debtor.id}|${c.groupId}`}>{c.debtor.name} · {inr(c.amountPaise, { decimals: true })} ({c.groupName})</option>
              ))}
            </Select>
          </Field>
          <Field label="Reminder Frequency" htmlFor="remFreq">
            <Select id="remFreq" value={freq} onChange={(e) => setFreq(e.target.value)}>
              {REMINDER_FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </Select>
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className={label}>Message Tone</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low" role="radiogroup">
              {[['friendly', 'Friendly'], ['firm', 'Firm']].map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={tone === k} onClick={() => setTone(k)} className={cx(tone === k ? segActive : segIdle, 'text-label-md')}>{l}</button>
              ))}
            </div>
          </div>
          <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-col gap-1">
            <span className={cx('font-label text-label-sm', textMuted)}>Message Preview</span>
            <p className={cx('font-body text-body-md', textMain)}>“{preview}”</p>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <button type="button" disabled={busy || !current} onClick={sendWhatsApp} className={cx(btnSuccess, 'w-full py-3 text-label-md')}>Send via WhatsApp</button>
            <button type="button" disabled={busy || !current} onClick={saveSchedule} className={cx(btnPrimary, 'w-full py-3 text-label-md')}>Save Reminder Schedule</button>
          </div>
          <p className={cx('font-body text-body-sm', textMuted)}>Scheduled reminders arrive in {current ? current.debtor.name : 'their'}'s EVENLY notifications and stop automatically once they've paid.</p>
        </div>
      )}

      {data.schedules.length > 0 && (
        <div className={cx(card, 'p-4 flex flex-col gap-2')}>
          <h2 className={cx('font-title text-title-md', textMain)}>Active schedules</h2>
          {data.schedules.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 py-1">
              <div>
                <p className={cx('font-body text-body-md', textMain)}>{s.debtor.name} · {s.groupName}</p>
                <p className={cx('font-body text-body-sm', textMuted)}>{s.frequencyLabel} · {s.tone}{s.lastSentAt ? ` · last sent ${fmtShort(s.lastSentAt)}` : ' · first one goes out shortly'}</p>
              </div>
              <button type="button" onClick={() => removeSchedule(s.id)} aria-label={`Stop reminders to ${s.debtor.name}`} className="w-11 h-11 rounded-full flex items-center justify-center text-light-error dark:text-dark-error hover:bg-light-error-container/50"><Trash2 size={18} /></button>
            </div>
          ))}
        </div>
      )}

      {prefs && (
        <div className={cx(card, 'p-4 flex flex-col gap-1')}>
          <h2 className={cx('font-title text-title-md pb-1', textMain)}>Notification preferences · {user.name.split(' ')[0]}</h2>
          {PREF_ROWS.map(([k, l, d]) => (
            <label key={k} className="min-h-[44px] flex items-center justify-between gap-3 cursor-pointer py-1">
              <span><span className={cx('block font-body text-body-md', textMain)}>{l}</span><span className={cx('block font-body text-body-sm', textMuted)}>{d}</span></span>
              <input type="checkbox" checked={prefs[k] !== false} onChange={(e) => setPref(k, e.target.checked)} className="w-5 h-5 rounded text-light-primary" />
            </label>
          ))}
        </div>
      )}
    </main>
  );
}
