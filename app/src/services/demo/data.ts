/**
 * DEMO DATA ONLY – the prototype's sample people, groups, expenses and payments.
 * Lives in memory (resets on reload). Never used when the app talks to the real API.
 * Mirrors backend/scripts/seed.js, so balances work out identically:
 * Ram owes ₹850, is owed ₹2,450, net +₹1,600.
 */
import { computeSplit } from '../../utils/splits';
import type { SplitMode, PaymentStatus } from '../../types/api';

export interface DUser { id: string; name: string; phone: string; upiId: string; avatarUrl: string | null; onboardingCompleted: boolean; tourCompleted: boolean; status: 'active' | 'invited' | 'deleted' }
export interface DGroup { id: string; name: string; type: string; host: string; inviteCode: string; coverImageUrl: string | null; photoUrl?: string | null; coverUrl?: string | null; coverPreset?: 'Trip' | 'Home' | 'Dining' | 'Office' | 'Other' | null; updatedAt: number }
export interface DMember { group: string; user: string; role: 'host' | 'member'; joinedAt: number }
export interface DAttachment { id: string; originalName: string; mimeType: 'image/jpeg' | 'image/png' | 'application/pdf'; size: number; blob: Blob }
export interface DExpense {
  id: string; group: string; title: string; amountPaise: number; paidBy: string; createdBy: string; date: string; category: string; notes: string;
  splitMode: SplitMode; isPrivate: boolean; status: 'active' | 'corrected' | 'deleted'; correctionOf: string | null; correctedBy: string | null;
  deleteReason: string | null; createdAt: number; attachments: DAttachment[]; source: 'manual' | 'ocr';
  shares: { userId: string; amountPaise: number; inputValue: number | null }[];
}
export interface DPayment {
  id: string; group: string; from: string; to: string; amountPaise: number; resolvedAmountPaise: number | null; method: 'upi' | 'cash';
  note: string; utr: string | null; status: PaymentStatus; disputeReason: string | null; createdAt: number; date: number; upiIdUsed?: string | null;
}
export interface DAudit { id: string; expense: string; actor: string; action: string; changes: { field: string; from: unknown; to: unknown }[]; reason: string | null; at: number }
export interface DNotification { id: string; user: string; type: string; title: string; body: string; link: string; readAt: number | null; createdAt: number }
export interface DReward { id: string; user: string; sourceType: 'expense' | 'payment'; sourceId: string; group: string; amountPaise: number; coins: number; status: 'credited' | 'reversed'; description: string; reversalReason: string | null; createdAt: number }
export interface DSettlement { id: string; group: string; payment: string; from: string; to: string; amountPaise: number; kind: 'confirmed' | 'resolved'; note: string; settledAt: number }
export interface DChat { id: string; type: 'group' | 'direct'; group: string | null; members: string[]; lastMessageAt: number; lastMessagePreview: string }
export interface DMessage { id: string; chat: string; sender: string; text: string; createdAt: number }
export interface DPrefs { theme: 'light' | 'dark'; language: 'en' | 'ta'; pinnedGroups: string[]; pinnedChats: string[]; notifications: { expenseAdded: boolean; paymentUpdates: boolean; paymentReminders: boolean; chatMessages: boolean }; reminders: { id: string; debtor: string; group: string; frequency: string; tone: string; nextRunAt: number; lastSentAt: number | null; active: boolean }[]; autoReminders?: DAutoReminder[] }
export interface DAutoReminder { group: string; enabled: boolean; afterDays: number; frequency: 'daily' | 'every_2_days' | 'weekly'; tone: 'friendly' | 'firm' | 'escalate'; escalateAfter: number; maxReminders: number }

export interface DemoDB {
  users: DUser[]; groups: DGroup[]; members: DMember[]; expenses: DExpense[]; payments: DPayment[]; audit: DAudit[];
  notifications: DNotification[]; rewards: DReward[]; settlements: DSettlement[]; chats: DChat[]; messages: DMessage[];
  prefs: Record<string, DPrefs>; seq: number;
}

export const REWARD_THRESHOLD_PAISE = 100000;
export const REWARD_COINS = 2;

const t = (iso: string) => new Date(`${iso}T12:00:00+05:30`).getTime();

export function defaultPrefs(): DPrefs {
  return { theme: 'light', language: 'en', pinnedGroups: [], pinnedChats: [], notifications: { expenseAdded: true, paymentUpdates: true, paymentReminders: true, chatMessages: true }, reminders: [] };
}

