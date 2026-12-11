/**
 * DEMO SERVER – answers the same REST routes as the real backend, from in-memory demo data.
 * It applies the same rules (exact splits, privacy, host-only edits, receiver confirmation,
 * one-time rewards) so the demo behaves like the real app. Nothing is persisted.
 */
import { createDemoDB, defaultPrefs, type DAutoReminder, REWARD_COINS, REWARD_THRESHOLD_PAISE, type DemoDB, type DExpense, type DPayment, type DUser } from './data';
import { computeSplit } from '../../utils/splits';
import { computeNetBalances, computePairwiseCount, simplifyDebts } from '../../utils/ledger';
import { tryPaise, inr } from '../../utils/money';
import type { SplitMode } from '../../types/api';

export class DemoError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'DEMO_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status: number, message: string, code?: string): never => { throw new DemoError(status, message, code); };

export interface DemoRequest { method: string; path: string; query: Record<string, string>; body: Record<string, unknown>; files: File[]; token: string | null }
export interface DemoResponse { status?: number; data: unknown; headers?: Record<string, string> }

/*
 * Demo data survives page reloads within the same tab via sessionStorage (cleared when the tab
 * closes). It is demo-only and never mixed with real API data. Attachment files and uploaded
 * avatars are kept in memory only, so they are dropped on reload.
 */
const STORE_KEY = 'evenly-demo-db';
function loadDB(): DemoDB {
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as DemoDB;
      saved.users.forEach((u) => { if (u.avatarUrl?.startsWith('blob:')) u.avatarUrl = null; });
      saved.groups.forEach((g) => { if (g.photoUrl?.startsWith('blob:')) g.photoUrl = null; if (g.coverUrl?.startsWith('blob:')) g.coverUrl = null; });
      return saved;
    }
  } catch { /* corrupt or unavailable → fresh demo */ }
  return createDemoDB();
}
function saveDB() {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(db, (k, v) => (k === 'blob' ? undefined : v)));
  } catch { /* storage full or unavailable – demo continues in memory */ }
}
let db: DemoDB = loadDB();
export const resetDemo = () => {
  db = createDemoDB();
  try { sessionStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
};

const id = (p: string) => `${p}${++db.seq}`;
const now = () => Date.now();
const pub = (u?: DUser | null) => (u ? { id: u.id, name: u.name, avatarUrl: u.avatarUrl, status: u.status } : null);
const userById = (uid: string) => db.users.find((u) => u.id === uid) || null;
const self = (u: DUser) => ({ id: u.id, name: u.name, phone: u.phone ? `+91${u.phone}` : null, email: null, upiId: u.upiId, avatarUrl: u.avatarUrl, onboardingCompleted: u.onboardingCompleted, tourCompleted: u.tourCompleted });
const prefs = (uid: string) => (db.prefs[uid] ||= defaultPrefs());
const memberOf = (gid: string, uid: string) => db.members.find((m) => m.group === gid && m.user === uid);
const groupMembers = (gid: string) => db.members.filter((m) => m.group === gid).sort((a, b) => a.joinedAt - b.joinedAt);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Group photo, cover photo, or the built-in cover illustration the host picked */
function groupImages(g: { photoUrl?: string | null; coverUrl?: string | null; coverImageUrl: string | null; coverPreset?: string | null }) {
  const coverUrl = g.coverUrl || g.coverImageUrl || null;
  return { photoUrl: g.photoUrl || null, coverUrl, coverPreset: coverUrl ? null : g.coverPreset || null };
}

function requireMember(gid: string, uid: string) {
  const g = db.groups.find((x) => x.id === gid);
  const m = g && memberOf(gid, uid);
  if (!g || !m) fail(404, 'Group not found', 'NOT_FOUND');
  return { g: g!, isHost: m!.role === 'host' };
}
const canSee = (e: DExpense, uid: string, isHost: boolean) => !e.isPrivate || isHost || e.paidBy === uid || e.createdBy === uid || e.shares.some((s) => s.userId === uid);

function ledger(gid: string) {
  const ex = db.expenses.filter((e) => e.group === gid && e.status === 'active');
  const E = ex.map((e) => ({ id: e.id, paidBy: e.paidBy, amountPaise: e.amountPaise }));
  const S = ex.flatMap((e) => e.shares.map((s) => ({ expenseId: e.id, userId: s.userId, amountPaise: s.amountPaise })));
  const P = db.payments.filter((p) => p.group === gid);
  const net = computeNetBalances(E, S, P);
  return { net, plan: simplifyDebts(net), total: E.reduce((a, e) => a + e.amountPaise, 0), count: E.length, pairwise: computePairwiseCount(E, S, P) };
}
const outstanding = (gid: string, from: string, to: string) => ledger(gid).plan.find((e) => e.from === from && e.to === to)?.amountPaise || 0;

function notify(uids: string[], n: { type: string; title: string; body: string; link: string }, exclude?: string) {
  [...new Set(uids)].filter((u) => u !== exclude).forEach((u) => db.notifications.push({ id: id('n'), user: u, ...n, readAt: null, createdAt: now() }));
}
function reward(user: string, sourceType: 'expense' | 'payment', sourceId: string, group: string, amountPaise: number, description: string) {
  if (amountPaise <= REWARD_THRESHOLD_PAISE || db.rewards.some((r) => r.user === user && r.sourceType === sourceType && r.sourceId === sourceId)) return null;
  const r = { id: id('r'), user, sourceType, sourceId, group, amountPaise, coins: REWARD_COINS, status: 'credited' as const, description, reversalReason: null, createdAt: now() };
  db.rewards.push(r);
  return r;
}
const coins = (uid: string) => db.rewards.filter((r) => r.user === uid && r.status === 'credited').reduce((a, r) => a + r.coins, 0);

function groupCards(uid: string) {
  const pinned = prefs(uid).pinnedGroups;
  return db.members.filter((m) => m.user === uid).map((m) => {
    const g = db.groups.find((x) => x.id === m.group)!;
    const L = ledger(g.id);
    return { id: g.id, name: g.name, type: g.type, coverImageUrl: g.coverImageUrl, ...groupImages(g), memberPreview: groupMembers(g.id).slice(0, 4).map((x) => pub(userById(x.user))).filter(Boolean), memberCount: groupMembers(g.id).length, totalSpentPaise: L.total, expenseCount: L.count, myNetPaise: L.net.get(uid) || 0, pinned: pinned.includes(g.id), isHost: m.role === 'host', updatedAt: g.updatedAt };
  }).sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : a.pinned ? pinned.indexOf(a.id) - pinned.indexOf(b.id) : b.updatedAt - a.updatedAt));
}

function overview(uid: string) {
  const edges: { groupId: string; groupName: string; from: string; to: string; amountPaise: number }[] = [];
  db.members.filter((m) => m.user === uid).forEach((m) => {
    const g = db.groups.find((x) => x.id === m.group)!;
    ledger(g.id).plan.forEach((e) => { if (e.from === uid || e.to === uid) edges.push({ groupId: g.id, groupName: g.name, ...e }); });
  });
  const awaiting = db.payments.filter((p) => (p.from === uid || p.to === uid) && p.status === 'awaiting_confirmation');
  const owe = edges.filter((e) => e.from === uid).reduce((a, e) => a + e.amountPaise, 0);
  const owed = edges.filter((e) => e.to === uid).reduce((a, e) => a + e.amountPaise, 0);
  return { edges, owe, owed, pendingCount: awaiting.length, pendingAmount: awaiting.reduce((a, p) => a + p.amountPaise, 0) };
}

const groupName = (gid: string) => db.groups.find((g) => g.id === gid)?.name || '';
const paymentDate = (p: DPayment) => new Date(p.date).toISOString();
function paymentOut(p: DPayment) {
  const to = userById(p.to);
  const payTo = p.upiIdUsed || to?.upiId || null;
  const upiUrl = p.status === 'initiated' && payTo
    ? `upi://pay?${new URLSearchParams({ pa: payTo, pn: to?.name || 'EVENLY member', am: (p.amountPaise / 100).toFixed(2), cu: 'INR', tn: p.note.slice(0, 80), tr: `EVN${p.id}` }).toString()}`
    : null;
  return { id: p.id, groupId: p.group, groupName: groupName(p.group), from: pub(userById(p.from)), to: pub(to), toUpiId: payTo, amountPaise: p.amountPaise, resolvedAmountPaise: p.resolvedAmountPaise, method: p.method, note: p.note, utr: p.utr, status: p.status, disputeReason: p.disputeReason, date: paymentDate(p), upiUrl };
}

