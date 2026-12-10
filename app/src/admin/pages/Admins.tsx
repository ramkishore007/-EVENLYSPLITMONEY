import { useState, type FormEvent } from 'react';
import { AdminApi, type AdminAccount, type AdminRole } from '../api';
import { useAdmin } from '../AdminAuthContext';
import { DataTable, Loading, PageTitle, Pager, Status, fmtDT, useAdminData } from '../ui';
import Modal from '../../components/Modal';
import { Field, Input, Select } from '../../components/Form';
import { useToast } from '../../context/ToastContext';
import { errMsg } from '../../services/http';
import { btnPrimary, btnSoft, card, cx, textMain, textMuted } from '../../styles/ui';

const ROLE_HELP: Record<AdminRole, string> = {
  support: 'Read-only: look up users, groups, transactions, reports and the audit log',
  admin: 'Support + suspend/reactivate users, edit profiles, record payouts, export data',
  superadmin: 'Admin + delete accounts and manage admin users',
};
const PASSWORD_OK = (p: string) => p.length >= 12 && /[A-Za-z]/.test(p) && /\d/.test(p);

/** Superadmin only: create admins, change roles, disable, reset passwords */
export function AdminAdmins() {
  const { admin: me } = useAdmin();
  const toast = useToast();
  const res = useAdminData(() => AdminApi.admins(), []);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [form, setForm] = useState({ email: '', name: '', role: 'support' as AdminRole, password: '', status: 'active' as 'active' | 'disabled' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (form.password && !PASSWORD_OK(form.password)) { setErr('Password must be at least 12 characters with letters and numbers'); return; }
    setBusy(true);
    try {
      if (editing) await AdminApi.updateAdmin(editing.id, { role: form.role, status: form.status, ...(form.password ? { password: form.password } : {}) });
      else await AdminApi.createAdmin({ email: form.email.trim(), name: form.name.trim(), role: form.role, password: form.password });
      toast(editing ? 'Admin updated' : 'Admin created');
      setCreating(false); setEditing(null); res.reload();
    } catch (ex) { setErr(errMsg(ex)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageTitle title="Admin accounts" sub="Who can access this console, and what they can do" actions={<button type="button" onClick={() => { setForm({ email: '', name: '', role: 'support', password: '', status: 'active' }); setErr(''); setCreating(true); }} className={cx(btnPrimary, 'px-4 text-label-md')}>Add admin</button>} />
      <div className={cx(card, 'p-4 grid md:grid-cols-3 gap-3 font-body text-body-sm')}>
        {(Object.keys(ROLE_HELP) as AdminRole[]).map((r) => <div key={r}><p className={cx('font-title text-title-md capitalize', textMain)}>{r}</p><p className={textMuted}>{ROLE_HELP[r]}</p></div>)}
      </div>
      {!res.data ? <Loading error={res.error} reload={res.reload} /> : (
        <DataTable rows={res.data.admins} rowKey={(a) => a.id} onRowClick={(a) => { setEditing(a); setForm({ email: a.email, name: a.name, role: a.role, password: '', status: a.status }); setErr(''); }} columns={[
          { key: 'n', header: 'Name', render: (a) => `${a.name}${a.id === me?.id ? ' (you)' : ''}` },
          { key: 'e', header: 'Email', render: (a) => a.email },
          { key: 'r', header: 'Role', render: (a) => a.role },
          { key: 's', header: 'Status', render: (a) => <Status value={a.status} /> },
          { key: 'l', header: 'Last login', render: (a) => fmtDT(a.lastLoginAt) },
        ]} />
      )}
      <Modal open={creating || !!editing} onClose={() => { setCreating(false); setEditing(null); }} title={editing ? `Edit ${editing.name}` : 'Add admin'}>
        <form onSubmit={submit} className="flex flex-col gap-3">
          {!editing && <Field label="Name" htmlFor="anName"><Input id="anName" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>}
          {!editing && <Field label="Email" htmlFor="anEmail"><Input id="anEmail" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>}
          <Field label="Role" htmlFor="anRole" hint={ROLE_HELP[form.role]}><Select id="anRole" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AdminRole })}><option value="support">Support</option><option value="admin">Admin</option><option value="superadmin">Superadmin</option></Select></Field>
          {editing && <Field label="Status" htmlFor="anStatus"><Select id="anStatus" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'disabled' })}><option value="active">Active</option><option value="disabled">Disabled</option></Select></Field>}
          <Field label={editing ? 'Reset password (leave empty to keep)' : 'Temporary password'} htmlFor="anPass" hint="At least 12 characters, letters and numbers"><Input id="anPass" type="password" autoComplete="new-password" required={!editing} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          {err && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => { setCreating(false); setEditing(null); }} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
            <button type="submit" disabled={busy} className={cx(btnPrimary, 'flex-1 text-label-md')}>{editing ? 'Save' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/** Audit log of every admin action and sign-in */
export function AdminAudit() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const res = useAdminData(() => AdminApi.audit({ page, action }), [page, action]);
  return (
    <>
      <PageTitle title="Audit log" sub="Every admin sign-in and every change made from this console" actions={(
        <select aria-label="Action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} className="min-h-[44px] rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant pl-3 pr-9 py-2 font-body text-body-md">
          <option value="">All actions</option><option value="auth.">Sign-ins</option><option value="user.">User changes</option><option value="payout.">Payouts</option><option value="admin.">Admin accounts</option><option value="transactions.">Exports</option>
        </select>
      )} />
      {!res.data ? <Loading error={res.error} reload={res.reload} /> : (
        <>
          <DataTable rows={res.data.items} rowKey={(l) => l.id} empty="No entries" columns={[
            { key: 'a', header: 'When', render: (l) => fmtDT(l.at) },
            { key: 'w', header: 'Admin', render: (l) => l.adminEmail || '—' },
            { key: 'x', header: 'Action', render: (l) => <span className="font-mono text-body-sm">{l.action}</span> },
            { key: 't', header: 'Target', render: (l) => (l.targetId ? `${l.targetType} ${l.targetId.slice(-6)}` : l.targetType) },
            { key: 'd', header: 'Details', render: (l) => <span className="font-mono text-body-sm break-all">{l.details ? JSON.stringify(l.details).slice(0, 140) : '—'}</span> },
            { key: 'i', header: 'IP', render: (l) => l.ip || '—' },
          ]} />
          <Pager page={res.data.page} pages={res.data.pages} total={res.data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}

/** My account: change password (signs out other sessions) */
export function AdminAccountPage() {
  const { admin, setToken } = useAdmin();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!PASSWORD_OK(next)) { setErr('New password must be at least 12 characters with letters and numbers'); return; }
    if (next !== confirm) { setErr('Passwords don’t match'); return; }
    setBusy(true);
    try {
      const r = await AdminApi.changePassword(cur, next);
      setToken(r.token, r.admin);
      toast('Password changed – other sessions were signed out');
      setCur(''); setNext(''); setConfirm('');
    } catch (ex) { setErr(errMsg(ex)); } finally { setBusy(false); }
  };
  return (
    <>
      <PageTitle title="My account" sub={`${admin?.email} · ${admin?.role}`} />
      <form onSubmit={submit} className={cx(card, 'p-5 max-w-md flex flex-col gap-3')}>
        <Field label="Current password" htmlFor="pc"><Input id="pc" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required /></Field>
        <Field label="New password" htmlFor="pn" hint="At least 12 characters, letters and numbers"><Input id="pn" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required /></Field>
        <Field label="Confirm new password" htmlFor="pk"><Input id="pk" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></Field>
        {err && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">{err}</p>}
        <button type="submit" disabled={busy} className={cx(btnPrimary, 'py-3 text-label-lg')}>Change password</button>
      </form>
    </>
  );
}
