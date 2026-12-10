import { useRef, useState, type ChangeEvent } from 'react';
import type { AxiosResponse } from 'axios';
import type { MainOutletContext } from '../layouts/MainLayout';
import type { Lang } from '../types/api';
import { isNative, pickPhoto, saveFile } from '../services/platform';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Camera, ChevronRight, Download, MessageCircle } from 'lucide-react';
import { Users, errMsg } from '../services/api';
import { useAuth, useUser } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import Avatar from '../components/Avatar';
import RewardDisplay from '../components/RewardDisplay';
import { ConfirmDialog } from '../components/Modal';
import { Field, Input, Select } from '../components/Form';
import { btnDanger, btnOutline, btnPrimary, btnSoft, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

/** Save an export: browser download on web, native share sheet (Files / Drive / WhatsApp) on Android & iOS */
async function downloadBlob(res: AxiosResponse<Blob>, fallback: string): Promise<string> {
  const cd = String(res.headers['content-disposition'] || '');
  const m = cd.match(/filename="?([^"]+)"?/);
  const name = m ? m[1] : fallback;
  await saveFile(res.data, name);
  return name;
}

/** VIEW 5: Profile – name/photo, UPI ID, language, dark mode, rewards, export, logout, delete */
export default function Profile() {
  const { setUser, logout } = useAuth();
  const user = useUser();
  const { isDark, toggleTheme, lang, setLang, t } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();
  const { dashboard } = useOutletContext<MainOutletContext>();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(user.name);
  const [upiId, setUpiId] = useState(user.upiId || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [exporting, setExporting] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const save = async () => {
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Name must be at least 2 characters';
    if (upiId && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(upiId.trim())) errs.upiId = 'Enter a valid UPI ID, e.g. name@okicici';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const r = await Users.update({ name: name.trim(), upiId: upiId.trim() });
      setUser(r.user);
      toast('Profile & UPI ID saved!');
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (f: File) => {
    if (!['image/jpeg', 'image/png'].includes(f.type)) return toast('Choose a JPG or PNG photo');
    if (f.size > 5 * 1024 * 1024) return toast('Photo must be under 5 MB');
    setUploading(true);
    try {
      const r = await Users.avatar(f);
      setUser(r.user);
      toast('Profile photo updated');
    } catch (err) {
      toast(errMsg(err));
    } finally {
      setUploading(false);
    }
  };

  const onPhotoInput = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void uploadPhoto(f);
  };

  /** Native: camera / photo library sheet. Web: file picker. */
  const changePhoto = async () => {
    if (isNative) {
      const f = await pickPhoto('prompt');
      if (f) void uploadPhoto(f);
    } else fileRef.current?.click();
  };

  const exportAs = async (format: 'csv' | 'json') => {
    setExporting(format);
    try {
      const res = await Users.exportData(format);
      toast(`Exported ${await downloadBlob(res, `EVENLY_Ledger.${format}`)}`);
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setExporting('');
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await Users.remove();
      logout();
      navigate('/sign-in', { replace: true });
      toast('Account deleted');
    } catch (e) {
      setDeleteError(errMsg(e));
    } finally {
      setDeleting(false);
    }
  };

  const phone = user.phone ? `+91 ${user.phone.slice(-10, -5)} ${user.phone.slice(-5)}` : user.email || '';

  return (
    <main className={pageMain}>
      <div className={cx(card, 'p-4 flex flex-col gap-4')}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar user={{ ...user, name: name || user.name }} size="w-14 h-14" />
            <div className="min-w-0">
              <h2 className={cx('font-headline text-headline-md truncate', textMain)}>{name || user.name}</h2>
              <p className={cx('font-mono text-body-sm', textMuted)}>{phone}</p>
              {user.userCode && <p className={cx('font-mono text-body-sm', textMuted)}>ID {user.userCode}</p>}
            </div>
          </div>
          <button type="button" disabled={uploading} onClick={changePhoto} aria-label="Change profile photo" title="Change profile photo" className="w-11 h-11 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center shrink-0 disabled:opacity-50">
            <Camera size={18} aria-hidden="true" />
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png" capture="user" hidden onChange={onPhotoInput} />
        </div>

        <Field label={t('Full Name')} htmlFor="pName" error={errors.name}>
          <Input id="pName" value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
        </Field>
        <Field label={t('UPI ID (for receiving settlements)')} htmlFor="pUpi" error={errors.upiId}>
          <Input id="pUpi" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@okicici" className="font-mono text-mono-md" invalid={!!errors.upiId} />
        </Field>
        <button type="button" disabled={saving} onClick={save} className={cx(btnPrimary, 'py-2.5 text-label-md')}>{saving ? 'Saving…' : t('Save Profile Changes')}</button>
      </div>

      <RewardDisplay coins={dashboard.data ? dashboard.data.coins : 0} />

      {/* Appearance & Language */}
      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <label className="min-h-[44px] flex items-center justify-between cursor-pointer">
          <div>
            <p className={cx('font-title text-title-md', textMain)}>{t('Dark Mode')}</p>
            <p className={cx('font-body text-body-sm', textMuted)}>{t('Use dark editorial theme')}</p>
          </div>
          <input type="checkbox" checked={isDark} onChange={(e) => toggleTheme(e.target.checked)} className="w-5 h-5 rounded text-light-primary focus:ring-light-primary" />
        </label>
        <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3">
          <label htmlFor="langSelect" className={cx('font-title text-title-md', textMain)}>{t('Language')}</label>
          <Select id="langSelect" value={lang} onChange={(e) => { setLang(e.target.value as Lang); toast(`Language set to ${e.target.value === 'ta' ? 'தமிழ் (Tamil)' : 'English'}`); }} className="!w-auto !rounded-full px-4 font-label text-label-md">
            <option value="en">English</option>
            <option value="ta">தமிழ் (Tamil)</option>
          </Select>
        </div>
      </div>

      {/* Links & Export */}
      <div className={cx(card, 'divide-y divide-light-outline-variant dark:divide-dark-outline-variant')}>
        <button type="button" onClick={() => navigate('/reminders')} className="min-h-[44px] w-full p-4 flex items-center justify-between text-left">
          <span className={cx('font-body text-body-md', textMain)}>{t('Reminder Preferences')}</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => navigate('/chats')} className="min-h-[44px] w-full p-4 flex items-center justify-between text-left">
          <span className={cx('font-body text-body-md inline-flex items-center gap-2', textMain)}><MessageCircle size={16} aria-hidden="true" /> {t('Chats')}</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <div className="min-h-[44px] w-full p-4 flex items-center justify-between gap-2">
          <span className={cx('font-body text-body-md', textMain)}>{t('Export Data (CSV / JSON)')}</span>
          <div className="flex gap-2">
            {(['csv', 'json'] as const).map((f) => (
              <button key={f} type="button" disabled={!!exporting} onClick={() => exportAs(f)} className={cx(btnSoft, 'px-3 py-1.5 text-label-sm inline-flex items-center gap-1 uppercase')}>
                <Download size={14} aria-hidden="true" /> {exporting === f ? '…' : f}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => navigate('/help')} className="min-h-[44px] w-full p-4 flex items-center justify-between text-left">
          <span className={cx('font-body text-body-md', textMain)}>{t('Help & Support')}</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => { logout(); navigate('/sign-in', { replace: true }); }} className={cx(btnOutline, 'w-full py-3 text-label-lg')}>{t('Log Out')}</button>
        <button type="button" onClick={() => { setDeleteError(''); setConfirmDelete(true); }} className={cx(btnDanger, 'w-full py-3 text-label-lg')}>{t('Delete Account')}</button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        danger
        title="Delete Account?"
        body="This permanently removes your EVENLY profile. Your past expenses stay in your groups' history (shown as “Deleted user”) so other members' balances remain correct. You must settle all balances first."
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={doDelete}
      >
        {deleteError && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">{deleteError}</p>}
      </ConfirmDialog>
    </main>
  );
}