function expenseOut(e: DExpense, uid: string, isHost: boolean) {
  return {
    id: e.id, groupId: e.group, groupName: groupName(e.group), title: e.title, amountPaise: e.amountPaise, paidBy: pub(userById(e.paidBy)), createdBy: pub(userById(e.createdBy)),
    date: e.date, category: e.category, notes: e.notes, splitMode: e.splitMode, isPrivate: e.isPrivate, status: e.status, source: e.source,
    participants: e.shares.map((s) => ({ user: pub(userById(s.userId)), amountPaise: s.amountPaise, inputValue: s.inputValue })),
    mySharePaise: e.shares.find((s) => s.userId === uid)?.amountPaise || 0,
    attachments: e.attachments.map((a) => ({ id: a.id, originalName: a.originalName, mimeType: a.mimeType, size: a.size })),
    canEdit: isHost && e.status === 'active', correctionOf: e.correctionOf, correctedBy: e.correctedBy, deleteReason: e.deleteReason,
  };
}

function validNote(v: unknown, what = 'Notes') {
  const n = str(v);
  if (n.length < 2) fail(400, `${what} are required (at least 2 characters)`, 'VALIDATION_ERROR');
  return n.slice(0, 200);
}

function prepareExpense(body: Record<string, unknown>, gid: string) {
  const members = groupMembers(gid).map((m) => m.user);
  const title = str(body.title);
  if (!title) fail(400, 'Expense title is required', 'VALIDATION_ERROR');
  const total = tryPaise(body.amount as string);
  if (!total) fail(400, 'Enter an amount greater than 0 with at most 2 decimals', 'VALIDATION_ERROR');
  const paidBy = str(body.paidBy);
  if (!members.includes(paidBy)) fail(400, 'The payer must be a member of this group');
  const parts = (body.participants as { userId: string; value?: string }[]) || [];
  if (!parts.length) fail(400, 'Select at least 1 member');
  if (parts.some((p) => !members.includes(p.userId))) fail(400, 'Every participant must be a member of this group');
  let shares;
  try {
    shares = computeSplit(total!, body.splitMode as SplitMode, parts.map((p) => ({ userId: p.userId, value: p.value === undefined ? undefined : String(p.value) })));
  } catch (e) {
    fail(400, (e as Error).message, 'SPLIT_INVALID');
  }
  return { title: title.slice(0, 80), total: total!, paidBy, shares: shares!, notes: validNote(body.notes), date: new Date(`${str(body.date).slice(0, 10)}T12:00:00`).toISOString(), category: str(body.category) || 'Other', splitMode: body.splitMode as SplitMode, isPrivate: !!body.isPrivate, source: (body.source === 'ocr' ? 'ocr' : 'manual') as 'ocr' | 'manual' };
}

function filesToAttachments(files: File[]) {
  return files.map((f) => {
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(f.type)) fail(400, 'Only JPG, JPEG, PNG or PDF files are allowed', 'INVALID_FILE');
    if (f.size > 5 * 1024 * 1024) fail(400, 'File is larger than 5 MB', 'FILE_TOO_LARGE');
    return { id: id('att'), originalName: f.name, mimeType: f.type as 'image/jpeg', size: f.size, blob: f as Blob };
  });
}

const locked = (e: DExpense) => {
  const people = [e.paidBy, ...e.shares.map((s) => s.userId)];
  return db.payments.some((p) => p.group === e.group && ['confirmed', 'resolved'].includes(p.status) && p.date >= e.createdAt && (people.includes(p.from) || people.includes(p.to)));
};

type Handler = (req: DemoRequest & { uid: string; me: DUser; params: string[] }) => DemoResponse['data'] | DemoResponse;
const routes: [string, RegExp, Handler, boolean?][] = [];
const on = (method: string, pattern: string, h: Handler, publicRoute = false) =>
  routes.push([method, new RegExp(`^${pattern.replace(/:\w+/g, '([^/]+)')}$`), h, publicRoute]);

/* ── Auth ── */
on('GET', '/auth/providers', () => ({ otp: { mode: 'demo', length: 4, resendSeconds: 30 }, google: null, apple: null }), true);
on('POST', '/auth/otp/request', ({ body }) => {
  const digits = str(body.phone).replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) fail(400, 'phone: Enter a valid 10-digit Indian mobile number', 'VALIDATION_ERROR');
  return { message: 'OTP sent', phone: `+91${digits}`, resendIn: 30, length: 4, devOtp: '1234' };
}, true);
on('POST', '/auth/otp/verify', ({ body }) => {
  if (str(body.otp) !== '1234') fail(400, 'Wrong OTP. In the demo the code is 1234.', 'OTP_INVALID');
  const digits = str(body.phone).replace(/\D/g, '').slice(-10);
  // Demo: a demo member's number signs in as that member; any other number signs in as Ram
  const u = db.users.find((x) => x.phone === digits) || userById('ram')!;
  return { token: `demo:${u.id}`, user: self(u), preferences: { theme: prefs(u.id).theme, language: prefs(u.id).language }, isNewUser: false };
}, true);
on('GET', '/auth/me', ({ me }) => ({ user: self(me), preferences: { theme: prefs(me.id).theme, language: prefs(me.id).language } }));

