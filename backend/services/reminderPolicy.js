/**
 * Pure decision rules for AUTOMATIC payment reminders ("remind anyone who hasn't paid me in N days").
 * No database and no clock: everything is passed in, so it is fully unit-tested (tests/reminderPolicy.test.js).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const FREQUENCY_DAYS = { daily: 1, every_2_days: 2, weekly: 7 };

/** No automatic reminders between 9 pm and 9 am India time. */
function isQuietHour(now) {
  const h = new Date(now.getTime() + IST_OFFSET_MS).getUTCHours();
  return h >= 21 || h < 9;
}

function daysBetween(from, to) {
  return Math.max(0, Math.floor((to.getTime() - new Date(from).getTime()) / DAY_MS));
}

/** friendly | firm; 'escalate' = friendly for the first `escalateAfter` reminders, then firm. */
function toneFor(rule, remindersSent) {
  if (rule.tone === 'escalate') return remindersSent < (rule.escalateAfter || 2) ? 'friendly' : 'firm';
  return rule.tone === 'firm' ? 'firm' : 'friendly';
}

/**
 * Should a reminder go out for this debt right now?
 * @param {{rule: object, state: object, owedPaise: number, pendingPaise?: number, now: Date}} p
 *   owedPaise   – what the debtor owes the rule owner in the simplified plan
 *   pendingPaise – the debtor's payments to the owner still awaiting confirmation / disputed
 */
function decideReminder({ rule, state, owedPaise, pendingPaise = 0, now }) {
  if (!rule || !rule.enabled) return { send: false, reason: 'disabled' };
  if (!state) return { send: false, reason: 'no-state' };
  const duePaise = owedPaise - pendingPaise;
  if (duePaise <= 0) return { send: false, reason: 'awaiting-confirmation' };
  const days = daysBetween(state.debtSince, now);
  if (days < rule.afterDays) return { send: false, reason: 'not-due-yet', days };
  if ((state.remindersSent || 0) >= rule.maxReminders) return { send: false, reason: 'max-reached', days };
  const gap = (FREQUENCY_DAYS[rule.frequency] || 2) * DAY_MS;
  if (state.lastSentAt && now.getTime() - new Date(state.lastSentAt).getTime() < gap) return { send: false, reason: 'repeat-wait', days };
  return { send: true, reason: 'due', tone: toneFor(rule, state.remindersSent || 0), days, duePaise };
}

/** When the next automatic reminder is due (for display), or null if none will be sent. */
function nextReminderAt(rule, state) {
  if (!rule || !rule.enabled || !state) return null;
  if ((state.remindersSent || 0) >= rule.maxReminders) return null;
  const first = new Date(new Date(state.debtSince).getTime() + rule.afterDays * DAY_MS);
  if (!state.lastSentAt) return first;
  const again = new Date(new Date(state.lastSentAt).getTime() + (FREQUENCY_DAYS[rule.frequency] || 2) * DAY_MS);
  return again > first ? again : first;
}

/**
 * Compare stored states with the debts currently owed to one person.
 * @param {{debtor: string, lastAmountPaise: number}[]} states
 * @param {{from: string, amountPaise: number, since?: Date}[]} debts
 * @returns {{create: object[], update: object[], remove: string[]}} remove = debtors now fully settled
 */
function reconcileStates(states, debts, now) {
  const byDebtor = new Map(states.map((s) => [String(s.debtor), s]));
  const create = [];
  const update = [];
  const seen = new Set();
  debts.forEach((d) => {
    if (!(d.amountPaise > 0)) return;
    const debtor = String(d.from);
    seen.add(debtor);
    const s = byDebtor.get(debtor);
    if (!s) create.push({ debtor, debtSince: d.since || now, lastAmountPaise: d.amountPaise });
    // Amount changed (new expense or a part-payment): still the same unpaid debt, so debtSince is kept.
    else if (s.lastAmountPaise !== d.amountPaise) update.push({ debtor, lastAmountPaise: d.amountPaise });
  });
  return { create, update, remove: [...byDebtor.keys()].filter((d) => !seen.has(d)) };
}

module.exports = { DAY_MS, FREQUENCY_DAYS, isQuietHour, daysBetween, toneFor, decideReminder, nextReminderAt, reconcileStates };
