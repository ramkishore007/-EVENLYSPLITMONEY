/**
 * Shapes returned by the EVENLY API (backend/controllers/*). Money is always integer paise.
 * The demo data source (services/demo) returns exactly the same shapes.
 */
export type ID = string;
export type Theme = 'light' | 'dark';
export type Lang = 'en' | 'ta';
export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares';
export type PaymentStatus = 'initiated' | 'awaiting_confirmation' | 'confirmed' | 'disputed' | 'resolved' | 'cancelled' | 'failed';
export type Bucket = 'pending' | 'awaiting' | 'settled' | 'disputed';

export interface PublicUser {
  id: ID;
  name: string;
  avatarUrl: string | null;
  status?: 'invited' | 'active' | 'deleted';
}

export interface SelfUser {
  id: ID;
  userCode?: string;
  name: string;
  phone: string | null;
  email: string | null;
  upiId: string;
  avatarUrl: string | null;
  onboardingCompleted: boolean;
  tourCompleted?: boolean;
  createdAt?: string;
}

export interface Preferences {
  theme: Theme;
  language: Lang;
  notifications?: NotificationPrefs;
}
export interface NotificationPrefs {
  expenseAdded: boolean;
  paymentUpdates: boolean;
  paymentReminders: boolean;
  chatMessages: boolean;
}

export interface SessionPayload {
  token: string;
  user: SelfUser;
  preferences: Preferences;
  isNewUser: boolean;
}

export interface Providers {
  phoneAuth?: 'firebase' | 'server';
  razorpay?: { keyId: string } | null;
  otp: { mode: string; length: number; resendSeconds: number };
  google: { clientId: string } | null;
  apple: { clientId: string } | null;
}

export interface OtpRequestResult {
  message: string;
  phone: string;
  resendIn: number;
  length: number;
  devOtp?: string;
}

export type CoverPreset = 'Trip' | 'Home' | 'Dining' | 'Office' | 'Other';

export interface GroupCard {
  id: ID;
  name: string;
  type: string;
  coverImageUrl: string | null;
  /** Group photo (DP) and cover banner; coverPreset = built-in illustration when there's no cover photo */
  photoUrl?: string | null;
  coverUrl?: string | null;
  coverPreset?: CoverPreset | null;
  memberPreview?: PublicUser[];
  memberCount: number;
  totalSpentPaise: number;
  expenseCount: number;
  myNetPaise: number;
  pinned: boolean;
  isHost: boolean;
}

export interface Dashboard {
  netPaise: number;
  owePaise: number;
  owedPaise: number;
  pendingCount: number;
  pendingAmountPaise: number;
  activeGroupCount: number;
  groups: GroupCard[];
  coins: number;
  unreadNotifications: number;
}

export interface Member extends PublicUser {
  role: 'host' | 'member';
  isYou: boolean;
  hasUpi?: boolean;
}

/** What a group member sees when tapping another member's picture */
export interface MemberProfile extends PublicUser {
  userCode: string | null;
  upiId: string | null;
  role: 'host' | 'member';
  isYou: boolean;
  joinedGroupAt: string | null;
  sharedGroups: number;
  netInGroupPaise: number;
  youOwePaise: number;
  owesYouPaise: number;
}

export type AutoReminderTone = 'friendly' | 'firm' | 'escalate';
export interface AutoReminderRule {
  enabled: boolean;
  afterDays: number;
  frequency: 'daily' | 'every_2_days' | 'weekly';
  tone: AutoReminderTone;
  escalateAfter: number;
  maxReminders: number;
}
export interface AutoReminderOverdue {
  debtor: PublicUser;
  amountPaise: number;
  awaitingConfirmationPaise: number;
  daysUnpaid: number;
  remindersSent: number;
  lastSentAt: string | null;
  nextReminderAt: string | null;
}
export interface AutoReminderData {
  rule: AutoReminderRule;
  previews?: { friendly: { title: string; body: string }; firm: { title: string; body: string } };
  overdue: AutoReminderOverdue[];
}

export interface GroupInfo {
  id: ID;
  name: string;
  type: string;
  coverImageUrl?: string | null;
  /** Group photo (DP) and cover banner are separate images */
  photoUrl?: string | null;
  coverUrl?: string | null;
  coverPreset?: CoverPreset | null;
  inviteCode: string;
  inviteLink: string;
  hostId: ID;
  isHost: boolean;
  myRole: 'host' | 'member';
  pinned: boolean;
  chatId: ID | null;
}

export interface GroupExpenseRow {
  id: ID;
  title: string;
  amountPaise: number;
  paidBy: PublicUser;
  date: string;
  category: string;
  notes: string;
  isPrivate: boolean;
  mySharePaise: number;
  attachmentCount: number;
}

export interface GroupDetail {
  group: GroupInfo;
  members: Member[];
  totalSpentPaise: number;
  myNetPaise: number;
  balances: { user: PublicUser; direction: 'owes_you' | 'you_owe' | 'settled'; amountPaise: number }[];
  expenses: GroupExpenseRow[];
  hiddenPrivateCount: number;
}

export interface Attachment {
  id: ID;
  originalName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  size: number;
  uploadedAt?: string;
}

export interface Expense {
  id: ID;
  groupId: ID;
  groupName: string;
  title: string;
  amountPaise: number;
  paidBy: PublicUser;
  createdBy: PublicUser;
  date: string;
  category: string;
  notes: string;
  splitMode: SplitMode;
  isPrivate: boolean;
  status: 'active' | 'corrected' | 'deleted';
  source: 'manual' | 'ocr';
  participants: { user: PublicUser; amountPaise: number; inputValue: number | null }[];
  mySharePaise: number;
  attachments: Attachment[];
  canEdit: boolean;
  correctionOf: ID | null;
  correctedBy: ID | null;
  deleteReason: string | null;
  requiresCorrectionForFinancialEdits?: boolean;
}