/* ── Users & preferences ── */
on('PATCH', '/users/me', ({ me, body }) => {
  if (body.name !== undefined) { if (str(body.name).length < 2) fail(400, 'Name must be at least 2 characters'); me.name = str(body.name); }
  if (body.upiId !== undefined) {
    const v = str(body.upiId);
    if (v && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(v)) fail(400, 'Enter a valid UPI ID, e.g. name@okicici');
    me.upiId = v;
  }
  return { user: self(me) };
});
on('POST', '/users/me/avatar', ({ me, files }) => {
  const f = files[0];
  if (!f || !['image/jpeg', 'image/png'].includes(f.type)) fail(400, 'Choose a JPG or PNG photo');
  me.avatarUrl = URL.createObjectURL(f);
  return { user: self(me) };
});
on('PATCH', '/users/me/onboarding', ({ me, body }) => { me.onboardingCompleted = !!body.completed; return { user: self(me) }; });
on('PATCH', '/users/me/tour', ({ me, body }) => { me.tourCompleted = !!body.completed; return { user: self(me) }; });
on('GET', '/users/me/dashboard', ({ uid }) => {
  const o = overview(uid);
  const groups = groupCards(uid);
  return { netPaise: o.owed - o.owe, owePaise: o.owe, owedPaise: o.owed, pendingCount: o.pendingCount, pendingAmountPaise: o.pendingAmount, activeGroupCount: groups.length, groups, coins: coins(uid), unreadNotifications: db.notifications.filter((n) => n.user === uid && !n.readAt).length };
});
on('GET', '/users/me/export', ({ uid, query }) => {
  const rows = db.expenses.filter((e) => e.status === 'active' && memberOf(e.group, uid) && canSee(e, uid, memberOf(e.group, uid)!.role === 'host'))
    .map((e) => ({ type: 'expense', date: e.date.slice(0, 10), group: groupName(e.group), description: e.title, notes: e.notes, amount: (e.amountPaise / 100).toFixed(2), status: e.isPrivate ? 'private' : 'active', reference: '' }))
    .concat(db.payments.filter((p) => p.from === uid || p.to === uid).map((p) => ({ type: 'payment', date: paymentDate(p).slice(0, 10), group: groupName(p.group), description: `${userById(p.from)?.name} → ${userById(p.to)?.name}`, notes: p.note, amount: (p.amountPaise / 100).toFixed(2), status: p.status, reference: p.utr || '' })));
  const json = query.format === 'json';
  const content = json
    ? JSON.stringify({ exportedAt: new Date().toISOString(), demo: true, transactions: rows }, null, 2)
    : [Object.keys(rows[0] || {}).join(','), ...rows.map((r) => Object.values(r).map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\r\n');
  const name = `EVENLY_Demo_Ledger.${json ? 'json' : 'csv'}`;
  return { data: new Blob([content], { type: json ? 'application/json' : 'text/csv' }), headers: { 'content-disposition': `attachment; filename="${name}"` } };
});
on('DELETE', '/users/me', ({ uid }) => {
  const o = overview(uid);
  if (o.owe || o.owed) fail(409, 'Settle all balances before deleting your account.', 'BALANCES_OUTSTANDING');
  resetDemo();
  return { ok: true };
});
on('GET', '/users/contacts', ({ uid }) => {
  const mine = db.members.filter((m) => m.user === uid).map((m) => m.group);
  const ids = [...new Set(db.members.filter((m) => mine.includes(m.group) && m.user !== uid).map((m) => m.user))];
  return { contacts: ids.map((x) => userById(x)!).map((u) => ({ ...pub(u), phone: `+91 ${u.phone.slice(0, 5)} ${u.phone.slice(5)}` })) };
});
on('POST', '/users/lookup', ({ uid, body }) => {
  const phones = ((body.phones as string[]) || []).map((p) => String(p).replace(/\D/g, '').slice(-10));
  return { matches: db.users.filter((u) => u.id !== uid && u.status === 'active' && phones.includes(u.phone)).map((u) => ({ phone: `+91${u.phone}`, user: pub(u) })), checked: phones.length };
});
on('GET', '/preferences', ({ uid }) => { const p = prefs(uid); return { theme: p.theme, language: p.language, notifications: p.notifications }; });
on('PATCH', '/preferences', ({ uid, body }) => {
  const p = prefs(uid);
  if (body.theme === 'light' || body.theme === 'dark') p.theme = body.theme;
  if (body.language === 'en' || body.language === 'ta') p.language = body.language;
  Object.assign(p.notifications, (body.notifications as object) || {});
  return { theme: p.theme, language: p.language, notifications: p.notifications };
});

/* ── Groups ── */
on('GET', '/groups', ({ uid }) => ({ groups: groupCards(uid) }));
on('POST', '/groups', ({ me, body }) => {
  const name = str(body.name);
  if (name.length < 2) fail(400, 'Please enter a group name (at least 2 characters).', 'VALIDATION_ERROR');
  const gid = id('g');
  const code = `${name.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 5) || 'GROUP'}-${1000 + (db.seq % 9000)}`;
  db.groups.push({ id: gid, name, type: str(body.type) || 'Trip', host: me.id, inviteCode: code, coverImageUrl: null, updatedAt: now() });
  db.members.push({ group: gid, user: me.id, role: 'host', joinedAt: now() });
  const added: string[] = [];
  ((body.members as { name?: string; phone: string }[]) || []).forEach((m) => {
    const digits = String(m.phone).replace(/\D/g, '').slice(-10);
    let u = db.users.find((x) => x.phone === digits);
    if (!u) { u = { id: id('u'), name: m.name || `+91 ${digits}`, phone: digits, upiId: '', avatarUrl: null, onboardingCompleted: false, tourCompleted: false, status: 'invited' }; db.users.push(u); }
    if (u.id !== me.id && !added.includes(u.id)) added.push(u.id);
  });
  ((body.memberIds as string[]) || []).forEach((x) => { if (!added.includes(x) && userById(x)) added.push(x); });
  added.forEach((u, i) => db.members.push({ group: gid, user: u, role: 'member', joinedAt: now() + i + 1 }));
  db.chats.push({ id: `chat-${gid}`, type: 'group', group: gid, members: [], lastMessageAt: now(), lastMessagePreview: '' });
  notify(added, { type: 'group_added', title: `Added to ${name}`, body: `${me.name} added you to "${name}" on EVENLY.`, link: `/groups/${gid}` });
  return { status: 201, data: { group: { id: gid, name, inviteCode: code, inviteLink: `${location.origin}/join/${code.toLowerCase()}` } } };
});
on('GET', '/groups/invite/:code', ({ uid, params }) => {
  const g = db.groups.find((x) => x.inviteCode.toLowerCase() === params[0].toLowerCase());
  if (!g) fail(404, 'This invite link is not valid', 'NOT_FOUND');
  return { group: { id: g!.id, name: g!.name, type: g!.type, memberCount: groupMembers(g!.id).length, hostName: userById(g!.host)?.name || '' }, alreadyMember: !!memberOf(g!.id, uid) };
});
on('POST', '/groups/join/:code', ({ uid, params }) => {
  const g = db.groups.find((x) => x.inviteCode.toLowerCase() === params[0].toLowerCase());
  if (!g) fail(404, 'This invite link is not valid', 'NOT_FOUND');
  if (!memberOf(g!.id, uid)) db.members.push({ group: g!.id, user: uid, role: 'member', joinedAt: now() });
  return { group: { id: g!.id, name: g!.name } };
});
on('GET', '/groups/:id', ({ uid, params }) => {
  const { g, isHost } = requireMember(params[0], uid);
  const L = ledger(g.id);
  const all = db.expenses.filter((e) => e.group === g.id && e.status === 'active');
  const visible = all.filter((e) => canSee(e, uid, isHost)).sort((a, b) => b.date.localeCompare(a.date));
  const rel = new Map<string, { direction: 'owes_you' | 'you_owe'; amountPaise: number }>();
  L.plan.forEach((e) => { if (e.to === uid) rel.set(e.from, { direction: 'owes_you', amountPaise: e.amountPaise }); if (e.from === uid) rel.set(e.to, { direction: 'you_owe', amountPaise: e.amountPaise }); });
  const members = groupMembers(g.id);
  return {
    group: { id: g.id, name: g.name, type: g.type, coverImageUrl: g.coverImageUrl, ...groupImages(g), inviteCode: g.inviteCode, inviteLink: `${location.origin}/join/${g.inviteCode.toLowerCase()}`, hostId: g.host, isHost, myRole: isHost ? 'host' : 'member', pinned: prefs(uid).pinnedGroups.includes(g.id), chatId: `chat-${g.id}` },
    members: members.map((m) => ({ ...pub(userById(m.user)), role: m.role, isYou: m.user === uid, hasUpi: !!userById(m.user)?.upiId })),
    totalSpentPaise: L.total,
    myNetPaise: L.net.get(uid) || 0,
    balances: members.filter((m) => m.user !== uid).map((m) => ({ user: pub(userById(m.user)), ...(rel.get(m.user) || { direction: 'settled', amountPaise: 0 }) })),
    expenses: visible.map((e) => ({ id: e.id, title: e.title, amountPaise: e.amountPaise, paidBy: pub(userById(e.paidBy)), date: e.date, category: e.category, notes: e.notes, isPrivate: e.isPrivate, mySharePaise: e.shares.find((s) => s.userId === uid)?.amountPaise || 0, attachmentCount: e.attachments.length })),
    hiddenPrivateCount: all.length - visible.length,
  };
});
on('POST', '/groups/:id/members', ({ me, params, body }) => {
  const { g } = requireMember(params[0], me.id);
  const digits = str(body.phone).replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) fail(400, 'Enter a valid 10-digit Indian mobile number');
  let u = db.users.find((x) => x.phone === digits);
  if (!u) { u = { id: id('u'), name: str(body.name) || `+91 ${digits}`, phone: digits, upiId: '', avatarUrl: null, onboardingCompleted: false, tourCompleted: false, status: 'invited' }; db.users.push(u); }
  if (memberOf(g.id, u.id)) fail(409, `${u.name} is already in the group`, 'ALREADY_MEMBER');
  db.members.push({ group: g.id, user: u.id, role: 'member', joinedAt: now() });
  return { status: 201, data: { member: pub(u) } };
});
on('POST', '/groups/:id/members/bulk', ({ me, params, body }) => {
  const { g } = requireMember(params[0], me.id);
  const added: (ReturnType<typeof pub> & { invited: boolean })[] = [];
  const already: ReturnType<typeof pub>[] = [];
  ((body.members as { name?: string; phone: string }[]) || []).forEach((m) => {
    const digits = String(m.phone).replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) return;
    let u = db.users.find((x) => x.phone === digits);
    if (!u) { u = { id: id('u'), name: m.name || `+91 ${digits}`, phone: digits, upiId: '', avatarUrl: null, onboardingCompleted: false, tourCompleted: false, status: 'invited' }; db.users.push(u); }
    if (u.id === me.id) return;
    if (memberOf(g.id, u.id)) { already.push(pub(u)); return; }
    db.members.push({ group: g.id, user: u.id, role: 'member', joinedAt: now() });
    added.push({ ...pub(u)!, invited: u.status === 'invited' } as ReturnType<typeof pub> & { invited: boolean });
  });
  return { status: 201, data: { added, already, inviteLink: `${location.origin}/join/${g.inviteCode.toLowerCase()}` } };
});
on('PUT', '/groups/:id/pin', ({ uid, params, body }) => {
  requireMember(params[0], uid);
  const p = prefs(uid);
  p.pinnedGroups = p.pinnedGroups.filter((x) => x !== params[0]);
  if (body.pinned) p.pinnedGroups.push(params[0]);
  return { pinned: !!body.pinned };
});
/* ── Group page: member profile, photos, host controls, automatic reminders ── */
on('GET', '/groups/:id/members/:userId', ({ uid, params }) => {
  const { g } = requireMember(params[0], uid);
  const m = memberOf(g.id, params[1]);
  const u = userById(params[1]);
  if (!m || !u || u.status === 'deleted') fail(404, 'Member not found', 'NOT_FOUND');
  const L = ledger(g.id);
  const mine = new Set(db.members.filter((x) => x.user === uid).map((x) => x.group));
  return {
    profile: {
      ...pub(u), userCode: `EVN-${u!.id.toUpperCase().padStart(8, '0').slice(-8)}`, upiId: u!.upiId || null, role: m!.role, isYou: u!.id === uid,
      joinedGroupAt: m!.joinedAt ? new Date(m!.joinedAt).toISOString() : null, sharedGroups: db.members.filter((x) => x.user === u!.id && mine.has(x.group)).length,
      netInGroupPaise: L.net.get(u!.id) || 0,
      youOwePaise: L.plan.find((e) => e.from === uid && e.to === u!.id)?.amountPaise || 0,
      owesYouPaise: L.plan.find((e) => e.from === u!.id && e.to === uid)?.amountPaise || 0,
    },
  };
});
(['photo', 'cover'] as const).forEach((kind) => {
  on('PUT', `/groups/:id/${kind}`, ({ uid, params, files }) => {
    const { g, isHost } = requireMember(params[0], uid);
    if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
    const f = files[0];
    if (!f || !['image/jpeg', 'image/png'].includes(f.type)) fail(400, 'Choose a JPG or PNG photo');
    if (kind === 'photo') g.photoUrl = URL.createObjectURL(f); else { g.coverUrl = URL.createObjectURL(f); g.coverPreset = null; }
    return groupImages(g);
  });
  on('DELETE', `/groups/:id/${kind}`, ({ uid, params }) => {
    const { g, isHost } = requireMember(params[0], uid);
    if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
    if (kind === 'photo') g.photoUrl = null; else { g.coverUrl = null; g.coverImageUrl = null; }
    return groupImages(g);
  });
});
on('PUT', '/groups/:id/cover-preset', ({ uid, params, body }) => {
  const { g, isHost } = requireMember(params[0], uid);
  if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
  const preset = str(body.preset) as 'Trip' | 'Home' | 'Dining' | 'Office' | 'Other';
  if (!['Trip', 'Home', 'Dining', 'Office', 'Other'].includes(preset)) fail(400, 'preset: invalid');
  Object.assign(g, { coverPreset: preset, coverUrl: null, coverImageUrl: null });
  return groupImages(g);
});
on('POST', '/groups/:id/members/:userId/request-upi', ({ me, params }) => {
  const { g } = requireMember(params[0], me.id);
  const u = userById(params[1]);
  if (!u || !memberOf(g.id, u.id) || u.id === me.id) fail(404, 'Member not found', 'NOT_FOUND');
  if (u!.upiId) fail(409, `${u!.name} already added a UPI ID. You can pay now.`, 'HAS_UPI');
  notify([u!.id], { type: 'upi_request', title: `${me.name} wants to pay you`, body: `${me.name} wants to pay you for "${g.name}" by UPI. Add your UPI ID in Profile so they can pay with Google Pay or PhonePe.`, link: '/profile' });
  return { ok: true };
});
on('PATCH', '/groups/:id', ({ uid, params, body }) => {
  const { g, isHost } = requireMember(params[0], uid);
  if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
  const name = str(body.name);
  if (body.name !== undefined && name.length < 2) fail(400, 'Please enter a group name (at least 2 characters).');
  if (name) g.name = name.slice(0, 60);
  return { group: { id: g.id, name: g.name, type: g.type } };
});
on('PUT', '/groups/:id/host', ({ uid, params, body }) => {
  const { g, isHost } = requireMember(params[0], uid);
  if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
  const target = memberOf(g.id, str(body.userId));
  if (!target || userById(target.user)?.status !== 'active') fail(404, 'Member not found (invited people must sign in first)');
  memberOf(g.id, uid)!.role = 'member';
  target!.role = 'host';
  g.host = target!.user;
  notify([target!.user], { type: 'group_updated', title: `You're now the host of ${g.name}`, body: 'You can now edit expenses and manage members.', link: `/groups/${g.id}` });
  return { ok: true, hostId: target!.user };
});
on('DELETE', '/groups/:id/members/:userId', ({ uid, params }) => {
  const { g, isHost } = requireMember(params[0], uid);
  if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
  if (params[1] === uid) fail(400, 'The host cannot remove themself');
  if ((ledger(g.id).net.get(params[1]) || 0) !== 0) fail(409, 'This member still has an outstanding balance in the group', 'BALANCE_OUTSTANDING');
  const i = db.members.findIndex((m) => m.group === g.id && m.user === params[1]);
  if (i < 0) fail(404, 'Member not found');
  db.members.splice(i, 1);
  return { ok: true };
});

