import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { Attachment, Expense, ExpenseInput, GroupCard, GroupDetail, Member, OcrResult, SplitMode } from '../types/api';
import { isNative, pickPhoto } from '../services/platform';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Lock, ScanLine } from 'lucide-react';
import { Expenses, Groups, Ocr, errCode, errMsg } from '../services/api';
import { useUser } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import { useRealtime } from '../context/RealtimeContext';
import { Field, Input, Select } from '../components/Form';
import NotesInput from '../components/NotesInput';
import AttachmentPicker from '../components/AttachmentPicker';
import { ConfirmDialog } from '../components/Modal';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../components/StateViews';
import { CATEGORIES } from '../utils/constants';
import { defaultValues, previewSplit } from '../utils/splits';
import { inr, paiseToInput, tryPaise } from '../utils/money';
import { todayISO, toISODate } from '../utils/date';
import { btnPrimary, card, cardVariant, cx, pageMain, segActive, segIdle, textError, textMain, textMuted } from '../styles/ui';

const MODES: [SplitMode, string][] = [['equal', 'Equal'], ['exact', 'Exact'], ['percent', 'Percent'], ['shares', 'Shares']];
const UNIT: Record<SplitMode, string> = { equal: '₹', exact: '₹', percent: '%', shares: 'x' };

