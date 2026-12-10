import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { AdminApi } from '../api';
import { DataTable, Loading, PageTitle, Pager, StatCard, Status, fmtDT, useAdminData, useDebounced } from '../ui';
import { inr } from '../../utils/money';
import { formatPhone } from '../../utils/phone';
import { cx, input, textMain, textMuted } from '../../styles/ui';

export function AdminGroups() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const list = useAdminData(() => AdminApi.groups({ q: dq, page }), [dq, page]);
  return (
    <>
      <PageTitle title="Groups" sub="Search by group name or invite code" />
      <div className="relative max-w-md">
        <Search size={16} className={cx('absolute left-3.5 top-1/2 -translate-y-1/2', textMuted)} aria-hidden="true" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search groups…" aria-label="Search groups" className={cx(input, '!rounded-full pl-10')} />
      </div>
      {list.data ? (
        <>
          <DataTable rows={list.data.items} rowKey={(g) => g.id} onRowClick={(g) => navigate(`/admin/groups/${g.id}`)} empty="No groups found" columns={[
            { key: 'n', header: 'Group', render: (g) => g.name },
            { key: 't', header: 'Type', render: (g) => g.type },
            { key: 'h', header: 'Host', render: (g) => (g.host ? `${g.host.name} (${g.host.userCode})` : '—') },
            { key: 'm', header: 'Members', render: (g) => g.memberCount, className: 'text-right' },
            { key: 'e', header: 'Expenses', render: (g) => g.expenseCount, className: 'text-right' },
            { key: 's', header: 'Total spent', render: (g) => inr(g.totalSpentPaise), className: 'text-right tabular-nums' },
            { key: 'c', header: 'Code', render: (g) => <span className="font-mono">{g.inviteCode}</span> },
            { key: 'd', header: 'Created', render: (g) => fmtDT(g.createdAt) },
          ]} />
          <Pager page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={setPage} />
        </>
      ) : <Loading error={list.error} reload={list.reload} />}
    </>
  );
}

export function AdminGroupDetail() {
  const { id = '' } = useParams();
  const res = useAdminData(() => AdminApi.group(id), [id]);
  if (!res.data) return <Loading error={res.error} reload={res.reload} />;
  const { group: g, members, expenses, payments, totalSpentPaise } = res.data;
  return (
    <>
      <PageTitle title={g.name} sub={`${g.type} · invite code ${g.inviteCode} · created ${fmtDT(g.createdAt)}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total spent" value={inr(totalSpentPaise)} />
        <StatCard label="Members" value={members.filter((m) => m.membership === 'active').length} />
        <StatCard label="Expenses" value={expenses.length} />
        <StatCard label="Host" value={<span className="font-title text-title-md">{g.host?.name || '—'}</span>} />
      </div>
      <h2 className={cx('font-title text-title-lg', textMain)}>Members & balances</h2>
      <DataTable rows={members} rowKey={(m) => m.id} columns={[
        { key: 'n', header: 'Member', render: (m) => <Link className="underline" to={`/admin/users/${m.id}`}>{m.name || m.userCode}</Link> },
        { key: 'p', header: 'Mobile', render: (m) => formatPhone(m.phone) || '—' },
        { key: 'r', header: 'Role', render: (m) => m.role },
        { key: 's', header: 'Status', render: (m) => <Status value={m.membership === 'left' ? 'left' : m.status} /> },
        { key: 'b', header: 'Net balance', render: (m) => <span className={m.netPaise > 0 ? 'text-success' : m.netPaise < 0 ? 'text-light-error dark:text-dark-error' : ''}>{inr(m.netPaise, { sign: true, decimals: true })}</span>, className: 'text-right tabular-nums' },
      ]} />
      <h2 className={cx('font-title text-title-lg', textMain)}>Expenses</h2>
      <DataTable rows={expenses} rowKey={(e) => e.id} empty="No expenses" columns={[
        { key: 'd', header: 'Date', render: (e) => fmtDT(e.date) },
        { key: 't', header: 'Title', render: (e) => `${e.title}${e.isPrivate ? ' (private)' : ''}` },
        { key: 'p', header: 'Paid by', render: (e) => e.paidBy?.name || '—' },
        { key: 'a', header: 'Amount', render: (e) => inr(e.amountPaise, { decimals: true }), className: 'text-right tabular-nums' },
        { key: 's', header: 'Status', render: (e) => <Status value={e.status} /> },
      ]} />
      <h2 className={cx('font-title text-title-lg', textMain)}>Payments</h2>
      <DataTable rows={payments} rowKey={(p) => p.id} empty="No payments" columns={[
        { key: 'd', header: 'Date', render: (p) => fmtDT(p.createdAt) },
        { key: 'f', header: 'From', render: (p) => p.from?.name || '—' },
        { key: 't', header: 'To', render: (p) => p.to?.name || '—' },
        { key: 'a', header: 'Amount', render: (p) => inr(p.amountPaise, { decimals: true }), className: 'text-right tabular-nums' },
        { key: 'm', header: 'Method', render: (p) => p.method },
        { key: 's', header: 'Status', render: (p) => <Status value={p.status} /> },
      ]} />
    </>
  );
}
