import { useState } from 'react';
import { useToast } from '../context/ToastContext';
import { copyText, shareText } from '../services/platform';
import { btnSoft, btnSuccess, card, cx, label, textMain } from '../styles/ui';

export { copyText };

/** Invite link & code: Copy Link + Share (native share sheet on Android/iOS, WhatsApp on web) */
export default function InviteCard({ group }: { group: { name: string; inviteCode: string; inviteLink: string } }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const message = `Join "${group.name}" on EVENLY to split expenses (code ${group.inviteCode}):`;
  const copy = async () => {
    if (await copyText(group.inviteLink)) {
      setCopied(true);
      toast(`Copied ${group.inviteLink}`);
      setTimeout(() => setCopied(false), 2200);
    } else toast('Could not copy – long-press the link to copy it');
  };
  return (
    <div className={cx(card, 'p-4 flex flex-col gap-2')}>
      <div className="flex items-center justify-between">
        <span className={label}>Invite Link &amp; Code</span>
        <span className="font-mono text-label-sm px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary">{group.inviteCode}</span>
      </div>
      <p className={cx('font-mono text-mono-md bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2 rounded-md truncate', textMain)}>{group.inviteLink}</p>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button type="button" onClick={copy} className={cx(btnSoft, 'text-label-md')}>{copied ? 'Copied ✓' : 'Copy Link'}</button>
        <button type="button" onClick={() => void shareText({ title: `Join ${group.name}`, text: message, url: group.inviteLink })} className={cx(btnSuccess, 'text-label-md')}>Share on WhatsApp</button>
      </div>
    </div>
  );
}
