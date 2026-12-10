# EVENLY database (MongoDB Atlas)

One MongoDB database, 16 collections, managed with Mongoose. Every document has an ObjectId `_id`;
people also get a short, human-friendly **unique user ID** (`userCode`, e.g. `EVN-7K2M9QXA`) that
support staff and users can read aloud.

## Rules that hold everywhere

- **Money is stored as integer paise** (`amountPaise: 125050` = ₹1,250.50). Never floats.
  Splits use largest-remainder rounding, so shares always add up to the total exactly.
- **Balances are derived, not stored.** A member's balance is computed from `Expense` +
  `ExpenseParticipant` minus confirmed/resolved `Payment`s. There is no balance column to drift out of sync.
- **Financial writes run in transactions** (payment confirmation, Razorpay capture, expense edits).
  That is why Atlas (a replica set) is required in production.
- **Nothing financial is hard-deleted.** Expenses get `status: deleted`, payments `cancelled`/`failed`,
  deleted users are anonymised ("Deleted user") so the other members' balances stay correct.
- **Audit trails are append-only:** `ExpenseAuditLog` (every expense change) and `AdminAuditLog`
  (every admin sign-in and action).

## How the collections relate

```
User ─┬─< GroupMember >── Group ──< Expense ──< ExpenseParticipant >── User
      │                     │          └──< ExpenseAuditLog
      │                     ├──< Payment (from User → to User) ──1 Settlement
      │                     └──1 Chat (type group) ──< Message
      ├──< Reward (coins for qualifying payments)
      ├──< Notification
      ├──1 UserPreference
      └──< OtpCode (phone, TTL – only with PHONE_AUTH=server)

Admin ──< AdminAuditLog
```

| What the spec asks for | Where it lives |
|---|---|
| User profiles, unique ID | `User` (`userCode`, `phone`, `name`, `upiId`, `avatarUrl`, `status`) |
| Registration details | `User.registration` (method, platform, IP, user agent, time), `loginCount`, `lastLoginAt/Platform` |
| Groups & memberships | `Group`, `GroupMember` (role host/member, status active/left, pin) |
| Activities | `Expense`, `ExpenseAuditLog`, `Payment`, `Notification` (the Activity feed is built from these) |
| Balances | computed by `services/ledger` from expenses and confirmed payments |
| Settlements | `Settlement` (created when a payment is confirmed/resolved) |
| Payment history | `Payment` (UPI, cash, Razorpay; status lifecycle, gateway IDs, payout state) |
| Notifications | `Notification` (+ realtime Socket.IO push) |
| Admin accounts & RBAC | `Admin` (bcrypt hash, role superadmin/admin/support), `AdminAuditLog` |

### Payment lifecycle

```
UPI app / cash:  initiated → awaiting_confirmation → confirmed           (receiver taps "Received")
                                                  ↘ disputed → resolved (agreed amount) | cancelled
Razorpay:        initiated → confirmed  (signature/webhook verified, captured)   | failed
                 payoutStatus: pending → paid_out (admin records UTR)  or  routed (Razorpay Route)
```

Only `confirmed` and `resolved` payments reduce balances.

## Collections

Generated from the Mongoose models (`cd backend && npm run docs:schema`). `createdAt`/`updatedAt`
are maintained automatically.

### Admin  `admins`

| Field | Type | Rules |
|---|---|---|
| `email` | String | required; unique; max length 254 |
| `name` | String | required; max length 60 |
| `passwordHash` | String | required; hidden by default |
| `role` | String | one of: superadmin, admin, support; default "support" |
| `status` | String | one of: active, disabled; default "active" |
| `tokenVersion` | Number | default 0 |
| `failedLogins` | Number | default 0 |
| `lockedUntil` | Date |  |
| `lastLoginAt` | Date |  |
| `lastLoginIp` | String |  |
| `passwordChangedAt` | Date |  |
| `createdBy` | ObjectId → Admin |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"email":1}` unique

### AdminAuditLog  `adminauditlogs`

| Field | Type | Rules |
|---|---|---|
| `admin` | ObjectId → Admin |  |
| `adminEmail` | String |  |
| `action` | String | required |
| `targetType` | String | one of: user, group, payment, admin, system; default "system" |
| `targetId` | String |  |
| `details` | Mixed |  |
| `ip` | String |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |

Indexes:
- `{"createdAt":-1}`
- `{"admin":1,"createdAt":-1}`
- `{"targetType":1,"targetId":1}`

### Chat  `chats`

| Field | Type | Rules |
|---|---|---|
| `type` | String | required; one of: group, direct |
| `group` | ObjectId → Group |  |
| `members` | [ObjectId→User] |  |
| `directKey` | String |  |
| `lastMessageAt` | Date |  |
| `lastMessagePreview` | String | max length 120 |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"group":1}` unique (partial)
- `{"directKey":1}` unique (partial)
- `{"members":1}`

