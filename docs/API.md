# EVENLY REST API

Base URL: `/api`. All bodies are JSON unless marked *multipart*. All money is returned as integer **paise** (`amountPaise`). Inputs accept rupee strings such as `"1500.00"`.

Errors always look like `{ "error": { "message": "...", "code": "SOME_CODE", "details": ... } }`.

Auth: every route except `/health`, `/auth/*` (other than `/auth/me`), `/webhooks/*` and `/admin/auth/login` needs `Authorization: Bearer <jwt>`. Admin routes use a separate admin token (see *Admin API*).

Apps send `X-Client-Platform: web | android | ios`; it is recorded as the registration / last-login platform. A suspended user gets 403 `ACCOUNT_SUSPENDED` on every call.

## Auth
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/auth/providers` | – | `{ phoneAuth: 'firebase'\|'server', otp:{mode,length,resendSeconds}, razorpay:{keyId}\|null, google:{clientId}\|null, apple:{clientId}\|null }` |
| POST | `/auth/firebase` | `{ idToken }` | **PHONE_AUTH=firebase.** The app signs in with Firebase Phone Auth (Google sends the SMS), then sends the Firebase ID token. The server verifies it against Google's keys (issuer, audience = project, `phone_number` claim) → `{ token, user, preferences, isNewUser }`. Errors: 401 (invalid/expired token), 403 `ACCOUNT_SUSPENDED`, 501 `NOT_CONFIGURED` |
| POST | `/auth/otp/request` | `{ phone }` | **PHONE_AUTH=server only** (MSG91 / Twilio / dev). 429 `OTP_COOLDOWN` within 30 s. In dev mode the response includes `devOtp` |
| POST | `/auth/otp/verify` | `{ phone, otp }` | → `{ token, user, preferences, isNewUser }`. Errors: `OTP_INVALID`, `OTP_EXPIRED`, `OTP_LOCKED` |
| POST | `/auth/google` | `{ credential }` | Google Identity Services ID token |
| POST | `/auth/apple` | `{ idToken, name? }` | Sign in with Apple JS |
| GET | `/auth/me` | – | `{ user, preferences }` |

## Users & preferences
| Method | Path | Body | Notes |
|---|---|---|---|
| PATCH | `/users/me` | `{ name?, upiId? }` | `upiId: ""` clears it |
| POST | `/users/me/avatar` | *multipart* `avatar` (JPG/PNG ≤ 5 MB) | |
| PATCH | `/users/me/onboarding` | `{ completed: true }` | Welcome slides done |
| PATCH | `/users/me/tour` | `{ completed: true }` | Help tour finished or skipped |
| GET | `/users/me/dashboard` | – | `netPaise, owePaise, owedPaise, pendingCount, pendingAmountPaise, groups[], coins, unreadNotifications` |
| GET | `/users/me/export?format=csv\|json` | – | File download (only records you may see) |
| DELETE | `/users/me` | – | 409 `BALANCES_OUTSTANDING` / `PAYMENTS_IN_FLIGHT` |
| GET | `/users/contacts` | – | People who share a group with you |
| POST | `/users/lookup` | `{ phones: string[] }` (≤ 1000) | Contact discovery: which phone-book numbers are on EVENLY → `{ matches:[{ phone, user:{id,name,avatarUrl,userCode} }], checked }`. Numbers are normalised to +91 E.164. Rate limited to 30 calls/hour |
| GET / PATCH | `/preferences` | `{ theme?, language?, notifications?:{expenseAdded,paymentUpdates,paymentReminders,chatMessages} }` | |

## Groups
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/groups` | – | Cards with `myNetPaise`, `pinned` (pinned first) |
| POST | `/groups` | `{ name, type, members:[{name?,phone}], memberIds:[] }` | Creator becomes **host** |
| GET | `/groups/:id` | – | Members (with `hasUpi`), per-person balances, **visible** expenses, `hiddenPrivateCount`, invite link, `photoUrl`, `coverUrl`, `chatId` |
| GET | `/groups/:id/members/:userId` | – | Profile of a member of the same group: name, photo, `userCode`, **`upiId`**, role, `youOwePaise` / `owesYouPaise`. Never the phone number. 404 to outsiders |
| PUT / DELETE | `/groups/:id/photo` | multipart `image` (JPG/PNG ≤ 5 MB, magic bytes checked) | Host only. Group photo (DP) → `{ photoUrl, coverUrl }` |
| PUT / DELETE | `/groups/:id/cover` | multipart `image` | Host only. Cover banner, a separate image from the DP |
| PUT | `/groups/:id/cover-preset` | `{ preset: Trip\|Home\|Dining\|Office\|Other }` | Host only. Use a built-in illustrated cover (replaces an uploaded cover photo). Group cards on Home / Groups show `photoUrl`, `coverUrl`, `coverPreset` and `memberPreview` |
| POST | `/groups/:id/members/:userId/request-upi` | – | Ask a member with no UPI ID to add one (notification). Once per 6 h per person; 409 if they already have one |
| PUT | `/groups/:id/host` | `{ userId }` | Host only. Hands host rights to another active member |
| GET | `/groups/:id/auto-reminder` | – | My automatic-reminder rule for this group, message previews (friendly / firm) and everyone who owes me: days unpaid, reminders sent, next reminder |
| PUT | `/groups/:id/auto-reminder` | `{ enabled, afterDays 1–60, frequency: daily\|every_2_days\|weekly, tone: friendly\|firm\|escalate, escalateAfter, maxReminders 1–20 }` | Remind anyone who still owes me after `afterDays` days. The reminder job checks every 15 min, never 9 pm – 9 am IST, and skips debts with a payment awaiting confirmation |
| PATCH | `/groups/:id` | `{ name?, type? }` | Host only |
| POST | `/groups/:id/members` | `{ phone, name? }` or `{ userId }` | Any member |
| POST | `/groups/:id/members/bulk` | `{ members:[{ phone, name? }] }` (≤ 100) | Add from contacts. Unknown numbers become *invited* users who see the group when they sign in with that number → `{ added:[{…, invited}], already:[], inviteLink }` |
| DELETE | `/groups/:id/members/:userId` | – | Host only; member's balance must be 0 |
| PUT | `/groups/:id/pin` | `{ pinned }` | Per user |
| GET | `/groups/:id/tracker` | – | Pending Payment Tracker: members, edges with status, payment history |
| GET | `/groups/:id/settlement-summary` | – | Simplified plan, `naive/simplifiedTransactionCount`, settlement log |
| GET | `/groups/invite/:code` | – | Preview an invite |
| POST | `/groups/join/:code` | – | Join an invite |

