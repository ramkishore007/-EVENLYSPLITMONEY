import { useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Pin, Trash2 } from 'lucide-react';
import type { CoverPreset, GroupDetail, Member } from '../../types/api';
import GroupCoverArt from './GroupCoverArt';
import { Groups, errMsg } from '../../services/api';
import { assetUrl } from '../../services/http';
import { isNative, pickPhoto } from '../../services/platform';
import { useToast } from '../../context/ToastContext';
import Avatar from '../Avatar';
import Modal from '../Modal';
import { inr } from '../../utils/money';
import { btnDanger, btnSoft, cx, textMain, textMuted } from '../../styles/ui';

const MAX_BYTES = 5 * 1024 * 1024;
const PRESETS: { id: CoverPreset; label: string }[] = [
  { id: 'Trip', label: 'Beach' },
  { id: 'Home', label: 'Home' },
  { id: 'Dining', label: 'Dinner' },
  { id: 'Office', label: 'Office' },
  { id: 'Other', label: 'Party' },
];
type Images = { photoUrl: string | null; coverUrl: string | null; coverPreset?: CoverPreset | null };

/**
 * Top of the group page. The COVER (wide banner) and the GROUP PHOTO / DP (circle) are two
 * different images; the host can change or remove each one. Below: name, totals and every
 * member's picture — tap one to open that member's profile.
 */
