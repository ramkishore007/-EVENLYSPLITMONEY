const test = require('node:test');
const assert = require('node:assert/strict');
const { DAY_MS, isQuietHour, toneFor, decideReminder, nextReminderAt, reconcileStates } = require('../services/reminderPolicy');
const { buildMessage } = require('../services/reminderService');

// 11 Dec 2026, 12:00 IST = 06:30 UTC
const NOON = new Date('2026-12-11T06:30:00Z');
const ago = (d) => new Date(NOON.getTime() - d * DAY_MS);
const rule = { enabled: true, afterDays: 3, frequency: 'every_2_days', tone: 'friendly', escalateAfter: 2, maxReminders: 3 };

test('auto-reminders: quiet hours are 9 pm – 9 am IST', () => {
  assert.equal(isQuietHour(NOON), false);
  assert.equal(isQuietHour(new Date('2026-12-11T15:30:00Z')), true); // 21:00 IST
  assert.equal(isQuietHour(new Date('2026-12-11T03:29:00Z')), true); // 08:59 IST
  assert.equal(isQuietHour(new Date('2026-12-11T03:30:00Z')), false); // 09:00 IST
});

test('auto-reminders: nothing before the chosen number of days, first one on day N', () => {
  assert.equal(decideReminder({ rule, state: { debtSince: ago(2), remindersSent: 0 }, owedPaise: 85000, now: NOON }).reason, 'not-due-yet');
  const d = decideReminder({ rule, state: { debtSince: ago(3), remindersSent: 0 }, owedPaise: 85000, now: NOON });
  assert.deepEqual([d.send, d.tone, d.days, d.duePaise], [true, 'friendly', 3, 85000]);
});

test('auto-reminders: repeats at the chosen frequency and stops at the maximum', () => {
  assert.equal(decideReminder({ rule, state: { debtSince: ago(5), remindersSent: 1, lastSentAt: ago(1) }, owedPaise: 1, now: NOON }).reason, 'repeat-wait');
  assert.equal(decideReminder({ rule, state: { debtSince: ago(5), remindersSent: 1, lastSentAt: ago(2) }, owedPaise: 1, now: NOON }).send, true);
  assert.equal(decideReminder({ rule: { ...rule, frequency: 'weekly' }, state: { debtSince: ago(9), remindersSent: 1, lastSentAt: ago(6) }, owedPaise: 1, now: NOON }).reason, 'repeat-wait');
  assert.equal(decideReminder({ rule, state: { debtSince: ago(20), remindersSent: 3, lastSentAt: ago(5) }, owedPaise: 1, now: NOON }).reason, 'max-reached');
});

test('auto-reminders: a payment awaiting confirmation pauses reminders; only the rest is asked for', () => {
  const state = { debtSince: ago(4), remindersSent: 0 };
  assert.equal(decideReminder({ rule, state, owedPaise: 85000, pendingPaise: 85000, now: NOON }).send, false);
  assert.equal(decideReminder({ rule, state, owedPaise: 85000, pendingPaise: 35000, now: NOON }).duePaise, 50000);
});

test('auto-reminders: switched off never sends', () => {
  assert.equal(decideReminder({ rule: { ...rule, enabled: false }, state: { debtSince: ago(30) }, owedPaise: 1, now: NOON }).send, false);
});

test('auto-reminders: friendly, firm, and escalate (friendly first, then firm)', () => {
  assert.equal(toneFor({ tone: 'firm' }, 0), 'firm');
  assert.equal(toneFor({ tone: 'friendly' }, 9), 'friendly');
  assert.deepEqual([0, 1, 2, 3].map((n) => toneFor({ tone: 'escalate', escalateAfter: 2 }, n)), ['friendly', 'friendly', 'firm', 'firm']);
});

test('auto-reminders: next reminder date', () => {
  assert.equal(nextReminderAt(rule, { debtSince: ago(1), remindersSent: 0 }).getTime(), ago(-2).getTime());
  assert.equal(nextReminderAt(rule, { debtSince: ago(10), remindersSent: 1, lastSentAt: ago(1) }).getTime(), ago(-1).getTime());
  assert.equal(nextReminderAt(rule, { debtSince: ago(10), remindersSent: 3, lastSentAt: ago(1) }), null);
  assert.equal(nextReminderAt({ ...rule, enabled: false }, { debtSince: ago(1) }), null);
});

test('auto-reminders: reconcile keeps the start date when the amount changes and forgets settled debts', () => {
  const r = reconcileStates(
    [{ debtor: 'a', lastAmountPaise: 1000 }, { debtor: 'b', lastAmountPaise: 500 }],
    [{ from: 'a', amountPaise: 1500 }, { from: 'c', amountPaise: 200 }],
    NOON
  );
  assert.deepEqual(r.create, [{ debtor: 'c', debtSince: NOON, lastAmountPaise: 200 }]);
  assert.deepEqual(r.update, [{ debtor: 'a', lastAmountPaise: 1500 }]);
  assert.deepEqual(r.remove, ['b']);
});

test('reminder wording: friendly and firm, with and without days', () => {
  const base = { debtorName: 'Tasha', amountPaise: 160000, groupName: 'Coastal Trip' };
  assert.match(buildMessage({ ...base, tone: 'friendly', days: 5 }), /friendly reminder.*₹1,600\.00.*Coastal Trip \(pending 5 days\)/);
  assert.match(buildMessage({ ...base, tone: 'firm', days: 1, count: 3 }), /unpaid for 1 day \(reminder 3\)\. Please pay today/);
  // the existing manual/scheduled messages are unchanged
  assert.match(buildMessage({ ...base, tone: 'firm' }), /is overdue\. Please settle via UPI today/);
  assert.match(buildMessage({ ...base, tone: 'friendly', frequency: 'weekly' }), /\(weekly\)/);
});