/** TASK VIEW 6: Add / Edit Expense */
export default function AddExpense() {
  const { id: editId } = useParams();
  const isEdit = !!editId;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useUser();
  const { t } = useSettings();
  const toast = useToast();
  const { bump } = useRealtime();
  usePageMeta(isEdit ? 'Edit Expense' : t('Add Expense'), isEdit ? 'Host only · changes are audited' : 'Split fairly');

  const [groups, setGroups] = useState<GroupCard[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [groupId, setGroupId] = useState(params.get('group') || '');
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [original, setOriginal] = useState<Expense | null>(null);

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(user.id);
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [notes, setNotes] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [mode, setMode] = useState<SplitMode>('equal');
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [existing, setExisting] = useState<Attachment[]>([]);
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [source, setSource] = useState<'manual' | 'ocr'>('manual');

  const [ocrAvailable, setOcrAvailable] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [review, setReview] = useState<(OcrResult & { file: File }) | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const scanBtnRef = useRef<HTMLButtonElement>(null);

  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [needsCorrection, setNeedsCorrection] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const prefilled = useRef(false);

  // Load groups (and the expense when editing)
  useEffect(() => {
    Ocr.status().then((s) => setOcrAvailable(s.available)).catch(() => setOcrAvailable(false));
    (async () => {
      try {
        const g = await Groups.list();
        setGroups(g.groups);
        if (isEdit) {
          const { expense } = await Expenses.get(editId ?? '');
          setOriginal(expense);
          setGroupId(expense.groupId);
        } else if (!groupId && g.groups[0]) setGroupId(g.groups[0].id);
      } catch (e) {
        setLoadError(errMsg(e));
      }
    })();
    if (params.get('scan')) setTimeout(() => scanBtnRef.current && scanBtnRef.current.focus(), 300);
  }, [editId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load members of the selected group: Group → Paid By options + member checklist
  useEffect(() => {
    if (!groupId) return;
    setGroup(null);
    Groups.get(groupId)
      .then((g) => {
        setGroup(g);
        if (isEdit && original && !prefilled.current) {
          prefilled.current = true;
          setTitle(original.title);
          setAmount(paiseToInput(original.amountPaise));
          setPaidBy(original.paidBy.id);
          setDate(toISODate(original.date));
          setCategory(original.category);
          setNotes(original.notes);
          setIsPrivate(original.isPrivate);
          setMode(original.splitMode);
          setExisting(original.attachments);
          const sel: Record<string, boolean> = {};
          const val: Record<string, string> = {};
          g.members.forEach((m) => { sel[m.id] = false; });
          original.participants.forEach((p) => {
            sel[p.user.id] = true;
            if (original.splitMode === 'exact') val[p.user.id] = paiseToInput(p.amountPaise);
            else if (original.splitMode === 'percent') val[p.user.id] = Number(p.inputValue).toFixed(2);
            else if (original.splitMode === 'shares') val[p.user.id] = String(p.inputValue);
          });
          setSelected(sel);
          setValues(val);
        } else if (!isEdit) {
          const sel: Record<string, boolean> = {};
          g.members.forEach((m) => { sel[m.id] = true; });
          setSelected(sel);
          setPaidBy(g.members.some((m) => m.id === user.id) ? user.id : g.members[0].id);
          resetValues(mode, sel, tryPaise(amount) || 0, g.members);
        }
      })
      .catch((e) => setLoadError(errMsg(e)));
  }, [groupId, original]); // eslint-disable-line react-hooks/exhaustive-deps

  const members: Member[] = group ? group.members : [];
  const activeIds = members.filter((m) => selected[m.id]).map((m) => m.id);
  const totalPaise = tryPaise(amount) || 0;

  function resetValues(m: SplitMode, sel: Record<string, boolean> = selected, total: number = totalPaise, list: Member[] = members) {
    const ids = list.filter((x) => sel[x.id]).map((x) => x.id);
    const defs = defaultValues(m, total, ids.length);
    const next: Record<string, string> = {};
    ids.forEach((id, i) => { next[id] = defs[i]; });
    setValues(next);
  }

  const preview = useMemo(() => previewSplit(totalPaise, mode, activeIds.map((id) => values[id] ?? '')), [totalPaise, mode, activeIds.join(','), values]); // eslint-disable-line react-hooks/exhaustive-deps
  const amountFor = (id: string) => {
    const i = activeIds.indexOf(id);
    return i >= 0 ? preview.amounts[i] || 0 : 0;
  };

  const changeMode = (m: SplitMode) => { setMode(m); resetValues(m); };
  const toggleMember = (id: string) => {
    const sel = { ...selected, [id]: !selected[id] };
    setSelected(sel);
    resetValues(mode, sel);
  };
  const changeAmount = (v: string) => {
    setAmount(v);
    if (mode === 'exact' || mode === 'equal') resetValues(mode, selected, tryPaise(v) || 0);
  };

  // ── Evenly Smart: scan → review → apply ──
  const onScanInput = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void onScanFile(f);
  };

  /** Native: open the camera (or gallery). Web: the file picker with camera capture. */
  const startScan = async () => {
    if (!isNative) { scanRef.current?.click(); return; }
    const f = await pickPhoto('prompt');
    if (f) void onScanFile(f);
  };

  const onScanFile = async (f: File) => {
    if (!['image/jpeg', 'image/png'].includes(f.type)) {
      toast('Choose a JPG or PNG photo of the bill');
      return;
    }
    if (!ocrAvailable) {
      setFiles((x) => [...x, f].slice(0, 5));
      toast('Photo attached. Receipt scanning is not configured on this server – please fill in the details.');
      return;
    }
    setScanning(true);
    try {
      const r = await Ocr.scan(f);
      setReview({ ...r, file: f });
    } catch (err) {
      if (errCode(err) === 'OCR_NOT_CONFIGURED') setOcrAvailable(false);
      setFiles((x) => [...x, f].slice(0, 5));
      toast(`${errMsg(err)} The photo was attached instead.`);
    } finally {
      setScanning(false);
    }
  };

  const applyScan = () => {
    if (!review) return;
    if (review.merchant) setTitle(review.merchant);
    if (review.amount && tryPaise(review.amount)) changeAmount(review.amount);
    if (review.date) setDate(review.date);
    setFiles((x) => (x.includes(review.file) ? x : [...x, review.file].slice(0, 5)));
    setSource('ocr');
    setReview(null);
    toast('Applied extracted details');
  };

  // ── Save ──
  const titleError = submitted && !title.trim() ? 'Expense title is required' : '';
  const notesError = submitted && notes.trim().length < 2 ? 'Notes are required (at least 2 characters)' : '';
  const amountError = submitted && !totalPaise ? 'Enter an amount greater than 0' : '';

  const payload = (): ExpenseInput => ({
    groupId,
    title: title.trim(),
    amount,
    paidBy,
    date,
    category,
    notes: notes.trim(),
    splitMode: mode,
    participants: activeIds.map((id) => (mode === 'equal' ? { userId: id } : { userId: id, value: values[id] })),
    isPrivate,
    source,
    removeAttachmentIds: removeIds,
  });

  const save = async () => {
    setSubmitted(true);
    setSaveError('');
    if (!title.trim() || notes.trim().length < 2 || !totalPaise || !preview.valid) return;
    setSaving(true);
    try {
      if (isEdit) {
        await Expenses.update(editId ?? '', payload(), files);
        toast('Expense updated');
        bump();
        navigate(`/expenses/${editId}`, { replace: true });
      } else {
        const r = await Expenses.create(payload(), files);
        toast(r.reward ? `Saved "${title.trim()}"! +${r.reward.coins} coins earned` : `Saved "${title.trim()}"!`);
        bump();
        navigate('/activity', { replace: true });
      }
    } catch (e) {
      if (errCode(e) === 'REQUIRES_CORRECTION') setNeedsCorrection(true);
      else setSaveError(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const saveCorrection = async () => {
    setSaving(true);
    try {
      const r = await Expenses.correct(editId ?? '', { ...payload(), reason: correctionReason.trim() }, files);
      toast('Correction recorded');
      bump();
      navigate(`/expenses/${r.expense.id}`, { replace: true });
    } catch (e) {
      setSaveError(errMsg(e));
      setNeedsCorrection(false);
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <main className={pageMain}><ErrorState message={loadError} onRetry={() => window.location.reload()} /></main>;
  if (!groups) return <PageLoader />;
  if (!groups.length) {
    return (
      <main className={pageMain}>
        <EmptyState title="Create a group first" body="Expenses are split between members of a group.">
          <button type="button" onClick={() => navigate('/groups/new')} className={cx(btnPrimary, 'px-5 py-2.5 text-label-md')}>{t('Create Group')}</button>
        </EmptyState>
      </main>
    );
  }
  if (isEdit && group && !group.group.isHost) {
    return <main className={pageMain}><ErrorState title="Only the group host can edit expenses" message="Ask the host of this group to make the change." /></main>;
  }

  return (
    <main className={pageMain}>
      {/* Evenly Smart */}
      <div className={cx(cardVariant, 'p-4 flex items-center justify-between gap-3', params.get('scan') && 'ring-2 ring-light-primary dark:ring-dark-primary')}>
        <div>
          <p className={cx('font-title text-title-md', textMain)}>{t('Evenly Smart')}</p>
          <p className={cx('font-body text-body-sm', textMuted)}>
            {scanning ? 'Reading your bill…' : review ? 'Receipt scanned — review extracted details below' : ocrAvailable ? 'Scan receipt to extract & review' : 'OCR not configured – the photo will be attached'}
          </p>
        </div>
        <button ref={scanBtnRef} type="button" disabled={scanning} onClick={() => void startScan()} className={cx(btnPrimary, 'px-4 py-2 text-label-md shrink-0 inline-flex items-center gap-1.5')}>
          {scanning ? <Spinner /> : <ScanLine size={16} aria-hidden="true" />} {t('Scan Bill')}
        </button>
        <input ref={scanRef} type="file" accept="image/jpeg,image/png" capture="environment" hidden onChange={onScanInput} />
      </div>

      {/* Review Extracted Details Step */}
      {review && (
        <section className="rounded-xl bg-pending-container/40 border border-pending p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className={cx('font-title text-title-md', textMain)}>Review extracted details</h2>
            <span className="font-mono text-label-sm text-on-pending-container bg-pending-container px-2 py-0.5 rounded-full">OCR {review.confidence}%</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Merchant" htmlFor="ocrMerchant">
              <Input id="ocrMerchant" value={review.merchant} onChange={(e) => setReview({ ...review, merchant: e.target.value })} className="!bg-light-surface-container-lowest dark:!bg-dark-surface-container-lowest" />
            </Field>
            <Field label="Extracted ₹" htmlFor="ocrAmount">
              <Input id="ocrAmount" type="number" step="0.01" value={review.amount} onChange={(e) => setReview({ ...review, amount: e.target.value })} className="font-mono !bg-light-surface-container-lowest dark:!bg-dark-surface-container-lowest" />
            </Field>
            <Field label="Bill date" htmlFor="ocrDate" className="col-span-2">
              <Input id="ocrDate" type="date" value={review.date || ''} onChange={(e) => setReview({ ...review, date: e.target.value })} className="!bg-light-surface-container-lowest dark:!bg-dark-surface-container-lowest" />
            </Field>
          </div>
          {!review.merchant && !review.amount && <p className={cx('font-body text-body-sm', textMuted)}>We couldn't read this bill clearly. Type the details above or apply to attach the photo.</p>}
          <button type="button" onClick={applyScan} className={cx(btnPrimary, 'py-2.5 text-label-md')}>Apply to Expense Form</button>
        </section>
      )}

      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <Field label={t('Expense Title')} htmlFor="expTitle" error={titleError}>
          <Input id="expTitle" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="e.g., Coastal Resort Dinner" invalid={!!titleError} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Group')} htmlFor="expGroup">
            <Select id="expGroup" value={groupId} disabled={isEdit} onChange={(e) => setGroupId(e.target.value)}>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
          </Field>
          <Field label={t('Paid by')} htmlFor="expPaidBy">
            <Select id="expPaidBy" value={paidBy} onChange={(e) => setPaidBy(e.target.value)} disabled={!group}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.isYou ? `${m.name} (You)` : m.name}</option>)}
            </Select>
          </Field>
        </div>

        <Field label={t('Total Amount (₹)')} htmlFor="expAmt" error={amountError}>
          <Input id="expAmt" type="number" inputMode="decimal" step="0.01" min="0" value={amount} onChange={(e) => changeAmount(e.target.value)} placeholder="0.00" className="font-headline text-headline-md tabular-nums" invalid={!!amountError} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Date')} htmlFor="expDate">
            <Input id="expDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2" />
          </Field>
          <Field label={t('Category')} htmlFor="expCat">
            <Select id="expCat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
        </div>

        <Field label={`${t('Notes')} *`} htmlFor="expNotes" error={notesError}>
          <NotesInput id="expNotes" value={notes} onChange={setNotes} category={category} placeholder="e.g., Main course + drinks" invalid={!!notesError} />
        </Field>

        <label className="min-h-[44px] flex items-center justify-between gap-3 cursor-pointer pt-1">
          <span className="flex items-start gap-2">
            <Lock size={16} className={cx('mt-0.5 shrink-0', textMuted)} aria-hidden="true" />
            <span>
              <span className={cx('block font-title text-title-md', textMain)}>Private expense</span>
              <span className={cx('block font-body text-body-sm', textMuted)}>Only selected participants (and the group host) can see the details. Group totals still include it.</span>
            </span>
          </span>
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="w-5 h-5 rounded text-light-primary shrink-0" />
        </label>
      </div>

      {/* Split Method Card */}
      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <div className="flex items-center justify-between gap-2">
          <h2 className={cx('font-title text-title-md', textMain)}>{t('Split Method')}</h2>
          <span className={cx('px-2.5 py-1 rounded-full font-mono text-label-sm tabular-nums', preview.valid ? 'bg-success-container text-on-success-container' : 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container')}>{preview.message}</span>
        </div>
        <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low" role="tablist">
          {MODES.map(([m, l]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => changeMode(m)} className={mode === m ? segActive : segIdle}>{t(l)}</button>
          ))}
        </div>

        {!group ? <Spinner /> : (
          <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {members.map((m) => {
              const on = !!selected[m.id];
              return (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer min-w-0">
                    <input type="checkbox" checked={on} onChange={() => toggleMember(m.id)} className="w-5 h-5 rounded text-light-primary shrink-0" />
                    <span className={cx('font-body text-body-md truncate', textMain)}>{m.isYou ? `${m.name} (You)` : m.name}</span>
                  </label>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={cx('font-mono text-body-sm', textMuted)}>{UNIT[mode]}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      aria-label={`${m.name} ${mode} value`}
                      value={!on ? '0.00' : mode === 'equal' ? paiseToInput(amountFor(m.id)) : values[m.id] ?? ''}
                      readOnly={mode === 'equal'}
                      disabled={!on}
                      onChange={(e) => setValues({ ...values, [m.id]: e.target.value })}
                      className={cx('w-20 min-h-[44px] text-right rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-2 py-1 font-mono text-mono-md tabular-nums disabled:opacity-40', textMain)}
                    />
                    <span className={cx('font-mono text-body-sm w-20 text-right tabular-nums', textMuted)}>{inr(on ? amountFor(m.id) : 0, { decimals: true })}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {submitted && !preview.valid && <p className={cx('font-body text-body-sm', textError)}>Split amounts must match the total exactly before saving.</p>}
      </div>

      {/* Bill / photo attachments (Feature 9) */}
      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <h2 className={cx('font-title text-title-md', textMain)}>Bill proof</h2>
        <AttachmentPicker
          files={files}
          onChange={setFiles}
          existing={existing}
          expenseId={editId}
          onRemoveExisting={(id) => { setExisting(existing.filter((a) => a.id !== id)); setRemoveIds([...removeIds, id]); }}
        />
      </div>

      {saveError && <p role="alert" className={cx('font-body text-body-sm text-center', textError)}>{saveError}</p>}
      <button type="button" onClick={save} disabled={saving || !preview.valid || !group} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>
        {saving ? 'Saving…' : isEdit ? 'Save Changes' : t('Confirm & Save Expense')}
      </button>

      <ConfirmDialog
        open={needsCorrection}
        title="Record a correction?"
        body="A payment in this group was confirmed after this expense was added, so its amounts can't be silently changed. EVENLY will keep the original (marked “corrected”) and record a linked correction with your new values. Everyone involved is notified."
        confirmLabel="Record correction"
        busy={saving}
        onCancel={() => setNeedsCorrection(false)}
        onConfirm={saveCorrection}
      >
        <Field label="Reason (optional)" htmlFor="corrReason">
          <Input id="corrReason" value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} placeholder="e.g., Bill total was ₹2,300 not ₹2,400" />
        </Field>
      </ConfirmDialog>
    </main>
  );
}
