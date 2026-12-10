import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { usePageMeta } from '../context/PageContext';
import { btnPrimary, btnSoft, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

const FAQ = [
  ['Does EVENLY hold my money?', 'No. EVENLY redirects to your UPI app, and the original payer confirms receipt.'],
  ['When does my balance change after I pay?', 'Only when the person you paid taps “Confirm Receipt”. Until then the payment shows as “Awaiting confirmation”. If they dispute it, it does not count until it is resolved.'],
  ['What is the UPI reference (UTR)?', 'A 12-digit number shown in your UPI app after a payment. Entering it lets the receiver match the payment with their bank statement. Each reference can only be used once.'],
  ['Who can see a private expense?', 'Only the people in that expense, the person who added it and the group host. Everyone else only sees that the group total includes private expenses – never the details or receipts.'],
  ['Who can edit or delete an expense?', 'Only the group host. Every change is logged in the expense’s edit history. If a payment in the group was already confirmed, amounts can only be changed by recording a correction.'],
  ['How are splits rounded?', 'Amounts are calculated in paise. Any leftover paise go to the first members so the split always adds up exactly to the total.'],
  ['How do reward coins work?', 'You get 2 coins for each expense you pay or settlement you make above ₹1,000, once per transaction. Edits, duplicates, disputed or cancelled transactions never earn coins.'],
  ['How do I invite friends?', 'Add them by phone number when creating a group or from the group page, or share the group’s invite link on WhatsApp.'],
];

/** TASK VIEW 12: Help & Support (+ replay the onboarding tutorial) */
export default function Help() {
  const { replayOnboarding, startTour } = useAuth();
  const navigate = useNavigate();
  const { t } = useSettings();
  usePageMeta(t('Help & Support'), 'FAQ, app tour & tutorial');
  return (
    <main className={pageMain}>
      <button type="button" onClick={() => { startTour(); navigate('/'); }} className={cx(btnPrimary, 'w-full py-3 text-label-lg')}>Take the app tour</button>
      <button type="button" onClick={replayOnboarding} className={cx(btnSoft, 'w-full py-3 text-label-lg')}>Replay the welcome tutorial</button>
      {FAQ.map(([q, a]) => (
        <div key={q} className={cx(card, 'p-4 flex flex-col gap-2')}>
          <h2 className={cx('font-title text-title-md', textMain)}>{q}</h2>
          <p className={cx('font-body text-body-sm', textMuted)}>{a}</p>
        </div>
      ))}
      <div className={cx(card, 'p-4 flex flex-col gap-2')}>
        <h2 className={cx('font-title text-title-md', textMain)}>Still need help?</h2>
        <p className={cx('font-body text-body-sm', textMuted)}>Write to <a className="underline text-light-primary dark:text-dark-primary" href="mailto:support@evenly.in?subject=EVENLY%20support">support@evenly.in</a> with your registered mobile number.</p>
      </div>
    </main>
  );
}