### Expense  `expenses`

| Field | Type | Rules |
|---|---|---|
| `group` | ObjectId → Group | required |
| `title` | String | required; max length 80 |
| `amountPaise` | Number | required; min 1 |
| `paidBy` | ObjectId → User | required |
| `createdBy` | ObjectId → User | required |
| `date` | Date | required |
| `category` | String | required; max length 40 |
| `notes` | String | required; max length 200 |
| `splitMode` | String | required; one of: equal, exact, percent, shares |
| `isPrivate` | Boolean | default false |
| `participantIds` | [ObjectId→User] |  |
| `attachments` | [undefined] |  |
| `status` | String | one of: active, corrected, deleted; default "active" |
| `correctionOf` | ObjectId → Expense |  |
| `correctedBy` | ObjectId → Expense |  |
| `deletedAt` | Date |  |
| `deletedBy` | ObjectId → User |  |
| `deleteReason` | String | max length 200 |
| `source` | String | one of: manual, ocr; default "manual" |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"group":1,"status":1,"date":-1}`
- `{"participantIds":1,"status":1}`
- `{"paidBy":1}`

### ExpenseAuditLog  `expenseauditlogs`

| Field | Type | Rules |
|---|---|---|
| `expense` | ObjectId → Expense | required |
| `group` | ObjectId → Group | required |
| `actor` | ObjectId → User | required |
| `action` | String | required; one of: created, updated, corrected, correction_created, deleted, attachment_added, attachment_removed |
| `changes` | [undefined] |  |
| `reason` | String | max length 200 |
| `relatedExpense` | ObjectId → Expense |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |

Indexes:
- `{"expense":1,"createdAt":-1}`

### ExpenseParticipant  `expenseparticipants`

| Field | Type | Rules |
|---|---|---|
| `expense` | ObjectId → Expense | required |
| `group` | ObjectId → Group | required |
| `user` | ObjectId → User | required |
| `amountPaise` | Number | required; min 0 |
| `inputValue` | Number | default null |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"expense":1,"user":1}` unique
- `{"group":1,"user":1}`

### Group  `groups`

| Field | Type | Rules |
|---|---|---|
| `name` | String | required; max length 60 |
| `type` | String | one of: Trip, Home, Dining, Office, Other; default "Trip" |
| `host` | ObjectId → User | required |
| `inviteCode` | String | required; unique |
| `coverImageUrl` | String |  |
| `currency` | String | default "INR" |
| `archived` | Boolean | default false |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"host":1}`
- `{"inviteCode":1}` unique

### GroupMember  `groupmembers`

| Field | Type | Rules |
|---|---|---|
| `group` | ObjectId → Group | required |
| `user` | ObjectId → User | required |
| `role` | String | one of: host, member; default "member" |
| `status` | String | one of: active, left; default "active" |
| `addedBy` | ObjectId → User |  |
| `joinedAt` | Date |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"group":1,"user":1}` unique
- `{"user":1,"status":1}`

### Message  `messages`

| Field | Type | Rules |
|---|---|---|
| `chat` | ObjectId → Chat | required |
| `sender` | ObjectId → User | required |
| `text` | String | required; max length 1000 |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"chat":1,"createdAt":-1}`

### Notification  `notifications`

| Field | Type | Rules |
|---|---|---|
| `user` | ObjectId → User | required |
| `type` | String | required; one of: expense_added, expense_updated, expense_deleted, group_added, payment_pending, payment_awaiting_confirmation, payment_confirmed, payment_disputed, payment_resolved, reminder, reward, chat_message |
| `title` | String | required; max length 120 |
| `body` | String | max length 400 |
| `link` | String | max length 200 |
| `data` | Mixed |  |
| `readAt` | Date | default null |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"user":1,"createdAt":-1}`
- `{"user":1,"readAt":1}`

### OtpCode  `otpcodes`