const AUTO_DEFAULT: Omit<DAutoReminder, 'group'> = { enabled: false, afterDays: 3, frequency: 'every_2_days', tone: 'friendly', escalateAfter: 2, maxReminders: 5 };
const DAY = 24 * 60 * 60 * 1000;
const autoText = (tone: 'friendly' | 'firm', name: string, amount: number, group: string, days: number, count = 1) => (tone === 'firm'
  ? `Hi ${name}, your ${inr(amount, { decimals: true })} share for ${group} has been unpaid for ${days} day${days === 1 ? '' : 's'}${count > 1 ? ` (reminder ${count})` : ''}. Please pay today via UPI (Google Pay, PhonePe or any UPI app) so the group can be settled.`
  : `Hey ${name}! Just a friendly reminder about your ${inr(amount, { decimals: true })} share for ${group} (pending ${days} day${days === 1 ? '' : 's'}). Pay with Google Pay, PhonePe or any UPI app whenever you can. Thanks! 🙏`);
// The demo has no background job, so it shows the schedule but never sends automatic reminders.
/** Demo estimate of how long a debt has been open: oldest shared expense since the debtor last paid. */
function debtSince(gid: string, debtor: string) {
  const paid = db.payments.filter((p) => p.group === gid && p.from === debtor && ['confirmed', 'resolved'].includes(p.status)).map((p) => p.date);
  const after = paid.length ? Math.max(...paid) : 0;
  const ex = db.expenses.filter((e) => e.group === gid && e.status === 'active' && e.paidBy !== debtor && e.shares.some((s) => s.userId === debtor) && e.createdAt > after);
  return ex.length ? Math.min(...ex.map((e) => e.createdAt)) : now();
}
function autoData(gid: string, me: DUser) {
  const p = prefs(me.id);
  const saved = (p.autoReminders || []).find((r) => r.group === gid);
  const rule: Omit<DAutoReminder, 'group'> = saved
    ? { enabled: saved.enabled, afterDays: saved.afterDays, frequency: saved.frequency, tone: saved.tone, escalateAfter: saved.escalateAfter, maxReminders: saved.maxReminders }
    : AUTO_DEFAULT;
  const overdue = ledger(gid).plan.filter((e) => e.to === me.id).map((e) => {
    const since = debtSince(gid, e.from);
    const pend = db.payments.filter((x) => x.group === gid && x.from === e.from && x.to === me.id && ['awaiting_confirmation', 'disputed'].includes(x.status)).reduce((a, x) => a + x.amountPaise, 0);
    const first = since + rule.afterDays * DAY;
    return {
      debtor: pub(userById(e.from)), amountPaise: e.amountPaise, awaitingConfirmationPaise: pend,
      daysUnpaid: Math.max(0, Math.floor((now() - since) / DAY)), remindersSent: 0, lastSentAt: null,
      nextReminderAt: rule.enabled ? new Date(Math.max(first, now())).toISOString() : null,
    };
  });
  const name = groupName(gid);
  return {
    rule,
    previews: {
      friendly: { title: `Reminder from ${me.name}`, body: autoText('friendly', 'Arjun', 85000, name, rule.afterDays) },
      firm: { title: `Payment overdue: ₹850.00 to ${me.name}`, body: autoText('firm', 'Arjun', 85000, name, rule.afterDays, 2) },
    },
    overdue,
  };
}
on('GET', '/groups/:id/auto-reminder', ({ me, params }) => { requireMember(params[0], me.id); return autoData(params[0], me); });
on('PUT', '/groups/:id/auto-reminder', ({ me, params, body }) => {
  requireMember(params[0], me.id);
  const n = (v: unknown, min: number, max: number, field: string) => { const x = Number(v); if (!Number.isInteger(x) || x < min || x > max) fail(400, `${field}: must be between ${min} and ${max}`); return x; };
  const freq = str(body.frequency) as DAutoReminder['frequency'];
  const tone = str(body.tone) as DAutoReminder['tone'];
  if (!['daily', 'every_2_days', 'weekly'].includes(freq)) fail(400, 'frequency: invalid');
  if (!['friendly', 'firm', 'escalate'].includes(tone)) fail(400, 'tone: invalid');
  const rule: DAutoReminder = { group: params[0], enabled: !!body.enabled, afterDays: n(body.afterDays, 1, 60, 'afterDays'), frequency: freq, tone, escalateAfter: n(body.escalateAfter ?? 2, 1, 10, 'escalateAfter'), maxReminders: n(body.maxReminders, 1, 20, 'maxReminders') };
  const p = prefs(me.id);
  p.autoReminders = [...(p.autoReminders || []).filter((r) => r.group !== params[0]), rule];
  return autoData(params[0], me);
});
const trackerRow = (p: DPayment) => ({ id: p.id, from: pub(userById(p.from)), to: pub(userById(p.to)), amountPaise: p.amountPaise, resolvedAmountPaise: p.resolvedAmountPaise, status: p.status, method: p.method, note: p.note, utr: p.utr, disputeReason: p.disputeReason, date: paymentDate(p) });
on('GET', '/groups/:id/tracker', ({ uid, params }) => {
  const { g } = requireMember(params[0], uid);
  const L = ledger(g.id);
  const pays = db.payments.filter((p) => p.group === g.id && p.status !== 'cancelled').sort((a, b) => b.date - a.date);
  const rank: Record<string, number> = { disputed: 3, awaiting_confirmation: 2, initiated: 1 };
  return {
    group: { id: g.id, name: g.name },
    totalOutstandingPaise: L.plan.reduce((a, e) => a + e.amountPaise, 0),
    members: groupMembers(g.id).map((m) => ({ user: pub(userById(m.user)), netPaise: L.net.get(m.user) || 0, owesPaise: L.plan.filter((e) => e.from === m.user).reduce((a, e) => a + e.amountPaise, 0), receivablePaise: L.plan.filter((e) => e.to === m.user).reduce((a, e) => a + e.amountPaise, 0) })),
    edges: L.plan.map((e) => {
      const between = pays.filter((p) => p.from === e.from && p.to === e.to);
      const inflight = between.filter((p) => rank[p.status]).sort((a, b) => rank[b.status] - rank[a.status])[0];
      const last = inflight || between[0];
      return { from: pub(userById(e.from)), to: pub(userById(e.to)), amountPaise: e.amountPaise, status: inflight ? inflight.status : 'pending', latestPayment: last ? trackerRow(last) : null };
    }),
    payments: pays.map(trackerRow),
  };
});
on('GET', '/groups/:id/settlement-summary', ({ uid, params }) => {
  const { g } = requireMember(params[0], uid);
  const L = ledger(g.id);
  return {
    group: { id: g.id, name: g.name }, totalSpentPaise: L.total, naiveTransactionCount: L.pairwise, simplifiedTransactionCount: L.plan.length,
    plan: L.plan.map((e) => {
      const f = db.payments.find((p) => p.group === g.id && p.from === e.from && p.to === e.to && ['awaiting_confirmation', 'disputed'].includes(p.status));
      return { from: pub(userById(e.from)), to: pub(userById(e.to)), amountPaise: e.amountPaise, inflightStatus: f?.status || null, inflightAmountPaise: f?.amountPaise || 0 };
    }),
    history: db.settlements.filter((s) => s.group === g.id).sort((a, b) => b.settledAt - a.settledAt).map((s) => ({ id: s.id, from: pub(userById(s.from)), to: pub(userById(s.to)), amountPaise: s.amountPaise, kind: s.kind, note: s.note, settledAt: new Date(s.settledAt).toISOString() })),
  };
});