export interface ExpenseInput {
  groupId: ID;
  title: string;
  amount: string;
  paidBy: ID;
  date: string;
  category: string;
  notes: string;
  splitMode: SplitMode;
  participants: { userId: ID; value?: string }[];
  isPrivate: boolean;
  source: 'manual' | 'ocr';
  removeAttachmentIds: ID[];
  reason?: string;
}

export interface AuditEntry {
  id: ID;
  expenseId: ID;
  action: string;
  actor: PublicUser | null;
  changes: { field: string; from: unknown; to: unknown }[];
  reason: string | null;
  at: string;
}

export interface Payment {
  id: ID;
  groupId: ID;
  groupName: string;
  from: PublicUser;
  to: PublicUser;
  toUpiId?: string | null;
  amountPaise: number;
  resolvedAmountPaise: number | null;
  method: 'upi' | 'cash' | 'razorpay';
  note: string;
  utr: string | null;
  status: PaymentStatus;
  disputeReason: string | null;
  date?: string;
  upiUrl?: string | null;
}

export interface BalanceEdge {
  groupId: ID;
  groupName: string;
  from: PublicUser;
  to: PublicUser;
  amountPaise: number;
  toHasUpi: boolean | null;
}

export interface Balances {
  owePaise: number;
  owedPaise: number;
  netPaise: number;
  pendingCount: number;
  pendingAmountPaise: number;
  edges: BalanceEdge[];
  payments: Payment[];
}

export interface ActivityItem {
  kind: 'expense' | 'payment';
  id: ID;
  title: string;
  groupId: ID;
  groupName: string;
  date: string;
  amountPaise: number;
  bucket: Bucket;
  statusLabel: string;
  // expense
  paidBy?: PublicUser;
  paidByYou?: boolean;
  mySharePaise?: number;
  isPrivate?: boolean;
  category?: string;
  notes?: string;
  payAction?: { groupId: ID; toUserId: ID; amountPaise: number } | null;
  // payment
  from?: PublicUser;
  to?: PublicUser;
  direction?: 'in' | 'out';
  method?: 'upi' | 'cash' | 'razorpay';
  utr?: string | null;
  status?: PaymentStatus;
}

export interface TrackerPaymentRow {
  id: ID;
  from: PublicUser;
  to: PublicUser;
  amountPaise: number;
  resolvedAmountPaise: number | null;
  status: PaymentStatus;
  method: 'upi' | 'cash' | 'razorpay';
  note: string;
  utr: string | null;
  disputeReason: string | null;
  date: string;
}

export interface Tracker {
  group: { id: ID; name: string };
  totalOutstandingPaise: number;
  members: { user: PublicUser; netPaise: number; owesPaise: number; receivablePaise: number }[];
  edges: { from: PublicUser; to: PublicUser; amountPaise: number; status: PaymentStatus | 'pending'; latestPayment: TrackerPaymentRow | null }[];
  payments: TrackerPaymentRow[];
}

export interface SettlementSummaryData {
  group: { id: ID; name: string };
  totalSpentPaise: number;
  naiveTransactionCount: number;
  simplifiedTransactionCount: number;
  plan: { from: PublicUser; to: PublicUser; amountPaise: number; inflightStatus: PaymentStatus | null; inflightAmountPaise: number }[];
  history: { id: ID; from: PublicUser; to: PublicUser; amountPaise: number; kind: 'confirmed' | 'resolved'; note?: string; settledAt: string }[];
}

export interface RewardsData {
  totalCoins: number;
  qualifyingCount: number;
  rules: { thresholdPaise: number; coinsPerTransaction: number; text: string[] };
  history: { id: ID; sourceType: 'expense' | 'payment'; groupName: string; transactionAmountPaise: number; coins: number; status: 'credited' | 'reversed'; description: string; reversalReason: string | null; createdAt: string }[];
}

export interface NotificationItem {
  id: ID;
  type: string;
  title: string;
  body?: string;
  link?: string;
  readAt: string | null;
  createdAt: string;
}

export interface ReminderData {
  candidates: { debtor: PublicUser; groupId: ID; groupName: string; amountPaise: number }[];
  receiveReminders: boolean;
  schedules: { id: ID; debtor: PublicUser; groupId: ID; groupName: string; frequency: string; frequencyLabel: string; tone: string; nextRunAt: string; lastSentAt: string | null }[];
}

export interface ChatSummary {
  id: ID;
  type: 'group' | 'direct';
  title: string;
  groupId: ID | null;
  otherUser: PublicUser | null;
  lastMessagePreview: string;
  lastMessageAt: string;
  pinned: boolean;
}

export interface ChatMessage {
  id: ID;
  chatId?: ID;
  text: string;
  sender: PublicUser;
  mine: boolean;
  createdAt: string;
}

export interface Contact extends PublicUser {
  phone: string | null;
}

export interface OcrResult {
  provider: string;
  confidence: number;
  rawText: string;
  merchant: string;
  amount: string;
  date: string | null;
}

export interface ContactMatch { phone: string; user: PublicUser & { userCode?: string } }

export interface RazorpayOrder {
  payment: Payment;
  checkout: { key: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: { name?: string; contact?: string; email?: string }; notes?: Record<string, string> };
}
