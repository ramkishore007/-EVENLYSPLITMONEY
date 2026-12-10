/**
 * Admin dashboard API client. Separate axios instance and session from the app user:
 * the admin token is kept in sessionStorage (cleared when the tab closes) and is signed with a
 * different server secret, so an app token can never call admin APIs and vice versa.
 */
import axios, { type AxiosResponse } from 'axios';
import { API_ORIGIN } from '../services/config';

const KEY = 'evenly-admin-token';
export const adminSession = {
  get: () => { try { return sessionStorage.getItem(KEY); } catch { return null; } },
  set: (t: string) => { try { sessionStorage.setItem(KEY, t); } catch { /* ignore */ } },
  clear: () => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
};

export const adminHttp = axios.create({ baseURL: `${API_ORIGIN}/api/admin`, timeout: 30000 });
adminHttp.interceptors.request.use((cfg) => {
  const t = adminSession.get();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});
let onUnauthorized: (() => void) | null = null;
export const setAdminUnauthorized = (fn: () => void) => { onUnauthorized = fn; };
adminHttp.interceptors.response.use((r) => r, (err) => {
  if (err.response?.status === 401 && !String(err.config?.url).includes('/auth/login')) onUnauthorized?.();
  return Promise.reject(err);
});

const d = <T>(p: Promise<AxiosResponse<T>>) => p.then((r) => r.data);
type Q = Record<string, string | number | undefined>;
const clean = (q: Q) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== ''));

export type AdminRole = 'superadmin' | 'admin' | 'support';
export interface AdminAccount { id: string; email: string; name: string; role: AdminRole; status: 'active' | 'disabled'; lastLoginAt: string | null; createdAt: string }
export interface UserBrief { id: string; userCode: string; name: string; phone: string | null; status: string }
export interface Paged<T> { page: number; limit: number; total: number; pages: number; items: T[] }
export interface AdminUserRow extends UserBrief { email: string | null; upiId: string | null; registration: { method?: string; platform?: string; at?: string } | null; loginCount: number; lastLoginAt: string | null; createdAt: string; groupCount: number }
export interface TxRow {
  id: string; createdAt: string; group: { id: string; name: string } | null; from: UserBrief | null; to: UserBrief | null; amountPaise: number; resolvedAmountPaise: number | null;
  status: string; method: string; note: string; utr: string | null; razorpayOrderId: string | null; razorpayPaymentId: string | null; gatewayMethod: string | null;
  payoutStatus: string; payoutReference: string | null; disputeReason: string | null; failureReason: string | null; confirmedAt: string | null;
}
export interface Stats {
  users: { active: number; invited: number; suspended: number; deleted: number; new7: number; new30: number };
  groups: number;
  expenses: { count: number; totalPaise: number };
  payments: { settledCount: number; settledPaise: number; onlinePaise: number; awaitingConfirmation: number; failed: number; disputed: number };
  payouts: { pendingCount: number; pendingPaise: number };
  config: { phoneAuth: string; razorpay: boolean; razorpayRoute: boolean };
}
export interface Report {
  from: string; to: string;
  series: { date: string; signups: number; payments: number; settledPaise: number; onlinePaise: number; expenses: number; expensePaise: number }[];
  totals: { signups: number; payments: number; settledPaise: number; onlinePaise: number; expenses: number; expensePaise: number };
  byMethod: { method: string; count: number; totalPaise: number }[];
  byStatus: { status: string; count: number }[];
  topGroups: { id: string; name: string; expenses: number; totalPaise: number }[];
}
export interface AuditRow { id: string; at: string; adminEmail: string | null; action: string; targetType: string; targetId: string | null; details: unknown; ip: string | null }