/* ── Expenses ── */
function loadExpense(eid: string, uid: string) {
  const e = db.expenses.find((x) => x.id === eid);
  if (!e) fail(404, 'Expense not found', 'NOT_FOUND');
  const { isHost } = requireMember(e!.group, uid);
  if (!canSee(e!, uid, isHost)) fail(404, 'Expense not found', 'NOT_FOUND');
  return { e: e!, isHost };
}
on('POST', '/expenses', ({ me, body, files }) => {
  const gid = str(body.groupId);
  const { isHost } = requireMember(gid, me.id);
  const x = prepareExpense(body, gid);
  const e: DExpense = { id: id('e'), group: gid, title: x.title, amountPaise: x.total, paidBy: x.paidBy, createdBy: me.id, date: x.date, category: x.category, notes: x.notes, splitMode: x.splitMode, isPrivate: x.isPrivate, status: 'active', correctionOf: null, correctedBy: null, deleteReason: null, createdAt: now(), attachments: filesToAttachments(files), source: x.source, shares: x.shares };
  db.expenses.push(e);
  db.audit.push({ id: id('a'), expense: e.id, actor: me.id, action: 'created', changes: [{ field: 'amount', from: null, to: inr(e.amountPaise, { decimals: true }) }], reason: null, at: now() });
  const g = db.groups.find((y) => y.id === gid)!;
  g.updatedAt = now();
  const r = e.shares.some((s) => s.userId !== e.paidBy) ? reward(e.paidBy, 'expense', e.id, gid, e.amountPaise, `Expense "${e.title}" · ${inr(e.amountPaise, { decimals: true })}`) : null;
  notify([e.paidBy, ...e.shares.map((s) => s.userId)], { type: 'expense_added', title: `Added: ${e.title}`, body: `${me.name} added ${inr(e.amountPaise, { decimals: true })} in ${g.name}.`, link: `/expenses/${e.id}` }, me.id);
  return { status: 201, data: { expense: expenseOut(e, me.id, isHost), reward: r && r.user === me.id ? { coins: r.coins } : null } };
});
on('GET', '/expenses/:id', ({ uid, params }) => {
  const { e, isHost } = loadExpense(params[0], uid);
  return { expense: { ...expenseOut(e, uid, isHost), requiresCorrectionForFinancialEdits: e.status === 'active' && locked(e) } };
});
function hostEdit(uid: string, eid: string) {
  const e = db.expenses.find((x) => x.id === eid);
  if (!e) fail(404, 'Expense not found', 'NOT_FOUND');
  const { isHost } = requireMember(e!.group, uid);
  if (!isHost) fail(403, 'Only the group host can do this', 'FORBIDDEN');
  if (e!.status !== 'active') fail(409, 'This expense was already corrected or deleted', 'EXPENSE_NOT_ACTIVE');
  return e!;
}
on('PUT', '/expenses/:id', ({ uid, params, body, files }) => {
  const e = hostEdit(uid, params[0]);
  const x = prepareExpense(body, e.group);
  const financial = e.amountPaise !== x.total || e.paidBy !== x.paidBy || e.shares.length !== x.shares.length || x.shares.some((s) => e.shares.find((o) => o.userId === s.userId)?.amountPaise !== s.amountPaise);
  if (financial && locked(e)) fail(409, 'A payment in this group has been confirmed since this expense was added. Amounts can only be changed through a correction.', 'REQUIRES_CORRECTION');
  const changes = [['title', e.title, x.title], ['amount', inr(e.amountPaise, { decimals: true }), inr(x.total, { decimals: true })], ['notes', e.notes, x.notes], ['category', e.category, x.category]].filter(([, a, b]) => a !== b).map(([field, from, to]) => ({ field, from, to }));
  const remove = (body.removeAttachmentIds as string[]) || [];
  Object.assign(e, { title: x.title, amountPaise: x.total, paidBy: x.paidBy, date: x.date, category: x.category, notes: x.notes, splitMode: x.splitMode, isPrivate: x.isPrivate, shares: x.shares, attachments: [...e.attachments.filter((a) => !remove.includes(a.id)), ...filesToAttachments(files)] });
  if (changes.length) db.audit.push({ id: id('a'), expense: e.id, actor: uid, action: 'updated', changes, reason: null, at: now() });
  if (e.amountPaise <= REWARD_THRESHOLD_PAISE) db.rewards.filter((r) => r.sourceId === e.id && r.status === 'credited').forEach((r) => { r.status = 'reversed'; r.reversalReason = 'Expense edited below the reward threshold'; });
  return { expense: expenseOut(e, uid, true) };
});
on('POST', '/expenses/:id/correction', ({ uid, params, body, files }) => {
  const orig = hostEdit(uid, params[0]);
  const x = prepareExpense(body, orig.group);
  const remove = (body.removeAttachmentIds as string[]) || [];
  const e: DExpense = { ...orig, id: id('e'), title: x.title, amountPaise: x.total, paidBy: x.paidBy, createdBy: uid, date: x.date, category: x.category, notes: x.notes, splitMode: x.splitMode, isPrivate: x.isPrivate, shares: x.shares, correctionOf: orig.id, correctedBy: null, createdAt: now(), attachments: [...orig.attachments.filter((a) => !remove.includes(a.id)), ...filesToAttachments(files)] };
  db.expenses.push(e);
  orig.status = 'corrected';
  orig.correctedBy = e.id;
  const changes = [{ field: 'amount', from: inr(orig.amountPaise, { decimals: true }), to: inr(e.amountPaise, { decimals: true }) }];
  db.audit.push({ id: id('a'), expense: orig.id, actor: uid, action: 'corrected', changes, reason: str(body.reason) || null, at: now() }, { id: id('a'), expense: e.id, actor: uid, action: 'correction_created', changes, reason: str(body.reason) || null, at: now() });
  return { status: 201, data: { expense: expenseOut(e, uid, true) } };
});
on('DELETE', '/expenses/:id', ({ uid, params, body }) => {
  const e = hostEdit(uid, params[0]);
  const reason = str(body.reason);
  if (locked(e) && reason.length < 3) fail(400, 'Payments were confirmed after this expense. Add a short reason for deleting it.', 'REASON_REQUIRED');
  e.status = 'deleted';
  e.deleteReason = reason;
  db.audit.push({ id: id('a'), expense: e.id, actor: uid, action: 'deleted', changes: [], reason: reason || null, at: now() });
  db.rewards.filter((r) => r.sourceId === e.id && r.status === 'credited').forEach((r) => { r.status = 'reversed'; r.reversalReason = 'Expense deleted'; });
  return { ok: true };
});
on('GET', '/expenses/:id/audit', ({ uid, params }) => {
  const { e } = loadExpense(params[0], uid);
  const ids = [e.id, e.correctionOf, e.correctedBy].filter(Boolean);
  return { entries: db.audit.filter((a) => ids.includes(a.expense)).sort((a, b) => b.at - a.at).map((a) => ({ id: a.id, expenseId: a.expense, action: a.action, actor: pub(userById(a.actor)), changes: a.changes, reason: a.reason, at: new Date(a.at).toISOString() })) };
});
on('GET', '/expenses/:id/attachments/:att', ({ uid, params }) => {
  const { e } = loadExpense(params[0], uid);
  const a = e.attachments.find((x) => x.id === params[1]);
  if (!a) fail(404, 'Attachment not found', 'NOT_FOUND');
  if (!a!.blob) fail(404, 'Demo attachments are kept in memory only and were cleared when the page reloaded.', 'NOT_FOUND');
  return a!.blob;
});

