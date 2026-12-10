import { useState } from 'react';
import { useToast } from '../context/ToastContext';
import { btnSoft, btnSuccess, card, cx, label, textMain } from '../utils/ui';

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Invite link & code with Copy Link and Share on WhatsApp (real wa.me deep link) */
export default function InviteCard({ group }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const message = `Join "${group.name}" on EVENLY to split expenses: ${group.inviteLink} (code ${group.inviteCode})`;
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
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className={cx(btnSuccess, 'text-label-md inline-flex items-center justify-center')}>Share on WhatsApp</a>
      </div>
    </div>
  );
}
