import { useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import type { Attachment } from '../types/api';
import { FileText, Paperclip, RefreshCw, X } from 'lucide-react';
import { btnSoft, cx, textMain, textMuted } from '../styles/ui';
import { useToast } from '../context/ToastContext';
import SecureImage from './SecureImage';

const ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
const OK_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const MAX_MB = 5;

/**
 * Feature 9: optional bill / photo attachments with preview, remove and replace.
 * `files` are new File objects; `existing` are already-uploaded attachments (edit mode).
 */
interface Props { files: File[]; onChange: (f: File[]) => void; existing?: Attachment[]; onRemoveExisting: (id: string) => void; expenseId?: string }

export default function AttachmentPicker({ files, onChange, existing = [], onRemoveExisting, expenseId }: Props) {
  const toast = useToast();
  const addRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceIdx = useRef(-1);
  const previews = useMemo(() => files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  const validate = (list: File[]) =>
    list.filter((f) => {
      if (!OK_TYPES.includes(f.type)) {
        toast(`${f.name}: only JPG, JPEG, PNG or PDF`);
        return false;
      }
      if (f.size > MAX_MB * 1024 * 1024) {
        toast(`${f.name} is larger than ${MAX_MB} MB`);
        return false;
      }
      return true;
    });

  const onAdd = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = validate(Array.from(e.target.files || []));
    const room = 5 - files.length - existing.length;
    if (picked.length > room) toast('You can attach up to 5 files');
    onChange([...files, ...picked.slice(0, Math.max(room, 0))]);
    e.target.value = '';
  };
  const onReplace = (e: ChangeEvent<HTMLInputElement>) => {
    const [f] = validate(Array.from(e.target.files || []));
    if (f && replaceIdx.current >= 0) onChange(files.map((x, i) => (i === replaceIdx.current ? f : x)));
    e.target.value = '';
  };

  const tile = 'relative rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden w-24 h-24 flex items-center justify-center';
  const smallBtn = 'absolute w-7 h-7 rounded-full bg-light-inverse-surface/80 text-white flex items-center justify-center';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {existing.map((a) => (
          <div key={a.id} className={tile}>
            {a.mimeType === 'application/pdf' ? (
              <div className={cx('flex flex-col items-center gap-1 px-1 text-center', textMuted)}><FileText size={22} /><span className="font-body text-body-sm truncate w-20">{a.originalName}</span></div>
            ) : (
              <SecureImage expenseId={expenseId} attachment={a} className="w-full h-full object-cover" />
            )}
            <button type="button" aria-label={`Remove ${a.originalName}`} onClick={() => onRemoveExisting(a.id)} className={cx(smallBtn, 'top-1 right-1')}><X size={14} /></button>
          </div>
        ))}
        {files.map((f, i) => (
          <div key={`${f.name}-${i}`} className={tile}>
            {previews[i] ? (
              <img src={previews[i]} alt={`Preview of ${f.name}`} className="w-full h-full object-cover" />
            ) : (
              <div className={cx('flex flex-col items-center gap-1 px-1 text-center', textMuted)}><FileText size={22} /><span className="font-body text-body-sm truncate w-20">{f.name}</span></div>
            )}
            <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))} className={cx(smallBtn, 'top-1 right-1')}><X size={14} /></button>
            <button type="button" aria-label={`Replace ${f.name}`} onClick={() => { replaceIdx.current = i; replaceRef.current?.click(); }} className={cx(smallBtn, 'bottom-1 right-1')}><RefreshCw size={13} /></button>
          </div>
        ))}
      </div>
      <input ref={addRef} type="file" accept={ACCEPT} multiple hidden onChange={onAdd} />
      <input ref={replaceRef} type="file" accept={ACCEPT} hidden onChange={onReplace} />
      <button type="button" onClick={() => addRef.current?.click()} className={cx(btnSoft, 'inline-flex items-center justify-center gap-2 px-4 py-2 text-label-md self-start')}>
        <Paperclip size={16} aria-hidden="true" /> Attach bill / photo
      </button>
      <p className={cx('font-body text-body-sm', textMuted)}>Optional · JPG, PNG or PDF up to {MAX_MB} MB · <span className={textMain}>{files.length + existing.length}/5</span></p>
    </div>
  );
}