| Field | Type | Rules |
|---|---|---|
| `phone` | String | required; unique |
| `codeHash` | String | required |
| `attempts` | Number | default 0 |
| `lastSentAt` | Date | required |
| `expiresAt` | Date | required |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"phone":1}` unique
- `{"expiresAt":1}` TTL 0s

### Payment  `payments`

| Field | Type | Rules |
|---|---|---|
| `group` | ObjectId → Group | required |
| `from` | ObjectId → User | required |
| `to` | ObjectId → User | required |
| `amountPaise` | Number | required; min 1 |
| `resolvedAmountPaise` | Number |  |
| `method` | String | one of: upi, cash, razorpay; default "upi" |
| `razorpayOrderId` | String |  |
| `razorpayPaymentId` | String |  |
| `gatewayMethod` | String |  |
| `gatewayFeePaise` | Number |  |
| `failureReason` | String | max length 300 |
| `payoutStatus` | String | one of: not_applicable, pending, routed, paid_out; default "not_applicable" |
| `payoutReference` | String | max length 100 |
| `paidOutAt` | Date |  |
| `paidOutBy` | ObjectId → Admin |  |
| `note` | String | required; max length 200 |
| `utr` | String |  |
| `upiIdUsed` | String |  |
| `status` | String | one of: initiated, awaiting_confirmation, confirmed, disputed, resolved, cancelled, failed; default "initiated" |
| `disputeReason` | String | max length 300 |
| `initiatedAt` | Date |  |
| `submittedAt` | Date |  |
| `confirmedAt` | Date |  |
| `disputedAt` | Date |  |
| `resolvedAt` | Date |  |
| `history` | [undefined] |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"group":1,"status":1}`
- `{"from":1,"status":1}`
- `{"to":1,"status":1}`
- `{"razorpayOrderId":1}` unique (partial)
- `{"razorpayPaymentId":1}` unique (partial)
- `{"payoutStatus":1,"confirmedAt":-1}`
- `{"createdAt":-1}`
- `{"utr":1}` unique (partial)

### Reward  `rewards`

| Field | Type | Rules |
|---|---|---|
| `user` | ObjectId → User | required |
| `sourceType` | String | required; one of: expense, payment |
| `sourceId` | ObjectId | required |
| `group` | ObjectId → Group |  |
| `transactionAmountPaise` | Number | required |
| `coins` | Number | required; min 0 |
| `status` | String | one of: credited, reversed; default "credited" |
| `description` | String | max length 160 |
| `reversedAt` | Date |  |
| `reversalReason` | String | max length 160 |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"user":1,"sourceType":1,"sourceId":1}` unique
- `{"user":1,"createdAt":-1}`

### Settlement  `settlements`

| Field | Type | Rules |
|---|---|---|
| `group` | ObjectId → Group | required |
| `payment` | ObjectId → Payment | required; unique |
| `from` | ObjectId → User | required |
| `to` | ObjectId → User | required |
| `amountPaise` | Number | required; min 1 |
| `kind` | String | required; one of: confirmed, resolved |
| `note` | String |  |
| `outstandingBeforePaise` | Number |  |
| `outstandingAfterPaise` | Number |  |
| `settledAt` | Date |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"payment":1}` unique
- `{"group":1,"settledAt":-1}`
- `{"from":1}`
- `{"to":1}`

### User  `users`

| Field | Type | Rules |
|---|---|---|
| `userCode` | String |  |
| `name` | String | default ""; max length 60 |
| `phone` | String |  |
| `email` | String |  |
| `firebaseUid` | String |  |
| `googleId` | String |  |
| `appleId` | String |  |
| `upiId` | String | max length 320 |
| `avatarPath` | String |  |
| `status` | String | one of: invited, active, suspended, deleted; default "active" |
| `suspendedAt` | Date |  |
| `suspendedReason` | String | max length 300 |
| `suspendedBy` | ObjectId → Admin |  |
| `registration.method` | String | one of: firebase_phone, server_otp, google, apple, invite |
| `registration.platform` | String | one of: web, android, ios, unknown |
| `registration.ip` | String |  |
| `registration.userAgent` | String | max length 300 |
| `registration.at` | Date |  |
| `loginCount` | Number | default 0 |
| `lastLoginPlatform` | String |  |
| `razorpayAccountId` | String |  |
| `onboardingCompleted` | Boolean | default false |
| `tourCompleted` | Boolean | default false |
| `tokenVersion` | Number | default 0 |
| `lastLoginAt` | Date |  |
| `deletedAt` | Date |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"status":1}`
- `{"phone":1}` unique (partial)
- `{"email":1}` unique (partial)
- `{"userCode":1}` unique (partial)
- `{"firebaseUid":1}` unique (partial)
- `{"createdAt":-1}`
- `{"googleId":1}` unique (partial)
- `{"appleId":1}` unique (partial)

### UserPreference  `userpreferences`

| Field | Type | Rules |
|---|---|---|
| `user` | ObjectId → User | required; unique |
| `theme` | String | one of: light, dark; default "light" |
| `language` | String | one of: en, ta; default "en" |
| `pinnedGroups` | [ObjectId→Group] |  |
| `pinnedChats` | [ObjectId→Chat] |  |
| `notifications.expenseAdded` | Boolean | default true |
| `notifications.paymentUpdates` | Boolean | default true |
| `notifications.paymentReminders` | Boolean | default true |
| `notifications.chatMessages` | Boolean | default true |
| `reminders` | [undefined] |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

Indexes:
- `{"user":1}` unique
- `{"reminders.active":1,"reminders.nextRunAt":1}`

