/* eslint-disable no-console */
/**
 * Seed the database with the demo data from the original EVENLY prototype.
 * Every balance shown in the app is COMPUTED from these records – for Ram Kishore it
 * works out to: you owe ₹850, owed to you ₹2,450, net +₹1,600 (as in the prototype).
 *
 *   npm run seed            (drops the configured database first!)
 */
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const env = require('../config/env');
const M = require('../models');
const { computeSplit } = require('../utils/splits');
const { toPaise } = require('../utils/money');
const rewardService = require('../services/rewardService');

const COASTAL_COVER = 'https://lh3.googleusercontent.com/aida/ALJJyrBS9xZfl7ADVdNCojWmFOOojfprU8xAQcVgRM-t26cwh9bJvY4cz0pfVy69F1_DPQuGEEs107z_AZVxl3BnaRtag_nSOleL2_mO5spX2_TGhX8oCXUtOOpxlDjOAKkh0aDDl-3RzpXtElhVE1V7Z0YhJxUf11F870XZyRsxlEaHMed0Z0RxRQW7yvIDPbf8FPMQNgNuYPmH2DUizzE4JvzMG-aesoEwI2w6eJRE-ghE7bvycV16YgdZOBhoobE';

const d = (s) => new Date(`${s}T12:00:00.000+05:30`);