export default function GroupHero({ data, onImages, onMemberTap }: {
  data: GroupDetail;
  onImages: (urls: Images) => void;
  onMemberTap: (m: Member) => void;
}) {
  const g = data.group;
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<'photo' | 'cover' | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingKind = useRef<'photo' | 'cover'>('photo');

  const cover = assetUrl(g.coverUrl ?? g.coverImageUrl);
  const photo = assetUrl(g.photoUrl);

  const upload = async (kind: 'photo' | 'cover', file: File | null | undefined) => {
    if (!file) return;
    if (!/^image\/(jpe?g|png)$/.test(file.type)) { toast('Choose a JPG or PNG image'); return; }
    if (file.size > MAX_BYTES) { toast('Image must be 5 MB or smaller'); return; }
    setBusy(true);
    try {
      onImages(await Groups.uploadImage(g.id, kind, file));
      toast(kind === 'photo' ? 'Group photo updated' : 'Cover photo updated');
      setEditing(null);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (kind: 'photo' | 'cover') => {
    if (isNative) { await upload(kind, await pickPhoto('prompt')); return; }
    pendingKind.current = kind;
    fileRef.current?.click();
  };

  const pickPreset = async (preset: CoverPreset) => {
    setBusy(true);
    try {
      onImages(await Groups.setCoverPreset(g.id, preset));
      toast('Cover updated');
      setEditing(null);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (kind: 'photo' | 'cover') => {
    setBusy(true);
    try {
      onImages(await Groups.removeImage(g.id, kind));
      setEditing(null);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const net = data.myNetPaise;
  return (
    <section className="-mx-page-margin lg:mx-0 -mt-4 lg:mt-0 lg:rounded-xl overflow-hidden" aria-label="Group">
      {/* Cover banner */}
      <div className="relative h-36 sm:h-48 bg-gradient-to-br from-light-primary to-light-secondary dark:from-dark-primary dark:to-dark-secondary-container">
        {cover ? <img src={cover} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <GroupCoverArt type={g.coverPreset || g.type} className="absolute inset-0 w-full h-full" />}
        {g.isHost && (
          <button type="button" onClick={() => setEditing('cover')} className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 text-white px-3 py-1.5 font-label text-label-sm backdrop-blur min-h-[36px]">
            <ImagePlus size={15} aria-hidden="true" /> Change cover
          </button>
        )}
        {g.pinned && <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/45 text-white px-2.5 py-1 font-label text-label-sm"><Pin size={13} className="fill-current" aria-hidden="true" /> Pinned</span>}
      </div>

      {/* Group photo (DP) overlapping the cover, then name + totals */}
      <div className="px-page-margin lg:px-4 pb-3 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-end gap-3 -mt-10">
          <div className="relative shrink-0">
            <div className="w-24 h-24 rounded-full border-4 border-light-surface-container-lowest dark:border-dark-surface-container-lowest overflow-hidden bg-light-secondary-container dark:bg-dark-secondary-container flex items-center justify-center">
              {photo ? <img src={photo} alt={`${g.name} group photo`} className="w-full h-full object-cover" /> : <span className="font-headline text-headline-md text-light-on-secondary-container dark:text-dark-on-secondary-container">{g.name.slice(0, 1).toUpperCase()}</span>}
            </div>
            {g.isHost && (
              <button type="button" onClick={() => setEditing('photo')} aria-label="Change group photo" className="absolute bottom-1 right-0 w-9 h-9 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary inline-flex items-center justify-center shadow">
                <Camera size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="min-w-0 pb-1 flex-1">
            <h1 className={cx('font-headline text-headline-md truncate', textMain)}>{g.name}</h1>
            <p className={cx('font-body text-body-sm', textMuted)}>{g.type} · {data.members.length} member{data.members.length === 1 ? '' : 's'}{g.isHost ? ' · You are host' : ''}</p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2">
            <p className={cx('font-body text-body-sm', textMuted)}>Total spent</p>
            <p className={cx('font-title text-title-md tabular-nums', textMain)}>{inr(data.totalSpentPaise)}</p>
          </div>
          <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2 text-right">
            <p className={cx('font-body text-body-sm', textMuted)}>{net === 0 ? 'Your balance' : net > 0 ? 'Owed to you' : 'You owe'}</p>
            <p className={cx('font-title text-title-md tabular-nums', net > 0 ? 'text-success' : net < 0 ? 'text-light-error dark:text-dark-error' : textMuted)}>{net === 0 ? 'Settled' : inr(Math.abs(net))}</p>
          </div>
        </div>

        {/* Member pictures */}
        <ul className="mt-3 flex gap-3 overflow-x-auto pb-1" aria-label="Members">
          {data.members.map((m) => (
            <li key={m.id} className="shrink-0">
              <button type="button" onClick={() => onMemberTap(m)} className="w-14 flex flex-col items-center gap-1" aria-label={`View ${m.isYou ? 'your' : `${m.name}'s`} profile`}>
                <span className="relative">
                  <Avatar user={m} size="w-12 h-12" className={m.status === 'invited' ? 'opacity-50' : ''} />
                  {m.role === 'host' && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary px-1.5 font-mono text-[9px] leading-[14px]">HOST</span>}
                </span>
                <span className={cx('font-label text-label-sm truncate max-w-full', textMain)}>{m.isYou ? 'You' : m.name.split(' ')[0]}</span>
                {m.status === 'invited' && <span className={cx('font-mono text-[10px] leading-none', textMuted)}>INVITED</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void upload(pendingKind.current, f); }} />

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'photo' ? 'Group photo' : 'Cover photo'}>
        <p className={cx('font-body text-body-sm', textMuted)}>
          {editing === 'photo' ? 'The round picture everyone sees next to the group name. A square image works best.' : 'The wide banner at the top of the group page. A landscape image works best.'} JPG or PNG, up to 5 MB.
        </p>
        {editing === 'cover' && (
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Built-in covers">
            {PRESETS.map((p) => {
              const active = !cover && (g.coverPreset || g.type) === p.id;
              return (
                <button key={p.id} type="button" role="radio" aria-checked={active} disabled={busy} onClick={() => void pickPreset(p.id)} className={cx('relative h-16 rounded-md overflow-hidden border-2', active ? 'border-light-primary dark:border-dark-primary' : 'border-transparent')}>
                  <GroupCoverArt type={p.id} className="absolute inset-0 w-full h-full" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/45 text-white font-label text-[11px] py-0.5">{p.label}</span>
                  {active && <span className="absolute right-1 top-1 w-5 h-5 rounded-full bg-light-primary dark:bg-dark-primary text-white flex items-center justify-center"><Check size={12} aria-hidden="true" /></span>}
                </button>
              );
            })}
          </div>
        )}
        <button type="button" disabled={busy} onClick={() => editing && void choose(editing)} className={cx(btnSoft, 'w-full text-label-md inline-flex items-center justify-center gap-2')}>
          <ImagePlus size={16} aria-hidden="true" /> {busy ? 'Uploading…' : editing === 'cover' ? 'Or upload your own photo' : 'Choose a photo'}
        </button>
        {((editing === 'photo' && photo) || (editing === 'cover' && cover)) && (
          <button type="button" disabled={busy} onClick={() => editing && void remove(editing)} className={cx(btnDanger, 'w-full text-label-md inline-flex items-center justify-center gap-2')}>
            <Trash2 size={16} aria-hidden="true" /> Remove
          </button>
        )}
      </Modal>
    </section>
  );
}