/* ── Payments & balances ── */
on('GET', '/balances', ({ uid }) => {
  const o = overview(uid);
  return {
    owePaise: o.owe, owedPaise: o.owed, netPaise: o.owed - o.owe, pendingCount: o.pendingCount, pendingAmountPaise: o.pendingAmount,
    edges: o.edges.map((e) => ({ groupId: e.groupId, groupName: e.groupName, from: pub(userById(e.from)), to: pub(userById(e.to)), amountPaise: e.amountPaise, toHasUpi: !!userById(e.to)?.upiId })),
    payments: db.payments.filter((p) => (p.from === uid || p.to === uid) && p.status !== 'cancelled').sort((a, b) => b.date - a.date).slice(0, 60).map(paymentOut),
  };
});
function newPayment(uid: string, body: Record<string, unknown>, method: 'upi' | 'cash') {
  const gid = str(body.groupId);
  requireMember(gid, uid);
  const to = str(body.toUserId);
  if (to === uid) fail(400, 'You cannot pay yourself');
  const amount = tryPaise(body.amount as string);
  if (!amount) fail(400, 'Enter an amount greater than 0');
  const note = validNote(body.note, 'Payment notes');
  const awaiting = db.payments.filter((p) => p.group === gid && p.from === uid && p.to === to && p.status === 'awaiting_confirmation').reduce((a, p) => a + p.amountPaise, 0);
  const available = outstanding(gid, uid, to) - awaiting;
  if (available <= 0) fail(409, 'Nothing left to pay to this member right now (payments may be awaiting confirmation).', 'NOTHING_OUTSTANDING');
  if (amount! > available) fail(400, `You can pay at most ${inr(available, { decimals: true })} to this member in this group.`, 'AMOUNT_TOO_HIGH');
  if (method === 'upi') {
    const typed = str(body.payeeUpiId);
    if (typed && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/.test(typed)) fail(400, 'Enter a valid UPI ID, e.g. name@okicici');
    if (!userById(to)?.upiId && !typed) fail(422, `${userById(to)?.name} has not added a UPI ID yet. Use "Mark Paid" for cash.`, 'RECIPIENT_NO_UPI');
    db.payments.filter((p) => p.group === gid && p.from === uid && p.to === to && p.status === 'initiated').forEach((p) => { p.status = 'cancelled'; });
  }
  const p: DPayment = { id: id('p'), group: gid, from: uid, to, amountPaise: amount!, resolvedAmountPaise: null, method, note, utr: null, status: method === 'cash' ? 'awaiting_confirmation' : 'initiated', disputeReason: null, createdAt: now(), date: now(), upiIdUsed: method === 'upi' ? userById(to)?.upiId || str(body.payeeUpiId) || null : null };
  db.payments.push(p);
  return p;
}
const payee = (uid: string, pid: string, as: 'from' | 'to') => {
  const p = db.payments.find((x) => x.id === pid && x[as] === uid);
  if (!p) fail(404, 'Payment not found', 'NOT_FOUND');
  return p!;
};
const needStatus = (p: DPayment, s: DPayment['status'], msg: string) => { if (p.status !== s) fail(409, msg, 'INVALID_STATE'); };
on('POST', '/payments/intent', ({ uid, body }) => ({ status: 201, data: { payment: paymentOut(newPayment(uid, body, 'upi')) } }));
on('POST', '/payments/cash', ({ me, body }) => {
  const p = newPayment(me.id, body, 'cash');
  notify([p.to], { type: 'payment_awaiting_confirmation', title: 'Confirm a payment', body: `${me.name} marked ${inr(p.amountPaise, { decimals: true })} as paid to you – "${p.note}".`, link: '/balances' });
  return { status: 201, data: { payment: paymentOut(p) } };
});
on('GET', '/payments/:id', ({ uid, params }) => {
  const p = db.payments.find((x) => x.id === params[0] && (x.from === uid || x.to === uid));
  if (!p) fail(404, 'Payment not found', 'NOT_FOUND');
  return { payment: paymentOut(p!) };
});
on('POST', '/payments/:id/submit', ({ me, params, body }) => {
  const p = payee(me.id, params[0], 'from');
  needStatus(p, 'initiated', 'This payment can no longer be submitted.');
  const utr = str(body.utr);
  if (utr && !/^\d{12}$/.test(utr)) fail(400, 'Enter a valid 12-digit numeric UPI reference ID.', 'VALIDATION_ERROR');
  if (utr && db.payments.some((x) => x.utr === utr)) fail(409, 'This UPI reference ID has already been used.', 'DUPLICATE');
  Object.assign(p, { utr: utr || null, status: 'awaiting_confirmation', date: now() });
  notify([p.to], { type: 'payment_awaiting_confirmation', title: 'Confirm a payment', body: `${me.name} says they paid you ${inr(p.amountPaise, { decimals: true })} via UPI${utr ? ` (Ref ${utr})` : ''}.`, link: '/balances' });
  return { payment: paymentOut(p) };
});
function settleIt(p: DPayment, counted: number, kind: 'confirmed' | 'resolved') {
  db.settlements.push({ id: id('s'), group: p.group, payment: p.id, from: p.from, to: p.to, amountPaise: counted, kind, note: p.note, settledAt: now() });
  const r = reward(p.from, 'payment', p.id, p.group, counted, `Settlement · ${inr(counted, { decimals: true })}`);
  if (r) notify([p.from], { type: 'reward', title: `+${r.coins} EVENLY coins`, body: `You earned ${r.coins} coins for ${r.description}.`, link: '/rewards' });
}
on('POST', '/payments/:id/confirm', ({ me, params }) => {
  const p = payee(me.id, params[0], 'to');
  needStatus(p, 'awaiting_confirmation', p.status === 'confirmed' ? 'This payment is already confirmed.' : 'Only payments awaiting confirmation can be confirmed.');
  Object.assign(p, { status: 'confirmed', date: now() });
  settleIt(p, p.amountPaise, 'confirmed');
  notify([p.from], { type: 'payment_confirmed', title: 'Payment confirmed ✓', body: `${me.name} confirmed your ${inr(p.amountPaise, { decimals: true })} payment.`, link: '/balances' });
  return { payment: paymentOut(p) };
});
on('POST', '/payments/:id/dispute', ({ me, params, body }) => {
  const p = payee(me.id, params[0], 'to');
  needStatus(p, 'awaiting_confirmation', 'Only payments awaiting your confirmation can be disputed.');
  const reason = str(body.reason);
  if (reason.length < 3) fail(400, 'Tell the payer what is wrong (at least 3 characters)');
  Object.assign(p, { status: 'disputed', disputeReason: reason, date: now() });
  notify([p.from], { type: 'payment_disputed', title: 'Payment disputed', body: `${me.name} disputed your ${inr(p.amountPaise, { decimals: true })} payment: ${reason}`, link: '/balances' });
  return { payment: paymentOut(p) };
});
on('POST', '/payments/:id/resolve', ({ me, params, body }) => {
  const p = payee(me.id, params[0], 'to');
  needStatus(p, 'disputed', 'Only disputed payments can be resolved.');
  const amt = tryPaise(body.amount as string);
  if (!amt || amt > p.amountPaise) fail(400, `The agreed amount must be between ₹0.01 and ${inr(p.amountPaise, { decimals: true })}.`);
  Object.assign(p, { status: 'resolved', resolvedAmountPaise: amt, date: now() });
  settleIt(p, amt!, 'resolved');
  notify([p.from], { type: 'payment_resolved', title: 'Dispute resolved', body: `${me.name} accepted ${inr(amt!, { decimals: true })} for "${p.note}".`, link: '/balances' });
  return { payment: paymentOut(p) };
});
on('POST', '/payments/:id/resubmit', ({ me, params, body }) => {
  const p = payee(me.id, params[0], 'from');
  needStatus(p, 'disputed', 'Only disputed payments can be re-submitted.');
  const note = validNote(body.note, 'Payment notes');
  const amt = body.amount ? tryPaise(body.amount as string) : p.amountPaise;
  if (!amt) fail(400, 'Enter a valid amount');
  const utr = str(body.utr);
  if (utr && db.payments.some((x) => x.utr === utr && x.id !== p.id)) fail(409, 'This UPI reference ID has already been used.', 'DUPLICATE');
  Object.assign(p, { status: 'awaiting_confirmation', note, amountPaise: amt, utr: utr || p.utr, disputeReason: null, date: now() });
  notify([p.to], { type: 'payment_awaiting_confirmation', title: 'Payment re-submitted', body: `${me.name} re-submitted ${inr(p.amountPaise, { decimals: true })} – "${note}".`, link: '/balances' });
  return { payment: paymentOut(p) };
});
on('POST', '/payments/:id/cancel', ({ uid, params }) => {
  const p = payee(uid, params[0], 'from');
  if (!['initiated', 'awaiting_confirmation'].includes(p.status)) fail(409, 'This payment can no longer be cancelled.', 'INVALID_STATE');
  p.status = 'cancelled';
  return { payment: paymentOut(p) };
});