export function createDemoDB(): DemoDB {
  const db: DemoDB = { users: [], groups: [], members: [], expenses: [], payments: [], audit: [], notifications: [], rewards: [], settlements: [], chats: [], messages: [], prefs: {}, seq: 1000 };
  const user = (id: string, name: string, phone: string, upiId: string, first = false): DUser => ({ id, name, phone, upiId, avatarUrl: null, onboardingCompleted: !first, tourCompleted: !first, status: 'active' });
  db.users.push(
    user('ram', 'Ram Kishore', '9360714820', 'ramkishore@okicici', true),
    user('arjun', 'Arjun M.', '9840011111', 'arjun.m@okicici'),
    user('jaya', 'Jayadhavi', '9840122190', 'jayadhavi@oksbi'),
    user('tasha', 'Tasha', '9789044312', 'tasha@okhdfcbank'),
    user('vikram', 'Vikram R.', '9876500003', 'vikram.r@okaxis'),
    user('kavya', 'Kavya N.', '9876500004', ''),
  );
  db.users.forEach((u) => { db.prefs[u.id] = defaultPrefs(); });

  const group = (id: string, name: string, type: string, host: string, code: string, members: string[]) => {
    db.groups.push({ id, name, type, host, inviteCode: code, coverImageUrl: null, updatedAt: t('2026-12-07') });
    members.forEach((m, i) => db.members.push({ group: id, user: m, role: m === host ? 'host' : 'member', joinedAt: i }));
    db.chats.push({ id: `chat-${id}`, type: 'group', group: id, members: [], lastMessageAt: t('2026-12-04'), lastMessagePreview: '' });
  };
  group('coastal', 'Coastal Trip', 'Trip', 'ram', 'COAST-2611', ['ram', 'arjun', 'jaya', 'tasha', 'vikram']);
  group('flat', 'Flat 4B Roommates', 'Home', 'arjun', 'FLATB-4421', ['arjun', 'ram', 'vikram']);
  group('friday', 'Friday Dinner Club', 'Dining', 'ram', 'FRIDA-7310', ['ram', 'jaya', 'tasha', 'kavya']);

  const expense = (id: string, g: string, title: string, rupees: number, paidBy: string, date: string, category: string, notes: string, members: string[], isPrivate = false) => {
    const amountPaise = rupees * 100;
    const shares = computeSplit(amountPaise, 'equal', members.map((m) => ({ userId: m })));
    db.expenses.push({ id, group: g, title, amountPaise, paidBy, createdBy: paidBy, date: new Date(t(date)).toISOString(), category, notes, splitMode: 'equal', isPrivate, status: 'active', correctionOf: null, correctedBy: null, deleteReason: null, createdAt: t(date), attachments: [], source: 'manual', shares });
    db.audit.push({ id: `a-${id}`, expense: id, actor: paidBy, action: 'created', changes: [], reason: null, at: t(date) });
    if (amountPaise > REWARD_THRESHOLD_PAISE && !isPrivate) {
      db.rewards.push({ id: `r-${id}`, user: paidBy, sourceType: 'expense', sourceId: id, group: g, amountPaise, coins: REWARD_COINS, status: 'credited', description: `Expense "${title}" · ₹${rupees.toLocaleString('en-IN')}.00`, reversalReason: null, createdAt: t(date) });
    }
  };
  const C5 = ['ram', 'arjun', 'jaya', 'tasha', 'vikram'];
  expense('e1', 'coastal', 'Coastal Resort Dinner', 6400, 'ram', '2026-12-01', 'Food & Dining', 'Dinner', C5);
  expense('e2', 'coastal', 'Scooter Rentals & Fuel', 3200, 'arjun', '2026-12-01', 'Travel & Fuel', 'Petrol', C5);
  expense('e3', 'coastal', 'Beach Stay', 3400, 'vikram', '2026-12-02', 'Stay', 'Hotel', C5);
  expense('e4', 'coastal', 'Cab & Toll Split', 1200, 'tasha', '2026-12-02', 'Travel & Fuel', 'Cab', C5);
  expense('e5', 'flat', 'Electricity & Wi-Fi', 2550, 'arjun', '2026-12-06', 'Utilities', 'Electricity', ['arjun', 'ram', 'vikram']);
  expense('e6', 'flat', 'Gym membership', 600, 'arjun', '2026-12-05', 'Other', 'Monthly gym', ['arjun', 'vikram'], true);
  expense('e7', 'friday', 'Truffles Dinner', 3400, 'ram', '2026-12-04', 'Food & Dining', 'Dinner', ['ram', 'jaya', 'tasha', 'kavya']);

  const pay = (id: string, g: string, from: string, to: string, rupees: number, note: string, status: PaymentStatus, date: string, utr: string | null, extra: Partial<DPayment> = {}) => {
    const p: DPayment = { id, group: g, from, to, amountPaise: rupees * 100, resolvedAmountPaise: null, method: utr ? 'upi' : 'cash', note, utr, status, disputeReason: null, createdAt: t(date), date: t(date), ...extra };
    db.payments.push(p);
    if (status === 'confirmed' || status === 'resolved') {
      const counted = status === 'resolved' ? p.resolvedAmountPaise ?? p.amountPaise : p.amountPaise;
      db.settlements.push({ id: `s-${id}`, group: g, payment: id, from, to, amountPaise: counted, kind: status, note, settledAt: t(date) });
      if (counted > REWARD_THRESHOLD_PAISE) db.rewards.push({ id: `r-${id}`, user: from, sourceType: 'payment', sourceId: id, group: g, amountPaise: counted, coins: REWARD_COINS, status: 'credited', description: `Settlement · ₹${(counted / 100).toLocaleString('en-IN')}.00`, reversalReason: null, createdAt: t(date) });
    }
  };
  pay('p1', 'coastal', 'jaya', 'ram', 1960, 'Resort dinner & stay share', 'confirmed', '2026-12-03', '434298110001');
  pay('p2', 'coastal', 'jaya', 'arjun', 360, 'Scooter fuel share', 'confirmed', '2026-12-03', '434298110002');
  pay('p3', 'coastal', 'jaya', 'vikram', 520, 'Hotel booking settlement', 'confirmed', '2026-12-03', '434298110003');
  pay('p4', 'coastal', 'tasha', 'vikram', 40, 'Cab balance', 'confirmed', '2026-12-03', null);
  pay('p5', 'coastal', 'tasha', 'ram', 400, 'Cab & toll share', 'disputed', '2026-12-04', '434298110005', { disputeReason: 'Amount mismatch flagged (₹400 vs ₹300) – not received in bank' });
  pay('p6', 'friday', 'tasha', 'ram', 850, 'Dinner payment', 'confirmed', '2026-12-04', '434298110006');
  pay('p7', 'friday', 'kavya', 'ram', 500, 'Dinner payment', 'confirmed', '2026-12-04', null);
  pay('p8', 'friday', 'kavya', 'ram', 400, 'Airport cab', 'resolved', '2026-12-03', null, { resolvedAmountPaise: 35000, disputeReason: null });
  pay('p9', 'friday', 'jaya', 'ram', 850, 'Truffles dinner share', 'awaiting_confirmation', '2026-12-07', '434298112045');

  [['arjun', 'Scooter bill is up. Fuel was ₹3,200 total.'], ['jaya', 'Paid my share to all three of you 🙌'], ['ram', 'Thanks! Tasha, can you check the cab amount? I got ₹300, not ₹400.']].forEach(([s, text], i) =>
    db.messages.push({ id: `m${i}`, chat: 'chat-coastal', sender: s, text, createdAt: t('2026-12-04') + i * 60000 }));
  const coastalChat = db.chats.find((c) => c.id === 'chat-coastal');
  if (coastalChat) coastalChat.lastMessagePreview = 'Ram Kishore: Thanks! Tasha, can you check the cab amount?';

  db.notifications.push(
    { id: 'n1', user: 'ram', type: 'payment_awaiting_confirmation', title: 'Confirm a payment', body: 'Jayadhavi says they paid you ₹850.00 via UPI (Ref 434298112045) – "Truffles dinner share".', link: '/balances', readAt: null, createdAt: t('2026-12-07') },
    { id: 'n2', user: 'ram', type: 'expense_added', title: 'Added: Electricity & Wi-Fi', body: 'Arjun M. added ₹2,550.00 in Flat 4B Roommates · your share ₹850.00.', link: '/activity', readAt: null, createdAt: t('2026-12-06') },
  );
  db.prefs.ram.pinnedGroups = ['coastal'];
  return db;
}
