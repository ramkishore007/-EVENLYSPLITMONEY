# EVENLY – Bill Splits & UPI Settlements

A production money-splitting app for India: **sign in with your mobile number and an OTP**, build groups
**from your phone contacts** (like WhatsApp), split expenses exactly, and **collect money online through
Razorpay** or by any UPI app. Admins run it from a role-based **admin console**.

| Part | Stack |
|---|---|
| `app/` | **The app.** React 18 + TypeScript + Vite + Tailwind + React Router, packaged for **Web, Android and iOS** with Capacitor 8. Includes the admin console at `/admin`. See [`app/README.md`](app/README.md) |
| `backend/` | Node.js + Express REST API, Zod validation, JWT sessions, Socket.IO, Multer uploads |
| Database | **MongoDB Atlas** + Mongoose: 16 collections, indexes, multi-document transactions for money |
| Sign-in | **Firebase Phone Authentication** (`PHONE_AUTH=firebase`), or server-sent OTP via **MSG91** / Twilio (`PHONE_AUTH=server`). Google / Apple optional |
| Payments | **Razorpay** Checkout (UPI, cards, netbanking) with signature + webhook verification, or a direct UPI-app payment that the receiver confirms |
| `frontend/` | The earlier JavaScript web app, kept unchanged for reference |

**Documentation:** [Deployment, step by step](docs/DEPLOYMENT.md) · [API reference](docs/API.md) · [Database schemas](docs/DATABASE.md)

Every balance, total and count on screen is **computed from MongoDB records**. Nothing financial is
hard-coded, and demo data lives only in the app's separate demo mode, never in the real API.

### What a user can do

1. **Sign in** with their mobile number → a 6-digit OTP by SMS → in. New numbers get a unique user ID (`EVN-XXXXXXXX`) and set their name and UPI ID.
2. **Create a group** and tap *Add from contacts*: the phone book is checked against EVENLY, so people already on it are shown first, and everyone else is added as *invited* and can be sent the invite link on WhatsApp. When an invited person signs in with that number, the group is already there.
3. **Add expenses** (equal / exact / % / shares, receipts, private expenses, host-only edits).
4. **Pay what they owe**: *Pay online* opens Razorpay (UPI, card, netbanking) and confirms instantly once Razorpay verifies the payment; or *Pay with a UPI app* and the receiver confirms.

### What an admin can do (`/admin`)

Search and filter users (name, phone, user ID, status, sign-in method, platform, date), view a user's
registration details, groups, balances and payment history, suspend / reactivate / sign out / edit /
delete accounts, browse groups, monitor every transaction (filters + CSV), record payouts of money
collected online, view daily reports (CSV), manage admin accounts (support / admin / superadmin), and
read the audit log of every admin action.

---

## 1. Quick start (local)

**Requirements:** Node.js ≥ 18.17, and MongoDB 6+ running as a **replica set**. Financial writes use multi-document transactions, which need a replica set.

```bash
# A. MongoDB – pick one
#   • MongoDB Atlas (free tier is a replica set): copy its connection string, or
#   • local single-node replica set:
mongod --dbpath ./data --replSet rs0 --bind_ip 127.0.0.1
mongosh --eval 'rs.initiate()'        # once

# B. Backend
cd backend
cp .env.example .env                  # then set JWT_SECRET (see the comment in the file)
npm install
npm run seed                          # demo data from the prototype (drops the DB!)
npm run dev                           # http://localhost:5000

# C. Frontend (new terminal)
cd app
npm install
npm run dev                           # http://localhost:5174

# D. An admin account for http://localhost:5174/admin
cd backend && npm run create-admin -- --email admin@example.com --name Admin --role superadmin
```

Locally the backend uses `PHONE_AUTH=server` with `OTP_PROVIDER=dev`, so no SMS or Firebase account is needed. Open http://localhost:5174 and sign in with **93607 14820** (Ram Kishore). In development the OTP is shown on the sign-in screen and printed in the backend log.

