/**
 * Group page features against a real MongoDB (in-memory replica set):
 * member profile + UPI ID, privacy (404 to outsiders), group photo/cover upload (host only),
 * host hand-over, and automatic "not paid in N days" reminders (friendly / firm).
 *   npm run test:integration
 */
const test = require('node:test');
const assert = require('node:assert/strict');

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'integration-user-secret',
  ADMIN_JWT_SECRET: 'integration-admin-secret',
  PHONE_AUTH: 'server',
  OTP_PROVIDER: 'dev',
  OTP_DEV_ECHO: 'true',
  OTP_RESEND_SECONDS: '0',
  OCR_PROVIDER: 'none',
  UPLOAD_DIR: require('path').join(require('os').tmpdir(), `evenly-test-uploads-${process.pid}`),
});

const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const mongoose = require('mongoose');

const DAY = 24 * 60 * 60 * 1000;
let replSet;
let server;
let base;

async function api(method, path, { token, body, form } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function signIn(phone, name, upiId) {
  const otp = await api('POST', '/api/auth/otp/request', { body: { phone } });
  const v = await api('POST', '/api/auth/otp/verify', { body: { phone, otp: otp.data.devOtp } });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  await api('PATCH', '/api/users/me', { token: v.data.token, body: { name, upiId } });
  return { token: v.data.token, id: v.data.user.id };
}

/** Smallest thing that passes the PNG magic-byte check */
const pngForm = () => {
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const fd = new FormData();
  fd.append('image', new Blob([bytes], { type: 'image/png' }), 'dp.png');
  return fd;
};

/** 12:30 IST, `days` days after `from` (outside the 9 pm – 9 am quiet hours) */
function noonIstAfter(from, days) {
  const d = new Date(from.getTime() + days * DAY);
  d.setUTCHours(7, 0, 0, 0);
  return d;
}

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGODB_URI = replSet.getUri('evenly_group_page_test');
  const { connectDB } = require('../../config/db');
  await connectDB(process.env.MONGODB_URI);
  await Promise.all(Object.values(require('../../models')).map((m) => m.syncIndexes()));
  const { createApp } = require('../../app');
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

test('group page: profiles, photos, host controls and automatic reminders', async () => {
  const ram = await signIn('9360714820', 'Ram Kishore', 'ram@okicici');
  const arjun = await signIn('9840011111', 'Arjun M.', 'arjun@okicici');
  const outsider = await signIn('9876500009', 'Stranger', 'x@okaxis');

  const g = await api('POST', '/api/groups', { token: ram.token, body: { name: 'Goa Trip', type: 'Trip', members: [{ phone: '9840011111' }], memberIds: [] } });
  assert.equal(g.status, 201, JSON.stringify(g.data));
  const groupId = g.data.group.id;
  const exp = await api('POST', '/api/expenses', {
    token: ram.token,
    body: { groupId, title: 'Hotel', amount: '3000', paidBy: ram.id, date: '2026-12-09', category: 'Stay', notes: 'Hotel', splitMode: 'equal', participants: [{ userId: ram.id }, { userId: arjun.id }] },
  });
  assert.equal(exp.status, 201, JSON.stringify(exp.data));

  // ── Member profile (tap a picture): UPI ID and balance, never the phone number ──
  const prof = await api('GET', `/api/groups/${groupId}/members/${ram.id}`, { token: arjun.token });
  assert.equal(prof.status, 200, JSON.stringify(prof.data));
  assert.equal(prof.data.profile.upiId, 'ram@okicici');
  assert.equal(prof.data.profile.role, 'host');
  assert.equal(prof.data.profile.youOwePaise, 150000);
  assert.equal(prof.data.profile.phone, undefined);
  // outsiders can't see the group or its members
  assert.equal((await api('GET', `/api/groups/${groupId}/members/${ram.id}`, { token: outsider.token })).status, 404);
  assert.equal((await api('GET', `/api/groups/${groupId}/members/${outsider.id}`, { token: ram.token })).status, 404);

  // group detail tells the app who has a UPI ID and gives a chat id
  const detail = await api('GET', `/api/groups/${groupId}`, { token: arjun.token });
  assert.ok(detail.data.group.chatId);
  assert.equal(detail.data.members.find((m) => m.id === ram.id).hasUpi, true);

  // ── Group photo (DP) and cover are separate; host only; magic bytes checked ──
  assert.equal((await api('PUT', `/api/groups/${groupId}/photo`, { token: arjun.token, form: pngForm() })).status, 403);
  const photo = await api('PUT', `/api/groups/${groupId}/photo`, { token: ram.token, form: pngForm() });
  assert.equal(photo.status, 200, JSON.stringify(photo.data));
  assert.match(photo.data.photoUrl, /^\/uploads\/groups\/[0-9a-f]{32}\.png$/);
  assert.equal(photo.data.coverUrl, null);
  const servedImg = await fetch(`${base}${photo.data.photoUrl}`);
  assert.equal(servedImg.status, 200);
  const fake = new FormData();
  fake.append('image', new Blob(['not really a png'], { type: 'image/png' }), 'x.png');
  assert.equal((await api('PUT', `/api/groups/${groupId}/cover`, { token: ram.token, form: fake })).status, 400);
  const cover = await api('PUT', `/api/groups/${groupId}/cover`, { token: ram.token, form: pngForm() });
  assert.notEqual(cover.data.coverUrl, photo.data.photoUrl);
  assert.equal((await api('GET', `/api/groups/${groupId}`, { token: arjun.token })).data.group.photoUrl, photo.data.photoUrl);

  // Built-in illustrated covers replace an uploaded cover; host only
  assert.equal((await api('PUT', `/api/groups/${groupId}/cover-preset`, { token: arjun.token, body: { preset: 'Trip' } })).status, 403);
  assert.equal((await api('PUT', `/api/groups/${groupId}/cover-preset`, { token: ram.token, body: { preset: 'Pirate' } })).status, 400);
  const preset = await api('PUT', `/api/groups/${groupId}/cover-preset`, { token: ram.token, body: { preset: 'Trip' } });
  assert.equal(preset.status, 200, JSON.stringify(preset.data));
  assert.deepEqual([preset.data.coverUrl, preset.data.coverPreset], [null, 'Trip']);

  // Home / Groups cards carry the pictures and a few member faces
  const cards = await api('GET', '/api/groups', { token: arjun.token });
  const card = cards.data.groups.find((c) => c.id === groupId);
  assert.equal(card.photoUrl, photo.data.photoUrl);
  assert.equal(card.coverPreset, 'Trip');
  assert.deepEqual(card.memberPreview.map((u) => u.id).sort(), [ram.id, arjun.id].sort());

  // ── Automatic reminders: Ram is owed ₹1,500 by Arjun ──
  const bad = await api('PUT', `/api/groups/${groupId}/auto-reminder`, { token: ram.token, body: { enabled: true, afterDays: 0, frequency: 'daily', tone: 'firm', maxReminders: 3 } });
  assert.equal(bad.status, 400);
  const saved = await api('PUT', `/api/groups/${groupId}/auto-reminder`, { token: ram.token, body: { enabled: true, afterDays: 3, frequency: 'every_2_days', tone: 'firm', escalateAfter: 2, maxReminders: 3 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const view = await api('GET', `/api/groups/${groupId}/auto-reminder`, { token: ram.token });
  assert.equal(view.data.rule.tone, 'firm');
  assert.equal(view.data.overdue.length, 1);
  assert.equal(view.data.overdue[0].debtor.id, arjun.id);
  assert.equal(view.data.overdue[0].amountPaise, 150000);
  assert.match(view.data.previews.firm.body, /unpaid for 3 days/);
  // Arjun has no rule of his own and owes nothing
  assert.equal((await api('GET', `/api/groups/${groupId}/auto-reminder`, { token: arjun.token })).data.overdue.length, 0);

  const { runAutoReminders } = require('../../services/reminderService');
  const created = new Date();
  assert.equal((await runAutoReminders(noonIstAfter(created, 1))).sent, 0); // not due yet
  const first = await runAutoReminders(noonIstAfter(created, 4));
  assert.equal(first.sent, 1);
  assert.equal((await runAutoReminders(noonIstAfter(created, 5))).sent, 0); // waits 2 days between reminders
  const quiet = new Date(noonIstAfter(created, 9).getTime() + 10 * 60 * 60 * 1000); // ~22:30 IST
  assert.equal((await runAutoReminders(quiet)).skipped, 'quiet-hours');

  const notes = await api('GET', '/api/notifications', { token: arjun.token });
  const reminder = notes.data.items.find((n) => n.type === 'reminder');
  assert.ok(reminder, 'Arjun got a reminder notification');
  assert.match(reminder.title, /Payment overdue: ₹1,500\.00 to Ram Kishore/);
  assert.match(reminder.body, /unpaid for \d days/);
  assert.equal(reminder.link, `/groups/${groupId}?tab=balances`);

  // A payment waiting for Ram's confirmation pauses reminders
  const intent = await api('POST', '/api/payments/intent', { token: arjun.token, body: { groupId, toUserId: ram.id, amount: '1500', note: 'Hotel share' } });
  assert.equal(intent.status, 201, JSON.stringify(intent.data));
  assert.match(intent.data.payment.upiUrl, /^upi:\/\/pay\?pa=ram%40okicici&/);
  // "I've paid" after returning from Google Pay: the UTR is optional
  const sub = await api('POST', `/api/payments/${intent.data.payment.id}/submit`, { token: arjun.token, body: {} });
  assert.equal(sub.status, 200, JSON.stringify(sub.data));
  assert.equal(sub.data.payment.status, 'awaiting_confirmation');
  assert.equal(sub.data.payment.utr, null);
  assert.equal((await runAutoReminders(noonIstAfter(created, 8))).sent, 0);
  // Once confirmed the debt is gone and so is its reminder state
  assert.equal((await api('POST', `/api/payments/${intent.data.payment.id}/confirm`, { token: ram.token })).status, 200);
  assert.equal((await api('GET', `/api/groups/${groupId}/auto-reminder`, { token: ram.token })).data.overdue.length, 0);
  assert.equal(await require('../../models').ReminderState.countDocuments({ group: groupId }), 0);

  // ── Host hand-over ──
  assert.equal((await api('PUT', `/api/groups/${groupId}/host`, { token: arjun.token, body: { userId: arjun.id } })).status, 403);
  const hand = await api('PUT', `/api/groups/${groupId}/host`, { token: ram.token, body: { userId: arjun.id } });
  assert.equal(hand.status, 200, JSON.stringify(hand.data));
  const after = await api('GET', `/api/groups/${groupId}`, { token: arjun.token });
  assert.equal(after.data.group.isHost, true);
  assert.equal(after.data.group.hostId, arjun.id);
  assert.equal((await api('PUT', `/api/groups/${groupId}/photo`, { token: ram.token, form: pngForm() })).status, 403);

  // ── Receiver without a UPI ID: ask them for it, or pay to the UPI ID they gave you ──
  const kavya = await signIn('9876500004', 'Kavya N.');
  assert.equal((await api('POST', `/api/groups/${groupId}/members`, { token: arjun.token, body: { phone: '9876500004' } })).status, 201);
  const kExp = await api('POST', '/api/expenses', {
    token: arjun.token,
    body: { groupId, title: 'Snacks', amount: '400', paidBy: kavya.id, date: '2026-12-10', category: 'Food & Dining', notes: 'Snacks', splitMode: 'equal', participants: [{ userId: kavya.id }, { userId: arjun.id }] },
  });
  assert.equal(kExp.status, 201, JSON.stringify(kExp.data));
  const ask = await api('POST', `/api/groups/${groupId}/members/${kavya.id}/request-upi`, { token: arjun.token });
  assert.equal(ask.status, 200, JSON.stringify(ask.data));
  assert.equal((await api('POST', `/api/groups/${groupId}/members/${kavya.id}/request-upi`, { token: arjun.token })).status, 409); // once per 6 h
  assert.equal((await api('POST', `/api/groups/${groupId}/members/${ram.id}/request-upi`, { token: arjun.token })).status, 409); // Ram has one
  const kNotes = await api('GET', '/api/notifications', { token: kavya.token });
  assert.ok(kNotes.data.items.some((n) => n.type === 'upi_request' && /Add your UPI ID/.test(n.body)));

  const noUpi = await api('POST', '/api/payments/intent', { token: arjun.token, body: { groupId, toUserId: kavya.id, amount: '200', note: 'Snacks' } });
  assert.equal(noUpi.status, 422);
  assert.equal(noUpi.data.code, 'RECIPIENT_NO_UPI');
  const badVpa = await api('POST', '/api/payments/intent', { token: arjun.token, body: { groupId, toUserId: kavya.id, amount: '200', note: 'Snacks', payeeUpiId: 'not a upi' } });
  assert.equal(badVpa.status, 400);
  const typed = await api('POST', '/api/payments/intent', { token: arjun.token, body: { groupId, toUserId: kavya.id, amount: '200', note: 'Snacks', payeeUpiId: 'kavya@okaxis' } });
  assert.equal(typed.status, 201, JSON.stringify(typed.data));
  assert.equal(typed.data.payment.toUpiId, 'kavya@okaxis');
  assert.match(typed.data.payment.upiUrl, /pa=kavya%40okaxis/);
});