## Expenses
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/expenses?groupId=` | – | Visible expenses only |
| POST | `/expenses` | JSON, or *multipart* `data` (JSON string) + `attachments[]` | See the body below |
| GET | `/expenses/:id` | – | 404 if you can't see it. Includes `canEdit` and `requiresCorrectionForFinancialEdits` |
| PUT | `/expenses/:id` | same as POST, plus `removeAttachmentIds[]` | **Host only.** 409 `REQUIRES_CORRECTION` if confirmed payments exist |
| POST | `/expenses/:id/correction` | same, plus `reason?` | **Host only.** Keeps the original as `corrected` |
| DELETE | `/expenses/:id` | `{ reason }` | **Host only.** Soft delete; reason required after settlements |
| GET | `/expenses/:id/audit` | – | Audit entries (actor, action, before → after) |
| GET | `/expenses/:id/attachments/:attId` | – | Streams the file only to authorised viewers |

Expense body:
```json
{
  "groupId": "…", "title": "Coastal Resort Dinner", "amount": "2400.00", "paidBy": "<userId>",
  "date": "2026-12-07", "category": "Food & Dining", "notes": "Dinner",
  "splitMode": "equal | exact | percent | shares",
  "participants": [{ "userId": "…", "value": "800.00 | 33.33 | 2" }],
  "isPrivate": false, "source": "manual | ocr"
}
```
`value` is ignored for `equal`. It is rupees for `exact`, a percentage for `percent` (must total 100) and a weight for `shares`. The server computes the exact paise split.

## Payments & balances
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/balances` | – | Your owe/owed, simplified edges (with `toHasUpi`), recent payments |
| POST | `/payments/razorpay/order` | `{ groupId, toUserId, amount, note }` | **Online payment.** Creates a Razorpay order and a `razorpay` payment (`initiated`) → `{ payment, checkout:{ key, orderId, amount, currency, name, description, prefill, notes } }` for Razorpay Checkout. 501 `RAZORPAY_NOT_CONFIGURED` |
| POST | `/payments/razorpay/verify` | `{ paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }` | Checks the HMAC signature, fetches the payment from Razorpay, captures it if only authorised, then confirms in one transaction (settlement, reward, notifications). Idempotent |
| POST | `/payments/razorpay/:id/failed` | `{ reason? }` | Payer reports a failed / closed checkout → `failed` |
| POST | `/payments/intent` | `{ groupId, toUserId, amount, note, payeeUpiId? }` | Status `initiated`. Returns `upiUrl` (`upi://pay?...`), which the app opens in Google Pay / PhonePe / Paytm. `payeeUpiId`: a UPI ID the payer enters when the receiver has none. 422 `RECIPIENT_NO_UPI` |
| POST | `/payments/:id/submit` | `{ utr? }` (12 digits, optional) | "I've paid" after returning from the UPI app → `awaiting_confirmation`; notifies the receiver, who confirms. A duplicate UTR returns 409 |
| POST | `/payments/cash` | `{ groupId, toUserId, amount, note }` | "Mark Paid" → `awaiting_confirmation` |
| POST | `/payments/:id/confirm` | – | **Receiver only** → `confirmed`. Settlement and reward are written in one transaction |
| POST | `/payments/:id/dispute` | `{ reason }` | Receiver only → `disputed` |
| POST | `/payments/:id/resolve` | `{ amount, note? }` | Receiver only → `resolved` (agreed amount counts) |
| POST | `/payments/:id/resubmit` | `{ note, amount?, utr? }` | Payer only, disputed → `awaiting_confirmation` |
| POST | `/payments/:id/cancel` | – | Payer only (`initiated` / `awaiting`) |
| GET | `/payments/:id` | – | |
| GET | `/settlements/:groupId` | – | Alias of the settlement summary |

