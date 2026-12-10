import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { AdminApi, type AdminUserRow } from '../api';
import { DataTable, FilterDate, FilterSelect, Loading, PageTitle, Pager, Status, fmtDT, useAdminData, useDebounced, type Column } from '../ui';
import { formatPhone } from '../../utils/phone';
import { cx, input, textMuted } from '../../styles/ui';

const COLUMNS: Column<AdminUserRow>[] = [
  { key: 'code', header: 'User ID', render: (u) => <span className="font-mono text-mono-md">{u.userCode}</span> },
  { key: 'name', header: 'Name', render: (u) => u.name || <span className={textMuted}>—</span> },
  { key: 'phone', header: 'Mobile', render: (u) => <span className="font-mono whitespace-nowrap">{formatPhone(u.phone) || '—'}</span> },
  { key: 'status', header: 'Status', render: (u) => <Status value={u.status} /> },
  { key: 'reg', header: 'Registered via', render: (u) => (u.registration?.method ? `${u.registration.method.replace('_', ' ')} · ${u.registration.platform}` : '—') },
  { key: 'groups', header: 'Groups', render: (u) => u.groupCount, className: 'text-right' },
  { key: 'last', header: 'Last login', render: (u) => fmtDT(u.lastLoginAt) },
  { key: 'joined', header: 'Created', render: (u) => fmtDT(u.createdAt) },
];

export default function AdminUsers() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [platform, setPlatform] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const list = useAdminData(() => AdminApi.users({ q: dq, status, method, platform, from, to, sort, page }), [dq, status, method, platform, from, to, sort, page]);
  const reset = (fn: (v: string) => void) => (v: string) => { fn(v); setPage(1); };

  return (
    <>
      <PageTitle title="Users" sub="Search by name, mobile number, email, UPI ID or user ID" />
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className={cx('absolute left-3.5 top-1/2 -translate-y-1/2', textMuted)} aria-hidden="true" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search users…" aria-label="Search users" className={cx(input, '!rounded-full pl-10')} />
        </div>
        <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[['', 'All statuses'], ['active', 'Active'], ['invited', 'Invited'], ['suspended', 'Suspended'], ['deleted', 'Deleted']]} />
        <FilterSelect label="Sign-in method" value={method} onChange={reset(setMethod)} options={[['', 'Any method'], ['firebase_phone', 'Firebase phone'], ['server_otp', 'Server OTP'], ['google', 'Google'], ['apple', 'Apple']]} />
        <FilterSelect label="Platform" value={platform} onChange={reset(setPlatform)} options={[['', 'Any platform'], ['android', 'Android'], ['ios', 'iOS'], ['web', 'Web']]} />
        <FilterDate label="Created from" value={from} onChange={reset(setFrom)} />
        <FilterDate label="Created to" value={to} onChange={reset(setTo)} />
        <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={[['newest', 'Newest first'], ['oldest', 'Oldest first'], ['name', 'Name A–Z'], ['lastLogin', 'Recent login']]} />
      </div>
      {list.data ? (
        <>
          <DataTable rows={list.data.items} columns={COLUMNS} rowKey={(u) => u.id} onRowClick={(u) => navigate(`/admin/users/${u.id}`)} empty="No users match these filters" />
          <Pager page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={setPage} />
        </>
      ) : <Loading error={list.error} reload={list.reload} />}
    </>
  );
}