async function main() {
  if (env.isProd) throw new Error('Refusing to seed a production database');
  await connectDB();
  console.log('[seed] dropping database…');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));

  const [ram, arjun, jaya, tasha, vikram, kavya] = await M.User.create([
    { name: 'Ram Kishore', phone: '+919360714820', upiId: 'ramkishore@okicici', onboardingCompleted: false, tourCompleted: false },
    { name: 'Arjun M.', phone: '+919840011111', upiId: 'arjun.m@okicici', onboardingCompleted: true, tourCompleted: true },
    { name: 'Jayadhavi', phone: '+919840122190', upiId: 'jayadhavi@oksbi', onboardingCompleted: true, tourCompleted: true },
    { name: 'Tasha', phone: '+919789044312', upiId: 'tasha@okhdfcbank', onboardingCompleted: true, tourCompleted: true },
    { name: 'Vikram R.', phone: '+919876500003', upiId: 'vikram.r@okaxis', onboardingCompleted: true, tourCompleted: true },
    { name: 'Kavya N.', phone: '+919876500004', onboardingCompleted: true, tourCompleted: true }, // no UPI ID → uses "Mark Paid"
  ]);

  const mkGroup = async (name, type, host, members, inviteCode, extra = {}) => {
    const g = await M.Group.create({ name, type, host: host._id, inviteCode, ...extra });
    await M.GroupMember.create(members.map((u, i) => ({ group: g._id, user: u._id, role: u === host ? 'host' : 'member', addedBy: host._id, joinedAt: new Date(Date.now() - (10 - i) * 1000) })));
    await M.Chat.create({ type: 'group', group: g._id });
    return g;
  };

  const coastal = await mkGroup('Coastal Trip', 'Trip', ram, [ram, arjun, jaya, tasha, vikram], 'COAST-2611', { coverImageUrl: COASTAL_COVER });
  const flat = await mkGroup('Flat 4B Roommates', 'Home', arjun, [arjun, ram, vikram], 'FLATB-4421');
  const friday = await mkGroup('Friday Dinner Club', 'Dining', ram, [ram, jaya, tasha, kavya], 'FRIDA-7310');

  const addExpense = async ({ group, title, amount, paidBy, createdBy, date, category, notes, members, isPrivate = false, mode = 'equal', values }) => {
    const total = toPaise(amount);
    const splits = computeSplit(total, mode, members.map((u, i) => ({ userId: String(u._id), value: values ? values[i] : undefined })));
    const exp = await M.Expense.create({
      group: group._id, title, amountPaise: total, paidBy: paidBy._id, createdBy: (createdBy || paidBy)._id, date: d(date), category, notes,
      splitMode: mode, isPrivate, participantIds: splits.map((s) => s.userId),
    });
    await M.Expense.collection.updateOne({ _id: exp._id }, { $set: { createdAt: d(date), updatedAt: d(date) } });
    exp.createdAt = d(date);
    await M.ExpenseParticipant.insertMany(splits.map((s) => ({ expense: exp._id, group: group._id, user: s.userId, amountPaise: s.amountPaise, inputValue: s.inputValue })));
    await M.ExpenseAuditLog.create({ expense: exp._id, group: group._id, actor: (createdBy || paidBy)._id, action: 'created', changes: [{ field: 'amount', from: null, to: `₹${amount}` }] });
    await rewardService.awardForExpense(exp, splits.map((s) => s.userId), null);
    return exp;
  };

  // ── Coastal Trip (₹14,200) ──
  const C5 = [ram, arjun, jaya, tasha, vikram];
  await addExpense({ group: coastal, title: 'Coastal Resort Dinner', amount: '6400', paidBy: ram, date: '2026-12-01', category: 'Food & Dining', notes: 'Dinner', members: C5 });
  await addExpense({ group: coastal, title: 'Scooter Rentals & Fuel', amount: '3200', paidBy: arjun, createdBy: ram, date: '2026-12-01', category: 'Travel & Fuel', notes: 'Petrol', members: C5 });
  await addExpense({ group: coastal, title: 'Beach Stay', amount: '3400', paidBy: vikram, createdBy: ram, date: '2026-12-02', category: 'Stay', notes: 'Hotel', members: C5 });
  await addExpense({ group: coastal, title: 'Cab & Toll Split', amount: '1200', paidBy: tasha, createdBy: ram, date: '2026-12-02', category: 'Travel & Fuel', notes: 'Cab', members: C5 });

  // ── Flat 4B (Arjun is host – Ram can't edit here) ──
  await addExpense({ group: flat, title: 'Electricity & Wi-Fi', amount: '2550', paidBy: arjun, date: '2026-12-06', category: 'Utilities', notes: 'Electricity', members: [arjun, ram, vikram] });
  // Private expense: only Arjun & Vikram (and host Arjun) can see it; Ram can't – but group totals include it
  await addExpense({ group: flat, title: 'Gym membership', amount: '600', paidBy: arjun, date: '2026-12-05', category: 'Other', notes: 'Monthly gym', members: [arjun, vikram], isPrivate: true });

  // ── Friday Dinner Club ──
  await addExpense({ group: friday, title: 'Truffles Dinner', amount: '3400', paidBy: ram, date: '2026-12-04', category: 'Food & Dining', notes: 'Dinner', members: [ram, jaya, tasha, kavya] });

  // ── Payments ──
  const pay = async ({ group, from, to, amount, note, status, date, utr, method = 'upi', resolved, disputeReason }) => {
    const at = d(date);
    const amountPaise = toPaise(amount);
    const history = [{ status: 'awaiting_confirmation', by: from._id, at, note }];
    const doc = { group: group._id, from: from._id, to: to._id, amountPaise, method, note, utr, status, initiatedAt: at, submittedAt: at, history };
    if (status === 'confirmed') { doc.confirmedAt = at; history.push({ status: 'confirmed', by: to._id, at }); }
    if (status === 'disputed' || status === 'resolved') { doc.disputedAt = at; doc.disputeReason = disputeReason; history.push({ status: 'disputed', by: to._id, at, note: disputeReason }); }
    if (status === 'resolved') { doc.resolvedAt = at; doc.resolvedAmountPaise = toPaise(resolved); history.push({ status: 'resolved', by: to._id, at, note: `Agreed amount ₹${resolved}` }); }
    const p = await M.Payment.create(doc);
    if (status === 'confirmed' || status === 'resolved') {
      const counted = status === 'resolved' ? toPaise(resolved) : amountPaise;
      await M.Settlement.create({ group: group._id, payment: p._id, from: from._id, to: to._id, amountPaise: counted, kind: status, note, settledAt: at });
      await rewardService.awardForPayment(p, counted, null);
    }
    return p;
  };

  await pay({ group: coastal, from: jaya, to: ram, amount: '1960', note: 'Resort dinner & stay share', status: 'confirmed', date: '2026-12-03', utr: '434298110001' });
  await pay({ group: coastal, from: jaya, to: arjun, amount: '360', note: 'Scooter fuel share', status: 'confirmed', date: '2026-12-03', utr: '434298110002' });
  await pay({ group: coastal, from: jaya, to: vikram, amount: '520', note: 'Hotel booking settlement', status: 'confirmed', date: '2026-12-03', utr: '434298110003' });
  await pay({ group: coastal, from: tasha, to: vikram, amount: '40', note: 'Cab balance', status: 'confirmed', date: '2026-12-03', method: 'cash' });
  await pay({ group: coastal, from: tasha, to: ram, amount: '400', note: 'Cab & toll share', status: 'disputed', date: '2026-12-04', utr: '434298110005', disputeReason: 'Amount mismatch flagged (₹400 vs ₹300) – not received in bank' });

  await pay({ group: friday, from: tasha, to: ram, amount: '850', note: 'Dinner payment', status: 'confirmed', date: '2026-12-04', utr: '434298110006' });
  await pay({ group: friday, from: kavya, to: ram, amount: '500', note: 'Dinner payment', status: 'confirmed', date: '2026-12-04', method: 'cash' });
  await pay({ group: friday, from: kavya, to: ram, amount: '400', note: 'Airport cab', status: 'resolved', resolved: '350', date: '2026-12-03', method: 'cash', disputeReason: 'Received ₹350 in cash, not ₹400' });
  await pay({ group: friday, from: jaya, to: ram, amount: '850', note: 'Truffles dinner share', status: 'awaiting_confirmation', date: '2026-12-07', utr: '434298112045' });

  // ── Chat, notifications, preferences ──
  const coastalChat = await M.Chat.findOne({ group: coastal._id });
  const msgs = [
    [arjun, 'Scooter bill is up. Fuel was ₹3,200 total.'],
    [jaya, 'Paid my share to all three of you 🙌'],
    [ram, 'Thanks! Tasha, can you check the cab amount? I got ₹300, not ₹400.'],
  ];
  for (const [u, text] of msgs) {
    // eslint-disable-next-line no-await-in-loop
    await M.Message.create({ chat: coastalChat._id, sender: u._id, text });
  }
  await M.Chat.updateOne({ _id: coastalChat._id }, { $set: { lastMessageAt: new Date(), lastMessagePreview: `Ram Kishore: ${msgs[2][1]}`.slice(0, 120) } });

  await M.Notification.create([
    { user: ram._id, type: 'payment_awaiting_confirmation', title: 'Confirm a payment', body: 'Jayadhavi says they paid you ₹850.00 via UPI (Ref 434298112045) – "Truffles dinner share". Check your bank app and confirm.', link: '/balances' },
    { user: ram._id, type: 'expense_added', title: 'Added: Electricity & Wi-Fi', body: 'Arjun M. added ₹2,550.00 in Flat 4B Roommates · your share ₹850.00.', link: '/activity' },
  ]);
  await M.UserPreference.create([{ user: ram._id, pinnedGroups: [coastal._id] }, { user: arjun._id }, { user: jaya._id }, { user: tasha._id }, { user: vikram._id }, { user: kavya._id }]);

  console.log('\n[seed] done. Demo accounts (OTP is shown in the app / server log in dev mode):');
  [ram, arjun, jaya, tasha, vikram, kavya].forEach((u) => console.log(`   ${u.name.padEnd(12)} ${u.phone.replace('+91', '')}`));
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('[seed] failed:', e);
  await mongoose.disconnect();
  process.exit(1);
});