/* ── Activity, rewards, notifications, reminders, chats, OCR ── */
const BUCKET: Record<string, string> = { initiated: 'pending', awaiting_confirmation: 'awaiting', confirmed: 'settled', resolved: 'settled', disputed: 'disputed' };
const LABEL: Record<string, string> = { initiated: 'Payment initiated', awaiting_confirmation: 'Awaiting', confirmed: 'Confirmed', resolved: 'Resolved', disputed: 'Disputed' };
on('GET', '/activity', ({ uid }) => {
  const mine = db.members.filter((m) => m.user === uid);
  const expenses = db.expenses.filter((e) => e.status === 'active' && mine.some((m) => m.group === e.group && canSee(e, uid, m.role === 'host'))).map((e) => {
    const L = ledger(e.group);
    const involved = e.paidBy === uid || e.shares.some((s) => s.userId === uid);
    const pending = involved && (L.net.get(uid) || 0) !== 0;
    const owe = e.paidBy !== uid ? L.plan.find((x) => x.from === uid && x.to === e.paidBy)?.amountPaise || 0 : 0;
    return { kind: 'expense', id: e.id, title: e.title, groupId: e.group, groupName: groupName(e.group), paidBy: pub(userById(e.paidBy)), paidByYou: e.paidBy === uid, amountPaise: e.amountPaise, mySharePaise: e.shares.find((s) => s.userId === uid)?.amountPaise || 0, isPrivate: e.isPrivate, category: e.category, notes: e.notes, date: e.date, bucket: pending ? 'pending' : 'settled', statusLabel: pending ? 'Pending' : 'Settled', payAction: owe > 0 ? { groupId: e.group, toUserId: e.paidBy, amountPaise: owe } : null };
  });
  const payments = db.payments.filter((p) => (p.from === uid || p.to === uid) && p.status !== 'cancelled').map((p) => ({ kind: 'payment', id: p.id, title: p.note, groupId: p.group, groupName: groupName(p.group), from: pub(userById(p.from)), to: pub(userById(p.to)), direction: p.from === uid ? 'out' : 'in', amountPaise: p.status === 'resolved' ? p.resolvedAmountPaise : p.amountPaise, method: p.method, utr: p.utr, date: paymentDate(p), status: p.status, bucket: BUCKET[p.status], statusLabel: LABEL[p.status] }));
  return { items: [...expenses, ...payments].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) };
});
on('GET', '/rewards', ({ uid }) => {
  const h = db.rewards.filter((r) => r.user === uid).sort((a, b) => b.createdAt - a.createdAt);
  return {
    totalCoins: coins(uid), qualifyingCount: h.filter((r) => r.status === 'credited').length,
    rules: { thresholdPaise: REWARD_THRESHOLD_PAISE, coinsPerTransaction: REWARD_COINS, text: [`Earn ${REWARD_COINS} coins for every expense or settlement above ₹1,000.`, 'Expenses earn coins for the member who paid, when at least one other member shares the bill.', 'Settlements earn coins for the payer once the receiver confirms the payment.', 'Each transaction can earn coins only once – edits and duplicates never earn more.', 'Disputed, cancelled or deleted transactions do not earn coins.'] },
    history: h.map((r) => ({ id: r.id, sourceType: r.sourceType, groupName: groupName(r.group), transactionAmountPaise: r.amountPaise, coins: r.coins, status: r.status, description: r.description, reversalReason: r.reversalReason, createdAt: new Date(r.createdAt).toISOString() })),
  };
});
on('GET', '/notifications', ({ uid }) => {
  const mine = db.notifications.filter((n) => n.user === uid).sort((a, b) => b.createdAt - a.createdAt);
  return { unread: mine.filter((n) => !n.readAt).length, items: mine.map((n) => ({ ...n, readAt: n.readAt ? new Date(n.readAt).toISOString() : null, createdAt: new Date(n.createdAt).toISOString() })) };
});
on('POST', '/notifications/read-all', ({ uid }) => { db.notifications.filter((n) => n.user === uid).forEach((n) => { n.readAt ||= now(); }); return { ok: true }; });
on('POST', '/notifications/:id/read', ({ uid, params }) => { const n = db.notifications.find((x) => x.id === params[0] && x.user === uid); if (n) n.readAt = now(); return { ok: true }; });