## Webhooks
| Method | Path | Notes |
|---|---|---|
| POST | `/webhooks/razorpay` | Raw body, verified with `X-Razorpay-Signature` (HMAC-SHA256, `RAZORPAY_WEBHOOK_SECRET`). Handles `payment.captured`, `order.paid` (confirm, idempotent) and `payment.failed`. Covers users who close the app before `/verify` runs |

## Activity, rewards, notifications, reminders, chats, OCR
| Method | Path | Notes |
|---|---|---|
| GET | `/activity` | Expenses (privacy applied) and your payments, each with `bucket`: pending / awaiting / settled / disputed |
| GET | `/rewards` | `totalCoins`, `history[]`, `rules` |
| GET | `/notifications` | `{ unread, items[] }` |
| POST | `/notifications/:id/read`, `/notifications/read-all` | |
| GET | `/reminders` | `candidates` (who owes you, live), `schedules` |
| POST | `/reminders` | `{ debtorId, groupId, frequency: daily\|every_2_days\|weekly\|once, tone: friendly\|firm }` |
| POST | `/reminders/send` | Same body → in-app reminder plus `{ message, whatsappUrl }` |
| DELETE | `/reminders/:id` | |
| GET | `/chats` | Group and direct chats, pinned first |
| POST | `/chats/direct` | `{ userId }` (must share a group) |
| GET / POST | `/chats/:id/messages` | `?before=` for paging; POST `{ text }` |
| PUT | `/chats/:id/pin` | `{ pinned }` |
| GET | `/uploads/ocr/status` | `{ provider, available }` |
| POST | `/uploads/ocr/scan` | *multipart* `receipt` → `{ merchant, amount, date, confidence, rawText }` for review |

