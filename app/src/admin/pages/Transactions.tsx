import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Search } from 'lucide-react';
import { AdminApi, type TxRow } from '../api';
import { useAdmin } from '../AdminAuthContext';
import { DataTable, FilterDate, FilterSelect, Loading, PageTitle, Pager, Status, fmtDT, useAdminData, useDebounced } from '../ui';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { errMsg } from '../../services/http';
import { inr } from '../../utils/money';
import { btnOutline, cx, input, textMain, textMuted } from '../../styles/ui';

/** Transaction monitoring: every payment between users, with gateway references and payout state */
export default function AdminTransactions() {
  const { can } = useAdmin();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [payout, setPayout] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<TxRow | null>(null);
  const dq = useDebounced(q);
  const dmin = useDebounced(min);
  const dmax = useDebounced(max);
  const filters = { q: dq, status, method, payout, from, to, min: dmin, max: dmax };
  const list = useAdminData(() => AdminApi.transactions({ ...filters, page }), [dq, status, method, payout, from, to, dmin, dmax, page]);
  const reset = (fn: (v: string) => void) => (v: string) => { fn(v); setPage(1); };

  const exportCsv = async () => {
    try { await AdminApi.exportTransactions(filters); } catch (e) { toast(errMsg(e)); }
  };

  return (
    <>
      <PageTitle
        title="Transactions"
        sub="Search by UTR, Razorpay payment/order ID, note, user name, mobile or user ID"
        actions={can('transactions:export') && <button type="button" onClick={() => void exportCsv()} className={cx(btnOutline, 'px-4 text-label-md inline-flex items-center gap-2')}><Download size={16} aria-hidden="true" /> Export CSV</button>}
      />
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className={cx('absolute left-3.5 top-1/2 -translate-y-1/2', textMuted)} aria-hidden="true" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search transactions…" aria-label="Search transactions" className={cx(input, '!rounded-full pl-10')} />
        </div>
        <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[['', 'All statuses'], ['initiated', 'Initiated'], ['awaiting_confirmation', 'Awaiting confirmation'], ['confirmed', 'Confirmed'], ['disputed', 'Disputed'], ['resolved', 'Resolved'], ['failed', 'Failed'], ['cancelled', 'Cancelled']]} />
        <FilterSelect label="Method" value={method} onChange={reset(setMethod)} options={[['', 'All methods'], ['razorpay', 'Razorpay (online)'], ['upi', 'UPI app'], ['cash', 'Cash']]} />
        <FilterSelect label="Payout" value={payout} onChange={reset(setPayout)} options={[['', 'Any payout'], ['pending', 'Payout pending'], ['paid_out', 'Paid out'], ['routed', 'Routed'], ['not_applicable', 'Not applicable']]} />
        <FilterDate label="From" value={from} onChange={reset(setFrom)} />
        <FilterDate label="To" value={to} onChange={reset(setTo)} />
        <input value={min} onChange={(e) => { setMin(e.target.value); setPage(1); }} placeholder="Min ₹" aria-label="Minimum amount" inputMode="decimal" className={cx(input, '!w-24 px-3 py-2')} />
        <input value={max} onChange={(e) => { setMax(e.target.value); setPage(1); }} placeholder="Max ₹" aria-label="Maximum amount" inputMode="decimal" className={cx(input, '!w-24 px-3 py-2')} />
      </div>
      {list.data ? (
        <>
          <p className={cx('font-body text-body-md', textMuted)}>Total of matching transactions: <span className={cx('font-title', textMain)}>{inr(list.data.totalAmountPaise, { decimals: true })}</span></p>
          <DataTable rows={list.data.items} rowKey={(t) => t.id} onRowClick={setDetail} empty="No transactions match these filters" columns={[
            { key: 'd', header: 'Date', render: (t) => fmtDT(t.createdAt) },
            { key: 'f', header: 'From', render: (t) => t.from?.name || '—' },
            { key: 't', header: 'To', render: (t) => t.to?.name || '—' },
            { key: 'g', header: 'Group', render: (t) => t.group?.name || '—' },
            { key: 'a', header: 'Amount', render: (t) => inr(t.amountPaise, { decimals: true }), className: 'text-right tabular-nums' },
            { key: 'm', header: 'Method', render: (t) => (t.method === 'razorpay' ? `online${t.gatewayMethod ? ` · ${t.gatewayMethod}` : ''}` : t.method) },
            { key: 's', header: 'Status', render: (t) => <Status value={t.status} /> },
            { key: 'p', header: 'Payout', render: (t) => (t.payoutStatus === 'not_applicable' ? '—' : <Status value={t.payoutStatus} />) },
          ]} />
          <Pager page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={setPage} />
        </>
      ) : <Loading error={list.error} reload={list.reload} />}

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Transaction">
        {detail && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 font-body text-body-sm">
            {([
              ['ID', detail.id], ['Created', fmtDT(detail.createdAt)], ['Confirmed', fmtDT(detail.confirmedAt)],
              ['From', detail.from ? <Link key="f" className="underline" to={`/admin/users/${detail.from.id}`}>{detail.from.name} · {detail.from.userCode}</Link> : '—'],
              ['To', detail.to ? <Link key="t" className="underline" to={`/admin/users/${detail.to.id}`}>{detail.to.name} · {detail.to.userCode}</Link> : '—'],
              ['Group', detail.group?.name || '—'], ['Amount', inr(detail.amountPaise, { decimals: true })],
              ['Agreed (resolved)', detail.resolvedAmountPaise != null ? inr(detail.resolvedAmountPaise, { decimals: true }) : '—'],
              ['Status', <Status key="s" value={detail.status} />], ['Method', detail.method], ['Note', detail.note],
              ['UTR', detail.utr || '—'], ['Razorpay order', detail.razorpayOrderId || '—'], ['Razorpay payment', detail.razorpayPaymentId || '—'],
              ['Payout', `${detail.payoutStatus}${detail.payoutReference ? ` · ${detail.payoutReference}` : ''}`],
              ['Dispute reason', detail.disputeReason || '—'], ['Failure reason', detail.failureReason || '—'],
            ] as [string, React.ReactNode][]).map(([k, v]) => (
              <div key={k} className="contents"><dt className={textMuted}>{k}</dt><dd className={cx('break-all', textMain)}>{v}</dd></div>
            ))}
          </dl>
        )}
      </Modal>
    </>
  );
}