/** Download a CSV endpoint with the admin token */
async function download(path: string, q: Q) {
  const r = await adminHttp.get<Blob>(path, { params: clean(q), responseType: 'blob' });
  const m = String(r.headers['content-disposition'] || '').match(/filename="?([^"]+)"?/);
  const url = URL.createObjectURL(r.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = m ? m[1] : 'export.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const AdminApi = {
  login: (email: string, password: string) => d<{ token: string; admin: AdminAccount; permissions: string[] }>(adminHttp.post('/auth/login', { email, password })),
  me: () => d<{ admin: AdminAccount; permissions: string[] }>(adminHttp.get('/auth/me')),
  logout: () => d<{ ok: boolean }>(adminHttp.post('/auth/logout')),
  changePassword: (currentPassword: string, newPassword: string) => d<{ token: string; admin: AdminAccount }>(adminHttp.post('/auth/password', { currentPassword, newPassword })),
  stats: () => d<Stats>(adminHttp.get('/stats')),
  users: (q: Q) => d<Paged<AdminUserRow>>(adminHttp.get('/users', { params: clean(q) })),
  user: (id: string) => d<AdminUserDetail>(adminHttp.get(`/users/${id}`)),
  updateUser: (id: string, body: { name?: string; upiId?: string; razorpayAccountId?: string }) => d<{ ok: boolean }>(adminHttp.patch(`/users/${id}`, body)),
  setUserStatus: (id: string, status: 'active' | 'suspended', reason: string) => d<{ ok: boolean }>(adminHttp.patch(`/users/${id}/status`, { status, reason })),
  forceLogout: (id: string) => d<{ ok: boolean }>(adminHttp.post(`/users/${id}/logout`)),
  deleteUser: (id: string, reason: string) => d<{ ok: boolean }>(adminHttp.delete(`/users/${id}`, { data: { reason } })),
  groups: (q: Q) => d<Paged<{ id: string; name: string; type: string; inviteCode: string; host: UserBrief | null; memberCount: number; expenseCount: number; totalSpentPaise: number; createdAt: string }>>(adminHttp.get('/groups', { params: clean(q) })),
  group: (id: string) => d<AdminGroupDetail>(adminHttp.get(`/groups/${id}`)),
  transactions: (q: Q) => d<Paged<TxRow> & { totalAmountPaise: number }>(adminHttp.get('/transactions', { params: clean(q) })),
  exportTransactions: (q: Q) => download('/transactions/export', q),
  payouts: (status: string) => d<{ status: string; receivers: { receiver: UserBrief & { upiId: string | null }; totalPaise: number; payments: TxRow[] }[] }>(adminHttp.get('/payouts', { params: { status } })),
  markPaidOut: (paymentIds: string[], reference: string) => d<{ updated: number }>(adminHttp.post('/payouts/mark', { paymentIds, reference })),
  reports: (q: Q) => d<Report>(adminHttp.get('/reports', { params: clean(q) })),
  exportReport: (q: Q) => download('/reports/export', q),
  admins: () => d<{ admins: AdminAccount[] }>(adminHttp.get('/admins')),
  createAdmin: (body: { email: string; name: string; role: AdminRole; password: string }) => d<{ admin: AdminAccount }>(adminHttp.post('/admins', body)),
  updateAdmin: (id: string, body: { role?: AdminRole; status?: 'active' | 'disabled'; password?: string }) => d<{ admin: AdminAccount }>(adminHttp.patch(`/admins/${id}`, body)),
  audit: (q: Q) => d<Paged<AuditRow>>(adminHttp.get('/audit', { params: clean(q) })),
};

export interface AdminUserDetail {
  user: UserBrief & { email: string | null; upiId: string | null; razorpayAccountId: string | null; registration: { method?: string; platform?: string; at?: string; ip?: string } | null; loginCount: number; lastLoginAt: string | null; lastLoginPlatform: string | null; createdAt: string; suspendedAt: string | null; suspendedReason: string | null; onboardingCompleted: boolean };
  balances: { owePaise: number; owedPaise: number; netPaise: number };
  rewards: { coins: number; count: number };
  groups: { id: string; name: string; type: string; role: string; status: string; joinedAt: string }[];
  payments: { id: string; group: string; direction: 'in' | 'out'; counterparty: UserBrief | null; amountPaise: number; status: string; method: string; note: string; utr: string | null; razorpayPaymentId: string | null; createdAt: string }[];
  expenses: { id: string; title: string; group: string; amountPaise: number; status: string; isPrivate: boolean; date: string }[];
}
export interface AdminGroupDetail {
  group: { id: string; name: string; type: string; inviteCode: string; host: UserBrief | null; createdAt: string };
  totalSpentPaise: number;
  members: (UserBrief & { role: string; membership: string; netPaise: number })[];
  expenses: { id: string; title: string; amountPaise: number; paidBy: UserBrief | null; status: string; isPrivate: boolean; date: string }[];
  payments: { id: string; from: UserBrief | null; to: UserBrief | null; amountPaise: number; status: string; method: string; createdAt: string }[];
}
