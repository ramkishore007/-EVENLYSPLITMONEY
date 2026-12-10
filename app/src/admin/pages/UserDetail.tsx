import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminApi } from '../api';
import { useAdmin } from '../AdminAuthContext';
import { DataTable, Loading, PageTitle, StatCard, Status, fmtDT, useAdminData } from '../ui';
import Modal from '../../components/Modal';
import { Field, Input } from '../../components/Form';
import { useToast } from '../../context/ToastContext';
import { errMsg } from '../../services/http';
import { inr } from '../../utils/money';
import { formatPhone } from '../../utils/phone';
import { btnDanger, btnOutline, btnPrimary, btnSoft, card, cx, textMain, textMuted } from '../../styles/ui';

type Action = 'suspend' | 'reactivate' | 'delete' | 'edit' | null;

export default function AdminUserDetail() {
  const { id = '' } = useParams();
  const { can } = useAdmin();
  const toast = useToast();
  const navigate = useNavigate();
  const res = useAdminData(() => AdminApi.user(id), [id]);
  const [action, setAction] = useState<Action>(null);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState({ name: '', upiId: '', razorpayAccountId: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (!res.data) return <Loading error={res.error} reload={res.reload} />;
  const { user: u, balances, rewards, groups, payments, expenses } = res.data;

  const open = (a: Action) => {
    setAction(a); setReason(''); setErr('');
    if (a === 'edit') setForm({ name: u.name || '', upiId: u.upiId || '', razorpayAccountId: u.razorpayAccountId || '' });
  };
  const run = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    setBusy(true); setErr('');
    try { await fn(); toast(ok); setAction(null); if (after) after(); else res.reload(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageTitle
        title={u.name || 'Unnamed user'}
        sub={`${u.userCode} · ${formatPhone(u.phone) || u.email || 'no contact'} `}
        actions={(
          <>
            {can('users:edit') && u.status !== 'deleted' && <button type="button" onClick={() => open('edit')} className={cx(btnOutline, 'px-4 text-label-md')}>Edit profile</button>}
            {can('users:logout') && u.status === 'active' && <button type="button" onClick={() => void run(() => AdminApi.forceLogout(u.id), 'Signed out of all devices')} className={cx(btnSoft, 'px-4 text-label-md')}>Sign out everywhere</button>}
            {can('users:suspend') && u.status === 'active' && <button type="button" onClick={() => open('suspend')} className={cx(btnDanger, 'px-4 text-label-md')}>Suspend</button>}
            {can('users:suspend') && u.status === 'suspended' && <button type="button" onClick={() => open('reactivate')} className={cx(btnPrimary, 'px-4 text-label-md')}>Reactivate</button>}
            {can('users:delete') && u.status !== 'deleted' && <button type="button" onClick={() => open('delete')} className={cx(btnDanger, 'px-4 text-label-md')}>Delete account</button>}
          </>
        )}
      />
      {u.status === 'suspended' && <div className="rounded-xl bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container p-4 font-body text-body-md">Suspended {fmtDT(u.suspendedAt)} – “{u.suspendedReason}”</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Status" value={<Status value={u.status} />} sub={`Onboarding ${u.onboardingCompleted ? 'completed' : 'not completed'}`} />
        <StatCard label="Owes others" value={inr(balances.owePaise)} tone={balances.owePaise ? 'error' : undefined} />
        <StatCard label="Owed by others" value={inr(balances.owedPaise)} tone={balances.owedPaise ? 'success' : undefined} />
        <StatCard label="Reward coins" value={rewards.coins} sub={`${rewards.count} reward entries`} />
      </div>

      <div className={cx(card, 'p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 font-body text-body-md')}>
        {[
          ['User ID', <span key="c" className="font-mono">{u.userCode}</span>],
          ['Mobile', formatPhone(u.phone) || '—'],
          ['Email', u.email || '—'],
          ['UPI ID', u.upiId || '—'],
          ['Razorpay linked account', u.razorpayAccountId || '—'],
          ['Registered', u.registration?.at ? `${fmtDT(u.registration.at)} via ${u.registration.method?.replace('_', ' ')} (${u.registration.platform})` : fmtDT(u.createdAt)],
          ['Registration IP', u.registration?.ip || '—'],
          ['Last login', `${fmtDT(u.lastLoginAt)}${u.lastLoginPlatform ? ` · ${u.lastLoginPlatform}` : ''}`],
          ['Total logins', String(u.loginCount)],
        ].map(([k, v]) => (
          <div key={String(k)}><p className={cx('font-label text-label-sm', textMuted)}>{k}</p><p className={textMain}>{v}</p></div>
        ))}
      </div>

      <h2 className={cx('font-title text-title-lg', textMain)}>Groups ({groups.length})</h2>
      <DataTable rows={groups} rowKey={(g) => g.id} onRowClick={(g) => navigate(`/admin/groups/${g.id}`)} empty="Not in any group" columns={[
        { key: 'n', header: 'Group', render: (g) => g.name },
        { key: 't', header: 'Type', render: (g) => g.type },
        { key: 'r', header: 'Role', render: (g) => g.role },
        { key: 's', header: 'Membership', render: (g) => <Status value={g.status} /> },
        { key: 'j', header: 'Joined', render: (g) => fmtDT(g.joinedAt) },
      ]} />

      <h2 className={cx('font-title text-title-lg', textMain)}>Payments (latest 50)</h2>
      <DataTable rows={payments} rowKey={(p) => p.id} empty="No payments" columns={[
        { key: 'd', header: 'Date', render: (p) => fmtDT(p.createdAt) },
        { key: 'dir', header: 'Direction', render: (p) => (p.direction === 'out' ? 'Paid' : 'Received') },
        { key: 'cp', header: 'Counterparty', render: (p) => (p.counterparty ? <Link className="underline" to={`/admin/users/${p.counterparty.id}`}>{p.counterparty.name}</Link> : '—') },
        { key: 'g', header: 'Group', render: (p) => p.group },
        { key: 'a', header: 'Amount', render: (p) => inr(p.amountPaise, { decimals: true }), className: 'text-right tabular-nums' },
        { key: 'm', header: 'Method', render: (p) => p.method },
        { key: 's', header: 'Status', render: (p) => <Status value={p.status} /> },
        { key: 'r', header: 'Reference', render: (p) => <span className="font-mono text-body-sm">{p.razorpayPaymentId || p.utr || '—'}</span> },
      ]} />

      <h2 className={cx('font-title text-title-lg', textMain)}>Expenses paid or added (latest 30)</h2>
      <DataTable rows={expenses} rowKey={(e) => e.id} empty="No expenses" columns={[
        { key: 'd', header: 'Date', render: (e) => fmtDT(e.date) },
        { key: 't', header: 'Title', render: (e) => `${e.title}${e.isPrivate ? ' (private)' : ''}` },
        { key: 'g', header: 'Group', render: (e) => e.group },
        { key: 'a', header: 'Amount', render: (e) => inr(e.amountPaise, { decimals: true }), className: 'text-right tabular-nums' },
        { key: 's', header: 'Status', render: (e) => <Status value={e.status} /> },
      ]} />

      <Modal open={action === 'suspend' || action === 'reactivate' || action === 'delete'} onClose={() => setAction(null)} title={action === 'suspend' ? 'Suspend user' : action === 'reactivate' ? 'Reactivate user' : 'Delete account'} titleClass={action === 'reactivate' ? undefined : 'text-light-error dark:text-dark-error'}>
        <p className={cx('font-body text-body-sm', textMuted)}>
          {action === 'suspend' && 'The user is signed out immediately and cannot sign in until reactivated. Their groups and balances are kept.'}
          {action === 'reactivate' && 'The user will be able to sign in again.'}
          {action === 'delete' && 'Personal details are erased and the account is anonymised as “Deleted user”. Expenses and payments stay so other members’ balances remain correct. This cannot be undone.'}
        </p>
        <Field label="Reason (recorded in the audit log)" htmlFor="actReason" error={err}><Input id="actReason" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex gap-2">
          <button type="button" onClick={() => setAction(null)} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button
            type="button"
            disabled={busy || reason.trim().length < 3}
            onClick={() => {
              if (action === 'delete') void run(() => AdminApi.deleteUser(u.id, reason.trim()), 'Account deleted', () => navigate('/admin/users'));
              else void run(() => AdminApi.setUserStatus(u.id, action === 'suspend' ? 'suspended' : 'active', reason.trim()), action === 'suspend' ? 'User suspended' : 'User reactivated');
            }}
            className={cx(action === 'reactivate' ? btnPrimary : btnDanger, 'flex-1 text-label-md')}
          >
            Confirm
          </button>
        </div>
      </Modal>

      <Modal open={action === 'edit'} onClose={() => setAction(null)} title="Edit profile">
        <Field label="Name" htmlFor="edName"><Input id="edName" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="UPI ID" htmlFor="edUpi"><Input id="edUpi" value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} className="font-mono" /></Field>
        <Field label="Razorpay linked account (acc_…)" htmlFor="edAcc" hint="Only needed for automatic payouts with Razorpay Route" error={err}><Input id="edAcc" value={form.razorpayAccountId} onChange={(e) => setForm({ ...form, razorpayAccountId: e.target.value })} className="font-mono" /></Field>
        <div className="flex gap-2">
          <button type="button" onClick={() => setAction(null)} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy} onClick={() => void run(() => AdminApi.updateUser(u.id, { name: form.name.trim(), upiId: form.upiId.trim(), razorpayAccountId: form.razorpayAccountId.trim() }), 'Profile updated')} className={cx(btnPrimary, 'flex-1 text-label-md')}>Save</button>
        </div>
      </Modal>
    </>
  );
}
