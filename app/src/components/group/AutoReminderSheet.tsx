import { useEffect, useState } from 'react';
import { BellRing, Minus, Plus, Send } from 'lucide-react';
import type { AutoReminderData, AutoReminderRule, AutoReminderTone, AutoReminderOverdue } from '../../types/api';
import { Groups, Reminders, errMsg } from '../../services/api';
import { openExternal } from '../../services/platform';
import { useToast } from '../../context/ToastContext';
import Modal from '../Modal';
import Avatar from '../Avatar';
import { Skeleton } from '../StateViews';
import { inr } from '../../utils/money';
import { fmtShort } from '../../utils/date';
import { btnOutline, btnPrimary, btnSoft, cx, segActive, segIdle, textError, textMain, textMuted } from '../../styles/ui';

const TONES: { value: AutoReminderTone; label: string; hint: string }[] = [
  { value: 'friendly', label: 'Friendly', hint: 'Warm and gentle, no pressure.' },
  { value: 'firm', label: 'Harsh', hint: 'Direct and firm: says how many days it is overdue. Never rude.' },
  { value: 'escalate', label: 'Friendly → Harsh', hint: 'Starts friendly, turns firm if they still haven’t paid.' },
];
const FREQS: { value: AutoReminderRule['frequency']; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'every_2_days', label: 'Every 2 days' },
  { value: 'weekly', label: 'Weekly' },
];

function Stepper({ id, value, min, max, onChange, unit }: { id: string; value: number; min: number; max: number; onChange: (n: number) => void; unit: string }) {
  return (
    <div className="flex items-center gap-2" id={id}>
      <button type="button" aria-label="Fewer" disabled={value <= min} onClick={() => onChange(value - 1)} className={cx(btnSoft, 'w-11 !p-0 inline-flex items-center justify-center')}><Minus size={16} aria-hidden="true" /></button>
      <span className={cx('min-w-[88px] text-center font-title text-title-md tabular-nums', textMain)} aria-live="polite">{value} {unit}{value === 1 ? '' : 's'}</span>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => onChange(value + 1)} className={cx(btnSoft, 'w-11 !p-0 inline-flex items-center justify-center')}><Plus size={16} aria-hidden="true" /></button>
    </div>
  );
}

/**
 * "If anyone hasn't paid me within N days, remind them automatically" — friendly or harsh.
 * The rule belongs to the person who is owed and applies to everyone who owes them in this group.
 * The server checks every 15 minutes (never 9 pm – 9 am) and stops as soon as they pay or a
 * payment is waiting for confirmation. "Remind now" sends one immediately.
 */
