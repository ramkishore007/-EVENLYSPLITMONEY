import { useNavigate } from 'react-router-dom';
import { AdminApi } from '../api';
import { BarChart, Loading, PageTitle, StatCard, useAdminData } from '../ui';
import { inr } from '../../utils/money';
import { badge, card, cx, textMain, textMuted } from '../../styles/ui';

export default function AdminOverview() {
  const navigate = useNavigate();
  const stats = useAdminData(() => AdminApi.stats(), []);
  const report = useAdminData(() => AdminApi.reports({}), []);
  if (!stats.data) return <Loading error={stats.error} reload={stats.reload} />;
  const s = stats.data;
  return (
    <>
      <PageTitle title="Overview" sub="Live numbers from the database" />
      <div className="flex flex-wrap gap-2">
        <span className={s.config.phoneAuth === 'firebase' ? badge.success : badge.neutral}>Phone login: {s.config.phoneAuth === 'firebase' ? 'Firebase' : 'server OTP'}</span>
        <span className={s.config.razorpay ? badge.success : badge.pending}>Razorpay: {s.config.razorpay ? 'connected' : 'not configured'}</span>
        {s.config.razorpay && <span className={badge.neutral}>Payouts: {s.config.razorpayRoute ? 'automatic (Route)' : 'manual'}</span>}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Active users" value={s.users.active.toLocaleString('en-IN')} sub={`+${s.users.new7} this week · +${s.users.new30} in 30 days`} />
        <StatCard label="Groups" value={s.groups.toLocaleString('en-IN')} sub={`${s.users.invited} invited people not signed up yet`} />
        <StatCard label="Expenses recorded" value={inr(s.expenses.totalPaise)} sub={`${s.expenses.count.toLocaleString('en-IN')} expenses`} />
        <StatCard label="Settled between users" value={inr(s.payments.settledPaise)} sub={`${inr(s.payments.onlinePaise)} paid online`} tone="success" />
        <StatCard label="Awaiting confirmation" value={s.payments.awaitingConfirmation} tone="pending" />
        <StatCard label="Disputed payments" value={s.payments.disputed} tone={s.payments.disputed ? 'error' : undefined} />
        <StatCard label="Failed online payments" value={s.payments.failed} />
        <button type="button" onClick={() => navigate('/admin/payouts')} className="text-left"><StatCard label="Payouts due to users" value={inr(s.payouts.pendingPaise)} sub={`${s.payouts.pendingCount} payment(s) – click to review`} tone={s.payouts.pendingPaise ? 'pending' : undefined} /></button>
        <StatCard label="Suspended users" value={s.users.suspended} tone={s.users.suspended ? 'error' : undefined} />
      </div>
      {report.data && (
        <div className="grid lg:grid-cols-2 gap-3">
          <div className={cx(card, 'p-4')}><BarChart label="New sign-ups · last 30 days" data={report.data.series.map((r) => ({ x: r.date.slice(5), y: r.signups }))} format={(n) => String(n)} /></div>
          <div className={cx(card, 'p-4')}><BarChart label="Settled amount · last 30 days" data={report.data.series.map((r) => ({ x: r.date.slice(5), y: r.settledPaise }))} format={(n) => inr(n)} /></div>
        </div>
      )}
      <p className={cx('font-body text-body-sm', textMuted)}>Need more detail? See <button type="button" className={cx('underline', textMain)} onClick={() => navigate('/admin/reports')}>Reports</button> for date ranges and CSV export.</p>
    </>
  );
}
