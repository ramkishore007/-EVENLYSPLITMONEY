/**
 * Typed API surface used by every screen. No component imports axios directly.
 * The same functions work against the real backend or the demo data source (see http.ts).
 */
import type { AxiosResponse } from 'axios';
import { http } from './http';
import type {
  ActivityItem, AuditEntry, Balances, ChatMessage, ChatSummary, Contact, Dashboard, Expense, ExpenseInput,
  GroupCard, GroupDetail, NotificationItem, NotificationPrefs, OcrResult, OtpRequestResult, Payment, Preferences,
  Providers, ReminderData, CoverPreset, MemberProfile, AutoReminderData, AutoReminderRule, RewardsData, SelfUser, SessionPayload, SettlementSummaryData, Tracker, PublicUser, ContactMatch, RazorpayOrder,
} from '../types/api';

type GroupImages = { photoUrl: string | null; coverUrl: string | null; coverPreset?: CoverPreset | null };

const d = <T>(p: Promise<AxiosResponse<T>>): Promise<T> => p.then((r) => r.data);

function multipart(data: object, files?: File[]): object | FormData {
  if (!files || !files.length) return data;
  const fd = new FormData();
  fd.append('data', JSON.stringify(data));
  files.forEach((f) => fd.append('attachments', f));
  return fd;
}

export const Auth = {
  providers: () => d<Providers>(http.get('/auth/providers')),
  requestOtp: (phone: string) => d<OtpRequestResult>(http.post('/auth/otp/request', { phone })),
  verifyOtp: (phone: string, otp: string) => d<SessionPayload>(http.post('/auth/otp/verify', { phone, otp })),
  firebase: (idToken: string) => d<SessionPayload>(http.post('/auth/firebase', { idToken })),
  google: (credential: string) => d<SessionPayload>(http.post('/auth/google', { credential })),
  apple: (idToken: string, name?: string) => d<SessionPayload>(http.post('/auth/apple', { idToken, name })),
  me: () => d<{ user: SelfUser; preferences: Preferences }>(http.get('/auth/me')),
};

export const Users = {
  update: (body: { name?: string; upiId?: string }) => d<{ user: SelfUser }>(http.patch('/users/me', body)),
  avatar: (file: File) => {
    const fd = new FormData();
    fd.append('avatar', file);
    return d<{ user: SelfUser }>(http.post('/users/me/avatar', fd));
  },
  onboarding: (completed: boolean) => d<{ user: SelfUser }>(http.patch('/users/me/onboarding', { completed })),
  tour: (completed: boolean) => d<{ user: SelfUser }>(http.patch('/users/me/tour', { completed })),
  dashboard: () => d<Dashboard>(http.get('/users/me/dashboard')),
  exportData: (format: 'csv' | 'json') => http.get<Blob>(`/users/me/export?format=${format}`, { responseType: 'blob' }),
  remove: () => d<{ ok: boolean }>(http.delete('/users/me')),
  contacts: () => d<{ contacts: Contact[] }>(http.get('/users/contacts')),
  /** Which of these phone numbers (from the device address book) are on EVENLY */
  lookup: (phones: string[]) => d<{ matches: ContactMatch[]; checked: number }>(http.post('/users/lookup', { phones })),
};

export const Prefs = {
  get: () => d<Preferences & { notifications: NotificationPrefs }>(http.get('/preferences')),
  update: (body: Partial<{ theme: string; language: string; notifications: Partial<NotificationPrefs> }>) =>
    d<Preferences & { notifications: NotificationPrefs }>(http.patch('/preferences', body)),
};