## Realtime (Socket.IO)
Connect with `io(API_ORIGIN, { auth: { token } })`.
Server → client events: `notification` (any new notification) and `chat:message`.
Client → server events: `chat:join <chatId>` (membership is checked) and `chat:leave <chatId>`.

## Admin API

Base `/api/admin`. Sign in with `POST /admin/auth/login { email, password }` → `{ token, admin, permissions }` and send `Authorization: Bearer <admin token>`. Admin tokens are signed with `ADMIN_JWT_SECRET` (audience `evenly-admin`), expire after `ADMIN_SESSION_HOURS`, and are useless on the user API (and vice versa). Five wrong passwords lock the account for 15 minutes; login is also rate limited per IP. Every admin action is written to the audit log.

Roles → permissions:

| Permission | support | admin | superadmin |
|---|:-:|:-:|:-:|
| `stats/users/groups/transactions/payouts/reports/audit :read` | ✓ | ✓ | ✓ |
| `users:edit`, `users:suspend`, `users:logout` | | ✓ | ✓ |
| `payouts:manage`, `transactions:export`, `reports:export` | | ✓ | ✓ |
| `users:delete`, `admins:manage` | | | ✓ |

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/admin/auth/login` | – | 401 wrong email/password or disabled admin; 423 `ACCOUNT_LOCKED` after too many failures |
| GET | `/admin/auth/me` | any | `{ admin, permissions }` |
| POST | `/admin/auth/logout` | any | Revokes all of this admin's tokens |
| POST | `/admin/auth/password` | any | `{ currentPassword, newPassword }` (≥ 12 chars, letters + digits) → new token |
| GET | `/admin/stats` | stats:read | User counts by status, new users 7/30 days, groups, expense & settlement totals, awaiting/disputed/failed payments, pending payouts, config flags |
| GET | `/admin/users` | users:read | `?q=` (name, phone, email, UPI, user ID) `&status&method&platform&from&to&sort=newest\|oldest\|name\|lastLogin&page&limit` |
| GET | `/admin/users/:id` | users:read | Profile, registration, balances, reward coins, groups, last 50 payments, last 30 expenses |
| PATCH | `/admin/users/:id` | users:edit | `{ name?, upiId?, razorpayAccountId? }` |
| PATCH | `/admin/users/:id/status` | users:suspend | `{ status: 'suspended'\|'active', reason }`; suspending signs the user out everywhere |
| POST | `/admin/users/:id/logout` | users:logout | Revoke all the user's sessions |
| DELETE | `/admin/users/:id` | users:delete | `{ reason }`; anonymises the account, keeps financial records |
| GET | `/admin/groups`, `/admin/groups/:id` | groups:read | List (`?q&page`) / detail with members' net balances, expenses, payments |
| GET | `/admin/transactions` | transactions:read | `?q` (UTR, Razorpay IDs, note, user) `&status&method&payout&from&to&min&max&page` → also `totalAmountPaise` |
| GET | `/admin/transactions/export` | transactions:export | Same filters → CSV (max 50 000 rows) |
| GET | `/admin/payouts` | payouts:read | `?status=pending\|paid_out\|routed` → online payments grouped by receiver |
| POST | `/admin/payouts/mark` | payouts:manage | `{ paymentIds[], reference }` → marks them `paid_out` |
| GET | `/admin/reports` | reports:read | `?from&to` (≤ 366 days, India time) → daily series, totals, by method, by status, top groups |
| GET | `/admin/reports/export` | reports:export | CSV of the daily series |
| GET / POST | `/admin/admins` | admins:manage | List / create `{ email, name, role, password }` |
| PATCH | `/admin/admins/:id` | admins:manage | `{ role?, status?, password? }`; you can't demote or disable yourself, and one active superadmin must remain |
| GET | `/admin/audit` | audit:read | `?action=<prefix>&page` |
