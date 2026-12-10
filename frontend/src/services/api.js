import axios from 'axios';

const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'evenly-token';

/** Only the session token lives in localStorage – all financial data comes from the API. */
export const tokenStore = {
  get() {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  },
  set(t) {
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e) { /* private mode */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  },
};

export const api = axios.create({ baseURL: `${API_ORIGIN}/api`, timeout: 30000 });

api.interceptors.request.use((cfg) => {
  const t = tokenStore.get();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

let unauthorizedHandler = null;
export const setUnauthorizedHandler = (fn) => { unauthorizedHandler = fn; };
api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response && err.response.status === 401 && unauthorizedHandler && !String(err.config && err.config.url).startsWith('/auth/otp')) unauthorizedHandler();
    return Promise.reject(err);
  }
);

export function errMsg(e, fallback = 'Something went wrong. Please try again.') {
  if (e && e.response && e.response.data && e.response.data.error) return e.response.data.error.message;
  if (e && e.request && !e.response) return 'Network error – check your connection and try again.';
  return (e && e.message) || fallback;
}
export const errCode = (e) => e && e.response && e.response.data && e.response.data.error && e.response.data.error.code;
export const errDetails = (e) => e && e.response && e.response.data && e.response.data.error && e.response.data.error.details;

/** Absolute URL for files served by the API (avatars) */
export const assetUrl = (p) => (!p ? null : /^https?:/.test(p) ? p : `${API_ORIGIN}${p}`);
export const socketOrigin = () => API_ORIGIN || undefined;

const d = (p) => p.then((r) => r.data);

function multipart(data, files) {
  if (!files || !files.length) return data;
  const fd = new FormData();
  fd.append('data', JSON.stringify(data));
  files.forEach((f) => fd.append('attachments', f));
  return fd;
}

export const Auth = {
  providers: () => d(api.get('/auth/providers')),
  requestOtp: (phone) => d(api.post('/auth/otp/request', { phone })),
  verifyOtp: (phone, otp) => d(api.post('/auth/otp/verify', { phone, otp })),
  google: (credential) => d(api.post('/auth/google', { credential })),
  apple: (idToken, name) => d(api.post('/auth/apple', { idToken, name })),
  me: () => d(api.get('/auth/me')),
};

export const Users = {
  update: (body) => d(api.patch('/users/me', body)),
  avatar: (file) => {
    const fd = new FormData();
    fd.append('avatar', file);
    return d(api.post('/users/me/avatar', fd));
  },
  onboarding: (completed) => d(api.patch('/users/me/onboarding', { completed })),
  tour: (completed) => d(api.patch('/users/me/tour', { completed })),
  dashboard: () => d(api.get('/users/me/dashboard')),
  exportData: (format) => api.get(`/users/me/export?format=${format}`, { responseType: 'blob' }),
  remove: () => d(api.delete('/users/me')),
  contacts: () => d(api.get('/users/contacts')),
};

export const Prefs = {
  get: () => d(api.get('/preferences')),
  update: (body) => d(api.patch('/preferences', body)),
};

export const Groups = {
  list: () => d(api.get('/groups')),
  create: (body) => d(api.post('/groups', body)),
  get: (id) => d(api.get(`/groups/${id}`)),
  update: (id, body) => d(api.patch(`/groups/${id}`, body)),
  addMember: (id, body) => d(api.post(`/groups/${id}/members`, body)),
  removeMember: (id, userId) => d(api.delete(`/groups/${id}/members/${userId}`)),
  pin: (id, pinned) => d(api.put(`/groups/${id}/pin`, { pinned })),
  tracker: (id) => d(api.get(`/groups/${id}/tracker`)),
  summary: (id) => d(api.get(`/groups/${id}/settlement-summary`)),
  invite: (code) => d(api.get(`/groups/invite/${code}`)),
  join: (code) => d(api.post(`/groups/join/${code}`)),
};

export const Expenses = {
  create: (data, files) => d(api.post('/expenses', multipart(data, files))),
  get: (id) => d(api.get(`/expenses/${id}`)),
  update: (id, data, files) => d(api.put(`/expenses/${id}`, multipart(data, files))),
  correct: (id, data, files) => d(api.post(`/expenses/${id}/correction`, multipart(data, files))),
  remove: (id, reason) => d(api.delete(`/expenses/${id}`, { data: { reason } })),
  audit: (id) => d(api.get(`/expenses/${id}/audit`)),
  attachment: (id, attId) => api.get(`/expenses/${id}/attachments/${attId}`, { responseType: 'blob' }).then((r) => r.data),
};

export const Payments = {
  balances: () => d(api.get('/balances')),
  intent: (body) => d(api.post('/payments/intent', body)),
  cash: (body) => d(api.post('/payments/cash', body)),
  get: (id) => d(api.get(`/payments/${id}`)),
  submit: (id, utr) => d(api.post(`/payments/${id}/submit`, { utr })),
  confirm: (id) => d(api.post(`/payments/${id}/confirm`)),
  dispute: (id, reason) => d(api.post(`/payments/${id}/dispute`, { reason })),
  resolve: (id, amount, note) => d(api.post(`/payments/${id}/resolve`, { amount, note })),
  resubmit: (id, body) => d(api.post(`/payments/${id}/resubmit`, body)),
  cancel: (id) => d(api.post(`/payments/${id}/cancel`)),
};

export const Activity = { list: () => d(api.get('/activity')) };
export const Rewards = { get: () => d(api.get('/rewards')) };
export const Notifications = {
  list: () => d(api.get('/notifications')),
  read: (id) => d(api.post(`/notifications/${id}/read`)),
  readAll: () => d(api.post('/notifications/read-all')),
};
export const Chats = {
  list: () => d(api.get('/chats')),
  direct: (userId) => d(api.post('/chats/direct', { userId })),
  messages: (id, before) => d(api.get(`/chats/${id}/messages`, { params: before ? { before } : {} })),
  send: (id, text) => d(api.post(`/chats/${id}/messages`, { text })),
  pin: (id, pinned) => d(api.put(`/chats/${id}/pin`, { pinned })),
};
export const Reminders = {
  get: () => d(api.get('/reminders')),
  save: (body) => d(api.post('/reminders', body)),
  sendNow: (body) => d(api.post('/reminders/send', body)),
  remove: (id) => d(api.delete(`/reminders/${id}`)),
};
export const Ocr = {
  status: () => d(api.get('/uploads/ocr/status')),
  scan: (file) => {
    const fd = new FormData();
    fd.append('receipt', file);
    return d(api.post('/uploads/ocr/scan', fd, { timeout: 120000 }));
  },
};