export const Groups = {
  list: () => d<{ groups: GroupCard[] }>(http.get('/groups')),
  create: (body: { name: string; type: string; members: { name?: string; phone: string }[]; memberIds: string[] }) =>
    d<{ group: { id: string; name: string; inviteCode: string; inviteLink: string } }>(http.post('/groups', body)),
  get: (id: string) => d<GroupDetail>(http.get(`/groups/${id}`)),
  addMember: (id: string, body: { name?: string; phone: string }) => d<{ member: PublicUser }>(http.post(`/groups/${id}/members`, body)),
  addMembersBulk: (id: string, members: { name?: string; phone: string }[]) =>
    d<{ added: (PublicUser & { invited: boolean })[]; already: PublicUser[]; inviteLink: string }>(http.post(`/groups/${id}/members/bulk`, { members })),
  pin: (id: string, pinned: boolean) => d<{ pinned: boolean }>(http.put(`/groups/${id}/pin`, { pinned })),
  update: (id: string, body: { name?: string; type?: string }) => d<{ group: { id: string; name: string; type: string } }>(http.patch(`/groups/${id}`, body)),
  /** Profile of a member of this group (tap a picture): name, EVENLY ID, UPI ID, balance with you */
  member: (id: string, userId: string) => d<{ profile: MemberProfile }>(http.get(`/groups/${id}/members/${userId}`)),
  removeMember: (id: string, userId: string) => d<{ ok: boolean }>(http.delete(`/groups/${id}/members/${userId}`)),
  transferHost: (id: string, userId: string) => d<{ ok: boolean; hostId: string }>(http.put(`/groups/${id}/host`, { userId })),
  /** Host only. kind 'photo' = group DP, 'cover' = banner */
  uploadImage: (id: string, kind: 'photo' | 'cover', file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return d<GroupImages>(http.put(`/groups/${id}/${kind}`, fd));
  },
  removeImage: (id: string, kind: 'photo' | 'cover') => d<GroupImages>(http.delete(`/groups/${id}/${kind}`)),
  /** Host only: use one of the built-in illustrated covers instead of a photo */
  setCoverPreset: (id: string, preset: CoverPreset) => d<GroupImages>(http.put(`/groups/${id}/cover-preset`, { preset })),
  /** Ask a member who has no UPI ID to add one (they get a notification) */
  requestUpi: (id: string, userId: string) => d<{ ok: boolean }>(http.post(`/groups/${id}/members/${userId}/request-upi`)),
  autoReminder: (id: string) => d<AutoReminderData>(http.get(`/groups/${id}/auto-reminder`)),
  saveAutoReminder: (id: string, rule: AutoReminderRule) => d<AutoReminderData>(http.put(`/groups/${id}/auto-reminder`, rule)),
  tracker: (id: string) => d<Tracker>(http.get(`/groups/${id}/tracker`)),
  summary: (id: string) => d<SettlementSummaryData>(http.get(`/groups/${id}/settlement-summary`)),
  invite: (code: string) => d<{ group: { id: string; name: string; type: string; memberCount: number; hostName: string }; alreadyMember: boolean }>(http.get(`/groups/invite/${code}`)),
  join: (code: string) => d<{ group: { id: string; name: string } }>(http.post(`/groups/join/${code}`)),
};

export const Expenses = {
  create: (data: ExpenseInput, files?: File[]) => d<{ expense: Expense; reward: { coins: number } | null }>(http.post('/expenses', multipart(data, files))),
  get: (id: string) => d<{ expense: Expense }>(http.get(`/expenses/${id}`)),
  update: (id: string, data: ExpenseInput, files?: File[]) => d<{ expense: Expense }>(http.put(`/expenses/${id}`, multipart(data, files))),
  correct: (id: string, data: ExpenseInput, files?: File[]) => d<{ expense: Expense }>(http.post(`/expenses/${id}/correction`, multipart(data, files))),
  remove: (id: string, reason: string) => d<{ ok: boolean }>(http.delete(`/expenses/${id}`, { data: { reason } })),
  audit: (id: string) => d<{ entries: AuditEntry[] }>(http.get(`/expenses/${id}/audit`)),
  attachment: (id: string, attId: string) => d<Blob>(http.get(`/expenses/${id}/attachments/${attId}`, { responseType: 'blob' })),
};