const FREQ: Record<string, string> = { daily: 'daily', every_2_days: 'every 2 days', weekly: 'weekly', once: 'one-time' };
const reminderText = (tone: string, name: string, amount: number, group: string, freq: string) => (tone === 'firm'
  ? `Hi ${name}, your ${inr(amount, { decimals: true })} share for ${group} is overdue. Please settle via UPI today so we can close the group ledger.`
  : `Hey ${name}! Just a friendly reminder (${FREQ[freq]}) about your ${inr(amount, { decimals: true })} share for ${group}. Settle via UPI whenever convenient!`);
on('GET', '/reminders', ({ uid }) => {
  const p = prefs(uid);
  return {
    candidates: overview(uid).edges.filter((e) => e.to === uid).map((e) => ({ debtor: pub(userById(e.from)), groupId: e.groupId, groupName: e.groupName, amountPaise: e.amountPaise })),
    receiveReminders: p.notifications.paymentReminders,
    schedules: p.reminders.filter((r) => r.active).map((r) => ({ id: r.id, debtor: pub(userById(r.debtor)), groupId: r.group, groupName: groupName(r.group), frequency: r.frequency, frequencyLabel: FREQ[r.frequency], tone: r.tone, nextRunAt: new Date(r.nextRunAt).toISOString(), lastSentAt: r.lastSentAt ? new Date(r.lastSentAt).toISOString() : null })),
  };
});
const owedOrFail = (uid: string, body: Record<string, unknown>) => {
  const owed = outstanding(str(body.groupId), str(body.debtorId), uid);
  if (owed <= 0) fail(400, 'This member does not owe you anything in this group right now.');
  return owed;
};
on('POST', '/reminders', ({ uid, body }) => {
  owedOrFail(uid, body);
  const p = prefs(uid);
  p.reminders.forEach((r) => { if (r.debtor === body.debtorId && r.group === body.groupId) r.active = false; });
  p.reminders.push({ id: id('rem'), debtor: str(body.debtorId), group: str(body.groupId), frequency: str(body.frequency) || 'every_2_days', tone: str(body.tone) || 'friendly', nextRunAt: now(), lastSentAt: null, active: true });
  return { status: 201, data: { ok: true } };
});
on('POST', '/reminders/send', ({ me, body }) => {
  const owed = owedOrFail(me.id, body);
  const debtor = userById(str(body.debtorId))!;
  const message = reminderText(str(body.tone), debtor.name, owed, groupName(str(body.groupId)), str(body.frequency) || 'every_2_days');
  notify([debtor.id], { type: 'reminder', title: `Reminder from ${me.name}`, body: message, link: '/balances' });
  return { message, whatsappUrl: `https://wa.me/91${debtor.phone}?text=${encodeURIComponent(message)}` };
});
on('DELETE', '/reminders/:id', ({ uid, params }) => { const r = prefs(uid).reminders.find((x) => x.id === params[0]); if (!r) fail(404, 'Reminder not found'); r!.active = false; return { ok: true }; });

const chatTitle = (c: (typeof db.chats)[number], uid: string) => (c.type === 'group' ? groupName(c.group!) : userById(c.members.find((m) => m !== uid)!)?.name || 'Chat');
const canChat = (c: (typeof db.chats)[number] | undefined, uid: string) => !!c && (c.type === 'group' ? !!memberOf(c.group!, uid) : c.members.includes(uid));
on('GET', '/chats', ({ uid }) => {
  const pinned = prefs(uid).pinnedChats;
  return {
    chats: db.chats.filter((c) => canChat(c, uid)).map((c) => ({ id: c.id, type: c.type, title: chatTitle(c, uid), groupId: c.group, otherUser: c.type === 'direct' ? pub(userById(c.members.find((m) => m !== uid)!)) : null, lastMessagePreview: c.lastMessagePreview, lastMessageAt: new Date(c.lastMessageAt).toISOString(), pinned: pinned.includes(c.id) }))
      .sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.lastMessageAt.localeCompare(a.lastMessageAt))),
  };
});
on('POST', '/chats/direct', ({ uid, body }) => {
  const other = str(body.userId);
  const key = [uid, other].sort();
  let c = db.chats.find((x) => x.type === 'direct' && x.members.join(':') === key.join(':'));
  if (!c) { c = { id: id('chat'), type: 'direct', group: null, members: key, lastMessageAt: now(), lastMessagePreview: '' }; db.chats.push(c); }
  return { status: 201, data: { chat: { id: c.id } } };
});
on('GET', '/chats/:id/messages', ({ uid, params }) => {
  const c = db.chats.find((x) => x.id === params[0]);
  if (!canChat(c, uid)) fail(404, 'Chat not found', 'NOT_FOUND');
  return { chat: { id: c!.id, type: c!.type, title: chatTitle(c!, uid), groupId: c!.group }, messages: db.messages.filter((m) => m.chat === c!.id).map((m) => ({ id: m.id, text: m.text, sender: pub(userById(m.sender)), mine: m.sender === uid, createdAt: new Date(m.createdAt).toISOString() })) };
});
on('POST', '/chats/:id/messages', ({ me, params, body }) => {
  const c = db.chats.find((x) => x.id === params[0]);
  if (!canChat(c, me.id)) fail(404, 'Chat not found', 'NOT_FOUND');
  const text = str(body.text);
  if (!text) fail(400, 'Type a message');
  const m = { id: id('m'), chat: c!.id, sender: me.id, text: text.slice(0, 1000), createdAt: now() };
  db.messages.push(m);
  c!.lastMessageAt = m.createdAt;
  c!.lastMessagePreview = `${me.name}: ${text}`.slice(0, 120);
  return { status: 201, data: { message: { id: m.id, chatId: c!.id, text: m.text, sender: pub(me), mine: true, createdAt: new Date(m.createdAt).toISOString() } } };
});
on('PUT', '/chats/:id/pin', ({ uid, params, body }) => {
  const p = prefs(uid);
  p.pinnedChats = p.pinnedChats.filter((x) => x !== params[0]);
  if (body.pinned) p.pinnedChats.push(params[0]);
  return { pinned: !!body.pinned };
});
on('GET', '/uploads/ocr/status', () => ({ provider: 'demo', available: false }));
on('POST', '/uploads/ocr/scan', () => fail(501, 'Receipt scanning needs the EVENLY server (not available in demo mode).', 'OCR_NOT_CONFIGURED'));

/** Dispatch one request. Throws DemoError for API errors. */
export function handleDemo(req: DemoRequest): DemoResponse {
  for (const [method, re, h, isPublic] of routes) {
    if (method !== req.method) continue;
    const m = req.path.match(re);
    if (!m) continue;
    const uid = req.token?.startsWith('demo:') ? req.token.slice(5) : '';
    const me = userById(uid);
    if (!isPublic && !me) fail(401, 'Please sign in', 'UNAUTHORIZED');
    const out = h({ ...req, uid, me: me as DUser, params: m.slice(1).map(decodeURIComponent) });
    if (req.method !== 'GET') saveDB();
    if (out && typeof out === 'object' && 'data' in (out as object) && ('status' in (out as object) || 'headers' in (out as object))) return out as DemoResponse;
    return { data: out };
  }
  return fail(404, `Demo: route ${req.method} ${req.path} not available`, 'NOT_FOUND');
}
