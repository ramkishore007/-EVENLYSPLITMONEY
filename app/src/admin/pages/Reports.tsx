import { useState } from 'react';
import { Download } from 'lucide-react';
import { AdminApi } from '../api';
import { useAdmin } from '../AdminAuthContext';
import { BarChart, DataTable, FilterDate, Loading, PageTitle, StatCard, useAdminData } from '../ui';
import { useToast } from '../../context/ToastContext';
import { errMsg } from '../../services/http';
import { inr } from '../../utils/money';
import { btnOutline, card, cx, textMain } from '../../styles/ui';

const iso = (d: Date) => d.toLocaleDateString('en-CA');

export default function AdminReports() {
  const { can } = useAdmin();
  const toast = useToast();
  const [from, setFrom] = useState(iso(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(iso(new Date()));
  const res = useAdminData(() => AdminApi.reports({ from, to }), [from, to]);
  const r = res.data;
  return (
    <>
      <PageTitle
        title="Reports"
        sub="Daily activity (India time). Up to one year per report."
        actions={(
          <>
            <FilterDate label="From" value={from} onChange={setFrom} />
            <FilterDate label="To" value={to} onChange={setTo} />
            {can('reports:export') && <button type="button" onClick={() => AdminApi.exportReport({ from, to }).catch((e) => toast(errMsg(e)))} className={cx(btnOutline, 'px-4 text-label-md inline-flex items-center gap-2')}><Download size={16} aria-hidden="true" /> CSV</button>}
          </>
        )}
      />
      {!r ? <Loading error={res.error} reload={res.reload} /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard label="New users" value={r.totals.signups} />
            <StatCard label="Expenses" value={r.totals.expenses} sub={inr(r.totals.expensePaise)} />
            <StatCard label="Settlements" value={r.totals.payments} />
            <StatCard label="Settled amount" value={inr(r.totals.settledPaise)} tone="success" />
            <StatCard label="Paid online" value={inr(r.totals.onlinePaise)} />
          </div>
          <div className="grid lg:grid-cols-2 gap-3">
            <div className={cx(card, 'p-4')}><BarChart label="New users per day" data={r.series.map((s) => ({ x: s.date, y: s.signups }))} format={String} /></div>
            <div className={cx(card, 'p-4')}><BarChart label="Expense volume per day" data={r.series.map((s) => ({ x: s.date, y: s.expensePaise }))} format={(n) => inr(n)} /></div>
            <div className={cx(card, 'p-4')}><BarChart label="Settled per day" data={r.series.map((s) => ({ x: s.date, y: s.settledPaise }))} format={(n) => inr(n)} /></div>
            <div className={cx(card, 'p-4')}><BarChart label="Paid online per day" data={r.series.map((s) => ({ x: s.date, y: s.onlinePaise }))} format={(n) => inr(n)} /></div>
          </div>
          <div className="grid lg:grid-cols-3 gap-3">
            <div className="flex flex-col gap-2"><h2 className={cx('font-title text-title-md', textMain)}>Settlements by method</h2>
              <DataTable rows={r.byMethod} rowKey={(m) => m.method} empty="No settlements" columns={[{ key: 'm', header: 'Method', render: (m) => m.method }, { key: 'c', header: 'Count', render: (m) => m.count, className: 'text-right' }, { key: 't', header: 'Amount', render: (m) => inr(m.totalPaise), className: 'text-right tabular-nums' }]} />
            </div>
            <div className="flex flex-col gap-2"><h2 className={cx('font-title text-title-md', textMain)}>Payments by status</h2>
              <DataTable rows={r.byStatus} rowKey={(s) => s.status} empty="No payments" columns={[{ key: 's', header: 'Status', render: (s) => s.status.replace(/_/g, ' ') }, { key: 'c', header: 'Count', render: (s) => s.count, className: 'text-right' }]} />
            </div>
            <div className="flex flex-col gap-2"><h2 className={cx('font-title text-title-md', textMain)}>Top groups by spend</h2>
              <DataTable rows={r.topGroups} rowKey={(g) => g.id} empty="No expenses" columns={[{ key: 'n', header: 'Group', render: (g) => g.name }, { key: 'e', header: 'Expenses', render: (g) => g.expenses, className: 'text-right' }, { key: 't', header: 'Spent', render: (g) => inr(g.totalPaise), className: 'text-right tabular-nums' }]} />
            </div>
          </div>
        </>
      )}
    </>
  );
}