export default function AutoReminderSheet({ groupId, open, onClose }: { groupId: string; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [data, setData] = useState<AutoReminderData | null>(null);
  const [rule, setRule] = useState<AutoReminderRule | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    Groups.autoReminder(groupId).then((d) => { setData(d); setRule(d.rule); }).catch((e) => setError(errMsg(e)));
  }, [open, groupId]);

  if (!open) return null;
  const set = (patch: Partial<AutoReminderRule>) => setRule((r) => (r ? { ...r, ...patch } : r));

  const save = async () => {
    if (!rule) return;
    setSaving(true);
    try {
      const r = await Groups.saveAutoReminder(groupId, rule);
      setData((d) => (d ? { ...d, rule: r.rule, overdue: r.overdue } : r));
      toast(rule.enabled ? `Auto-reminders on: after ${rule.afterDays} day${rule.afterDays === 1 ? '' : 's'}` : 'Auto-reminders off');
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const remindNow = async (o: AutoReminderOverdue, tone: 'friendly' | 'firm') => {
    setSending(`${o.debtor.id}-${tone}`);
    try {
      const r = await Reminders.sendNow({ debtorId: o.debtor.id, groupId, frequency: rule?.frequency || 'every_2_days', tone });
      toast(`Reminder sent to ${o.debtor.name.split(' ')[0]} in the app`);
      if (window.confirm('Also send it on WhatsApp?')) openExternal(r.whatsappUrl);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setSending('');
    }
  };

  const preview = data?.previews && rule ? (rule.tone === 'firm' ? data.previews.firm : data.previews.friendly) : null;

  return (
    <Modal open onClose={onClose} title="Auto-remind people who owe you">
      {error && <p role="alert" className={cx('font-body text-body-sm', textError)}>{error}</p>}
      {!rule && !error && <Skeleton rows={3} />}
      {rule && (
        <>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span>
              <span className={cx('block font-title text-title-md', textMain)}>Automatic reminders</span>
              <span className={cx('block font-body text-body-sm', textMuted)}>For everyone who owes you in this group</span>
            </span>
            <input type="checkbox" role="switch" checked={rule.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="w-12 h-7 accent-light-primary dark:accent-dark-primary" />
          </label>

          <fieldset disabled={!rule.enabled} className={cx('flex flex-col gap-4', !rule.enabled && 'opacity-50')}>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="arDays" className={cx('font-label text-label-md', textMuted)}>Remind if not paid within</label>
              <Stepper id="arDays" value={rule.afterDays} min={1} max={60} unit="day" onChange={(n) => set({ afterDays: n })} />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className={cx('font-label text-label-md', textMuted)}>Message style</span>
              <div className="grid grid-cols-3 gap-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low p-1" role="radiogroup" aria-label="Message style">
                {TONES.map((t) => (
                  <button key={t.value} type="button" role="radio" aria-checked={rule.tone === t.value} onClick={() => set({ tone: t.value })} className={cx(rule.tone === t.value ? segActive : segIdle, 'px-1')}>{t.label}</button>
                ))}
              </div>
              <p className={cx('font-body text-body-sm', textMuted)}>{TONES.find((t) => t.value === rule.tone)?.hint}</p>
              {rule.tone === 'escalate' && (
                <div className="flex items-center justify-between gap-2">
                  <span className={cx('font-body text-body-sm', textMain)}>Switch to harsh after</span>
                  <Stepper id="arEsc" value={rule.escalateAfter} min={1} max={Math.max(1, rule.maxReminders - 1)} unit="reminder" onChange={(n) => set({ escalateAfter: n })} />
                </div>
              )}
            </div>

            {preview && (
              <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low p-3">
                <p className={cx('font-label text-label-sm uppercase tracking-wide', textMuted)}>Preview{rule.tone === 'escalate' ? ' (first reminders)' : ''}</p>
                <p className={cx('mt-1 font-title text-title-md', textMain)}>{preview.title}</p>
                <p className={cx('font-body text-body-sm', textMain)}>{preview.body}</p>
                {rule.tone === 'escalate' && data?.previews && <p className={cx('mt-2 font-body text-body-sm italic', textMuted)}>Later: {data.previews.firm.body}</p>}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className={cx('font-label text-label-md', textMuted)}>If they still haven't paid, repeat</span>
              <div className="grid grid-cols-3 gap-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low p-1">
                {FREQS.map((f) => (
                  <button key={f.value} type="button" aria-pressed={rule.frequency === f.value} onClick={() => set({ frequency: f.value })} className={rule.frequency === f.value ? segActive : segIdle}>{f.label}</button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="arMax" className={cx('font-label text-label-md', textMuted)}>Stop after</label>
              <Stepper id="arMax" value={rule.maxReminders} min={1} max={20} unit="reminder" onChange={(n) => set({ maxReminders: n, escalateAfter: Math.min(rule.escalateAfter, Math.max(1, n - 1)) })} />
            </div>
            <p className={cx('-mt-2 font-body text-body-sm', textMuted)}>Sent as an app notification between 9 am and 9 pm. Reminders stop as soon as they pay or while a payment waits for your confirmation.</p>
          </fieldset>

          <button type="button" disabled={saving} onClick={save} className={cx(btnPrimary, 'w-full text-label-lg')}>{saving ? 'Saving…' : 'Save'}</button>

          <div className="flex flex-col gap-2 pt-1 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <h3 className={cx('pt-3 font-title text-title-md inline-flex items-center gap-2', textMain)}><BellRing size={18} aria-hidden="true" /> Who owes you here</h3>
            {data && data.overdue.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>Nobody owes you anything in this group right now.</p>}
            {data?.overdue.map((o) => (
              <div key={o.debtor.id} className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={cx('font-body text-body-md flex items-center gap-2 min-w-0', textMain)}><Avatar user={o.debtor} size="w-8 h-8" /><span className="truncate">{o.debtor.name}</span></span>
                  <span className="font-mono text-body-md tabular-nums text-success">{inr(o.amountPaise, { decimals: true })}</span>
                </div>
                <p className={cx('font-body text-body-sm', textMuted)}>
                  Unpaid {o.daysUnpaid} day{o.daysUnpaid === 1 ? '' : 's'} · {o.remindersSent} auto-reminder{o.remindersSent === 1 ? '' : 's'} sent
                  {o.awaitingConfirmationPaise > 0 ? ` · ${inr(o.awaitingConfirmationPaise)} waiting for your confirmation` : ''}
                  {data.rule.enabled && o.nextReminderAt && o.awaitingConfirmationPaise < o.amountPaise ? ` · next ${fmtShort(o.nextReminderAt)}` : ''}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={!!sending} onClick={() => remindNow(o, 'friendly')} className={cx(btnOutline, 'text-label-sm inline-flex items-center justify-center gap-1')}><Send size={14} aria-hidden="true" /> {sending === `${o.debtor.id}-friendly` ? 'Sending…' : 'Friendly now'}</button>
                  <button type="button" disabled={!!sending} onClick={() => remindNow(o, 'firm')} className={cx(btnOutline, 'text-label-sm inline-flex items-center justify-center gap-1')}><Send size={14} aria-hidden="true" /> {sending === `${o.debtor.id}-firm` ? 'Sending…' : 'Harsh now'}</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