| Demo user | Mobile | Notes |
|---|---|---|
| Ram Kishore | 93607 14820 | Host of *Coastal Trip* & *Friday Dinner Club*. Sees the onboarding tutorial on first login |
| Arjun M. | 98400 11111 | Host of *Flat 4B Roommates* (Ram **can't** edit expenses there) |
| Jayadhavi | 98401 22190 | Has a ₹850 payment awaiting Ram's confirmation |
| Tasha | 97890 44312 | Owes Ram ₹1,600; her ₹400 payment is disputed |
| Vikram R. | 98765 00003 | Shares a **private** expense with Arjun that Ram can't see |
| Kavya N. | 98765 00004 | No UPI ID, so payments to her use *Mark Paid* (cash) |

With the seed data, Ram's dashboard shows exactly the prototype numbers: **net +₹1,600 · you owe ₹850 · owed to you ₹2,450**. These are derived from the expenses and confirmed payments, not typed in.

> Only have a standalone `mongod` (no replica set)? For local experiments only, set `ALLOW_STANDALONE_DB=true` in `backend/.env`. Writes then run without transactions. Never use this in production.

### Production
Follow **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**: MongoDB Atlas → Firebase Phone Auth (or MSG91) → Razorpay → API hosting → web build → first admin → Android and iOS store builds. With `NODE_ENV=production` the API can also serve `app/dist` from the same origin.

---

## 2. Feature map

### Screens carried over from the prototype
| Prototype view | Route | What is real now |
|---|---|---|
| 13 Sign in | `/sign-in` | Phone → OTP (bcrypt-hashed, 5-min expiry, 5 attempts), 30 s resend countdown, wrong-OTP error, loading Verify, rate-limited. Apple/Google buttons appear only when configured |
| — profile creation | `/complete-profile` | Name + UPI ID on first login |
| 1 Home | `/` | Net balance, you owe / owed, pending chip, quick actions, Evenly Smart, groups (pinned first), rewards |
| 2 Groups | `/groups` | Real loading / empty / error states, pin / unpin, refresh |
| 3 Activity | `/activity` | Search, Pending / Awaiting / Settled / Disputed filters, grouped by date, live updates |
| 4 Balances | `/balances` | Pending → Awaiting confirmation → Confirmed / Disputed → Resolved, with real actions |
| 5 Profile | `/profile` | Name, photo upload, UPI ID, EN/தமிழ், dark mode, CSV/JSON export, logout, delete account |
| 6 Add Expense | `/expenses/new`, `/expenses/:id/edit` | Equal / Exact / Percent / Shares, exact reconciliation, Save disabled until valid, date / category / notes, receipt scan + review |
| 7 Create Group | `/groups/new` | Name validation, type, add by phone or from contacts, invite link + code, Copy, WhatsApp share |
| 8 Group page | `/groups/:id` | Everything for a group on one page: cover photo + separate group photo (DP), member pictures (tap → profile with UPI ID), and tabs for the **live group chat**, **expenses** (splits, receipts, notes, edit history), **balances** (member-wise, pending payment tracker, confirm/dispute, settlement history, pay by Google Pay / PhonePe / Paytm / any UPI app, friendly or harsh **auto-reminders**) and **members** (add from contacts, invite link, pin, host controls). `?tab=chat\|expenses\|balances\|members` |
| 9 Payment Gateway | `/settle` | Real scannable UPI QR, `upi://pay` intent, copy UPI ID, 12-digit UTR submission |
| 10 Reminders | `/reminders` | Recipients = people who actually owe you, frequency, Friendly/Firm tone, live preview, WhatsApp, scheduled in-app reminders |
| 11 Settlement Summary | `/settlement-summary` | Simplified who-pays-whom (`n → m txns`) and the settlement log |
| 12 Help | `/help` | FAQ and *Replay tutorial* |
| Delete-account modal | Profile | Blocked while balances are outstanding. Otherwise anonymises the account and hands host rights to another member |

Additional screens: Expense detail (`/expenses/:id`), Notifications (`/notifications`), Rewards (`/rewards`), Payment Tracker (`/tracker`), Chats (`/chats`, `/chats/:id`), Join via invite link (`/join/:code`).

### The 10 new features
| # | Feature | Where |
|---|---|---|
| 1 | Smart note suggestions (Food → Lunch, Dinner…) | `frontend/src/components/NotesInput.jsx`, `utils/constants.js` |
| 2 | Rewards: 2 coins for each transaction **> ₹1,000**, once per transaction | `backend/services/rewardService.js` (unique index + upsert), `/rewards`. Configure with `REWARD_THRESHOLD_RUPEES` and `REWARD_COINS` |
| 3 | Participant-only private expenses, enforced in queries | `backend/services/groupAccess.js → expenseVisibilityFilter`, used by every expense, activity and export query, and by attachment downloads |
| 4 | Host-only edit/delete, audit log, correction workflow | `expenseController.updateExpense / correctExpense / deleteExpense`, `ExpenseAuditLog` |
| 5 | Pending Payment Tracker (6 statuses, member-wise, refs, history) | `GET /api/groups/:id/tracker`, `/tracker` |
| 6 | Pin groups (per user, stored in MongoDB) | `UserPreference.pinnedGroups`, `PUT /api/groups/:id/pin` |
| 7 | Pin chats (group + direct chats, Socket.IO) | `UserPreference.pinnedChats`, `PUT /api/chats/:id/pin` |
| 8 | Mandatory notes for every payment, settlement and expense | Zod `note` validator and Mongoose `required`. UI shows suggestions and validation |
| 9 | Optional bill/photo upload (JPG/PNG/PDF, preview, remove, replace) | `AttachmentPicker.jsx`. Backend checks magic bytes and a 5 MB limit, stores files privately, and serves them only through `GET /api/expenses/:id/attachments/:attId` with the privacy check |
| 10 | Onboarding (6 steps, Next / Back / Skip / Get Started, progress) | `Onboarding.jsx`. Completion is saved on `User.onboardingCompleted`, and the tutorial can be replayed from Help |
| + | **Auto-reminders** ("not paid in N days"): each person sets, per group, after how many days anyone who owes them is reminded, how often, how many times, and the tone: Friendly, Harsh (firm, never rude) or Friendly → Harsh | `services/reminderPolicy.js` (pure rules, `tests/reminderPolicy.test.js`), `reminderService.runAutoReminders`, `ReminderState`, `GET/PUT /api/groups/:id/auto-reminder`, `components/group/AutoReminderSheet.tsx` |
| + | **Interactive help tour**: 14 coach-mark steps that spotlight the real Home controls, with Next / Back / **Skip on every step** (also Esc and the arrow keys) and a progress bar | `components/AppTour.jsx`. Starts after the welcome slides for new users. Completion or skip is saved on `User.tourCompleted` (`PATCH /api/users/me/tour`), and the tour can be taken again from Help → *Take the app tour* |

---

## 3. How the money logic works

* **Integer paise everywhere.** `"1,600.50"` is parsed to `160050`. Floats are never used for money.
* **Exact splits.** `backend/utils/splits.js` uses the largest-remainder method with BigInt, so ₹100 ÷ 3 = 33.34 + 33.33 + 33.33. Exact amounts must equal the total and percentages must equal 100.00%. The server recomputes every split; the client copy is only for the live preview.
* **Balances.** `utils/ledger.js` works out the net per member as *paid − owed + confirmed payments sent − confirmed payments received*. It then simplifies the debts into the fewest transfers it can (greedy matching). Only `confirmed` and `resolved` payments count.
* **UPI is never auto-confirmed.** *Pay via UPI* creates a payment marked `initiated` and opens a `upi://pay` intent or QR. Submitting the UTR moves it to `awaiting_confirmation`. **Only the receiver** can Confirm (it counts) or Dispute (it does not count). A dispute ends with Resolve (an agreed amount counts) or the payer re-submitting.
* **No double processing.** Status changes are atomic (`findOneAndUpdate` with the expected status). Each UTR is unique, each payment gets at most one `Settlement` (unique index), and each transaction gets at most one `Reward` (unique index). Confirmation runs in a MongoDB transaction.
* **Partial payments.** You can pay any amount up to what you currently owe, minus any payment of yours still awaiting confirmation.
* **Edits after settlement.** If a payment involving the expense's people was confirmed after the expense was added, money fields can't be edited in place. The host records a **correction** instead: the original is kept and marked `corrected`, the new linked expense is added, and both appear in the audit log.

---

## 4. External services (what needs credentials)

| Integration | Local default | Production |
|---|---|---|
| OTP sign-in | `PHONE_AUTH=server`, `OTP_PROVIDER=dev`: the code is logged and shown in the app | `PHONE_AUTH=firebase` + `FIREBASE_PROJECT_ID` (app: `VITE_FIREBASE_*`, `google-services.json`, `GoogleService-Info.plist`), **or** `PHONE_AUTH=server` + `OTP_PROVIDER=msg91` (DLT template). The API refuses to start in production with dev OTP |
| Online payments | Off; the app offers UPI-app payment with receiver confirmation | `RAZORPAY_KEY_ID / KEY_SECRET / WEBHOOK_SECRET`; optional `RAZORPAY_ROUTE_ENABLED` for automatic payouts to linked accounts |
| Contacts | Web: Contact Picker API where supported (Android Chrome), otherwise type numbers | Android/iOS: native contacts permission (`@capacitor-community/contacts`); numbers are matched by `POST /users/lookup` and not stored |
| Receipt OCR | `OCR_PROVIDER=tesseract` (local) | Same, or `google` with `GOOGLE_VISION_API_KEY` |
| Google / Apple sign-in | Hidden | `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID` |
| WhatsApp | `wa.me` share links | Same (no account needed) |

Step-by-step set-up for each is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## 5. Tests

```bash
cd backend && npm test                    # split engine, money, ledger, seed scenario, receipt parser,
                                          # Razorpay signatures, RBAC, user IDs, phone normalisation
cd backend && npm run test:integration    # full flows on an in-memory MongoDB replica set: Firebase sign-in,
                                          # contacts lookup, bulk add, Razorpay order → verify → webhook, admin
cd app && npm test && npx tsc --noEmit     # client logic + type check
```

**Manual end-to-end checklist** (after `npm run seed`; use two browsers, or a normal and a private window, to act as two users):

1. **Login.** Wrong OTP shows an error; Resend unlocks after 30 s. A new number goes to *Create your profile*, then the welcome slides, then the **help tour** on Home. Skip works on both, is saved, and doesn't come back after you log in again. Help → *Take the app tour* replays it.
2. **Group.** Create one, add a member by phone, copy the invite link and open it as another user (`/join/...`).
3. **Splits.** Add a ₹100 expense with Equal over 3 (33.34 / 33.33 / 33.33). Try Exact with a wrong total: Save stays disabled. Try Percent and Shares.
4. **Privacy.** Log in as Ram and open *Flat 4B*: the gym expense is hidden, but the totals include it. `GET /api/expenses/<its id>` as Ram returns 404.
5. **Host-only edits.** As Ram, Flat 4B expenses show no Edit button, and `PUT` returns 403. In *Coastal Trip* (Ram is host), editing an amount asks to *Record a correction* because settlements were confirmed. Check the edit history.
6. **Receipts.** Attach a JPG and a PDF, then remove and replace them. A renamed `.txt` file is rejected by the server.
7. **Notes.** Payment notes are mandatory: an empty note blocks Pay / Mark Paid.
8. **Payments.** As Ram (owes Arjun ₹850): Balances → Pay via UPI → enter a note → scan the QR or open your UPI app → enter a 12-digit UTR → *Awaiting confirmation*. As Arjun, tap Confirm Receipt in Balances: Ram's balance drops to ₹0 and Ram gets a notification. Re-using the same UTR fails, and so does confirming twice.
9. **Disputes.** As Ram, *Resolve & Re-confirm* Tasha's seeded ₹400 dispute with ₹300: ₹300 counts and ₹1,300 stays outstanding. Then dispute Jayadhavi's ₹850; as Jayadhavi, *Correct & Re-submit* it; as Ram, Confirm.
10. **Rewards.** Ram's Rewards screen shows 4 coins (two expenses over ₹1,000). Editing never adds coins; deleting an expense reverses them.
11. **Pinning.** Pin a group or chat, log out and back in: it is still pinned and still first.
12. **The rest.** Export CSV / JSON from Profile, toggle dark mode, switch to தமிழ், and check the Notifications bell dot.

---

## 6. Project structure

```
backend/
  config/        env.js (all settings), db.js
  models/        User, Group, GroupMember, Expense, ExpenseParticipant, Payment, Settlement,
                 Notification, Reward, Chat, Message, UserPreference, ExpenseAuditLog, OtpCode,
                 Admin, AdminAuditLog
  controllers/   auth (+ Firebase), user (+ contact lookup), group (+ bulk add), expense, payment,
                 razorpay (order / verify / webhook), admin, activity, reward, notification, chat, reminder, ocr
  routes/        one router per resource (see docs/API.md)
  middleware/    auth (JWT), security (rate limits, NoSQL-injection sanitising), upload (Multer), error
  services/      balance, reward, notification, socket, transaction, fileStorage, ocr, sms, reminder, groupAccess
  utils/         money, splits, ledger, validators, http
  scripts/       seed.js (local demo data), createAdmin.js, schemaDoc.js
  tests/ · uploads/ (avatars public, receipts private)
app/src/         TypeScript app – see app/README.md; admin console in app/src/admin/
frontend/src/
  components/    Header, BottomNav, GroupCard, ExpenseCard, BalanceCard, StatusBadge, Modal, Form,
                 NotesInput, AttachmentPicker, Onboarding, RewardDisplay, UpiQr, InviteCard, …
  pages/         one file per screen (see the table above)
  layouts/       MainLayout (tabs), TaskLayout (back header), RequireAuth (protected routes)
  context/       Auth, Settings (theme + language), Toast, Realtime (Socket.IO + unread), Page
  hooks/ services/api.js utils/
docs/            API.md · DATABASE.md · DEPLOYMENT.md
```

## 7. Security notes
* JWT (`Authorization: Bearer`), with token versioning so deleting or suspending an account revokes its sessions
* Firebase ID tokens verified against Google's signing keys (issuer, audience, expiry, phone claim)
* Razorpay: checkout signature and webhook HMAC verified with constant-time comparison; the amount and order are re-checked against Razorpay's API before anything is confirmed; confirmation is idempotent
* Admin console: separate admin accounts with bcrypt (cost 12) passwords, separate signing secret, role-based permissions checked on every route, lockout after 5 failures, full audit log
* Rate limits: OTP request 5 per 10 min, verify 20 per 10 min, API 600 per 15 min
* Zod validation on every input; `$`/`.` keys stripped (NoSQL injection); `<>` stripped from free text
* Helmet headers, an explicit CORS allow-list, Express errors return no stack traces in production
* Uploads: type checked by magic bytes (not the extension), 5 MB limit, random file names, receipts never public
* Group, expense, payment and chat lookups return **404** to outsiders, so private records aren't even revealed to exist
* CSV export neutralises spreadsheet formulas