export const Payments = {
  balances: () => d<Balances>(http.get('/balances')),
  /** payeeUpiId: only when the receiver has no UPI ID and the payer enters the one they know */
  intent: (body: { groupId: string; toUserId: string; amount: string; note: string; payeeUpiId?: string }) => d<{ payment: Payment }>(http.post('/payments/intent', body)),
  cash: (body: { groupId: string; toUserId: string; amount: string; note: string }) => d<{ payment: Payment }>(http.post('/payments/cash', body)),
  get: (id: string) => d<{ payment: Payment }>(http.get(`/payments/${id}`)),
  /** "I've paid" after returning from the UPI app; the 12-digit UTR is optional */
  submit: (id: string, utr?: string) => d<{ payment: Payment }>(http.post(`/payments/${id}/submit`, utr ? { utr } : {})),
  confirm: (id: string) => d<{ payment: Payment }>(http.post(`/payments/${id}/confirm`)),
  dispute: (id: string, reason: string) => d<{ payment: Payment }>(http.post(`/payments/${id}/dispute`, { reason })),
  resolve: (id: string, amount: string, note?: string) => d<{ payment: Payment }>(http.post(`/payments/${id}/resolve`, { amount, note })),
  resubmit: (id: string, body: { note: string; amount?: string; utr?: string }) => d<{ payment: Payment }>(http.post(`/payments/${id}/resubmit`, body)),
  cancel: (id: string) => d<{ payment: Payment }>(http.post(`/payments/${id}/cancel`)),
  razorpayOrder: (body: { groupId: string; toUserId: string; amount: string; note: string }) => d<RazorpayOrder>(http.post('/payments/razorpay/order', body)),
  razorpayVerify: (body: { paymentId: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) => d<{ payment: Payment }>(http.post('/payments/razorpay/verify', body)),
  razorpayFailed: (id: string, reason: string) => d<{ ok: boolean }>(http.post(`/payments/razorpay/${id}/failed`, { reason })),
};

export const Activity = { list: () => d<{ items: ActivityItem[] }>(http.get('/activity')) };
export const Rewards = { get: () => d<RewardsData>(http.get('/rewards')) };
export const Notifications = {
  list: () => d<{ unread: number; items: NotificationItem[] }>(http.get('/notifications')),
  read: (id: string) => d<{ ok: boolean }>(http.post(`/notifications/${id}/read`)),
  readAll: () => d<{ ok: boolean }>(http.post('/notifications/read-all')),
};
export const Chats = {
  list: () => d<{ chats: ChatSummary[] }>(http.get('/chats')),
  direct: (userId: string) => d<{ chat: { id: string } }>(http.post('/chats/direct', { userId })),
  messages: (id: string) => d<{ chat: { id: string; type: 'group' | 'direct'; title: string; groupId: string | null }; messages: ChatMessage[] }>(http.get(`/chats/${id}/messages`)),
  send: (id: string, text: string) => d<{ message: ChatMessage }>(http.post(`/chats/${id}/messages`, { text })),
  pin: (id: string, pinned: boolean) => d<{ pinned: boolean }>(http.put(`/chats/${id}/pin`, { pinned })),
};
type ReminderBody = { debtorId: string; groupId: string; frequency: string; tone: string };
export const Reminders = {
  get: () => d<ReminderData>(http.get('/reminders')),
  save: (body: ReminderBody) => d<{ ok: boolean }>(http.post('/reminders', body)),
  sendNow: (body: ReminderBody) => d<{ message: string; whatsappUrl: string }>(http.post('/reminders/send', body)),
  remove: (id: string) => d<{ ok: boolean }>(http.delete(`/reminders/${id}`)),
};
export const Ocr = {
  status: () => d<{ provider: string; available: boolean }>(http.get('/uploads/ocr/status')),
  scan: (file: File) => {
    const fd = new FormData();
    fd.append('receipt', file);
    return d<OcrResult>(http.post('/uploads/ocr/scan', fd, { timeout: 120000 }));
  },
};
export { errMsg, errCode, errDetails, assetUrl } from './http';
