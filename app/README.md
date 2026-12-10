# EVENLY app – one React + TypeScript codebase for Web, Android and iOS

`app/` is the cross-platform frontend: **React 18 + TypeScript (strict) + Vite + Tailwind CSS + React Router + Capacitor 8**.
The same build runs in a browser and inside native Android and iOS shells. It talks to the existing Express + MongoDB API in `../backend`, or to a built-in **demo** data source that needs no server.

> `../frontend/` (the earlier JavaScript web app) is left untouched. Retire it once you've switched to `app/`.

---

## 1. Commands

```bash
cd app
npm install

# Web
npm run dev            # http://localhost:5174 – real API (start ../backend first; Vite proxies /api)
npm run dev:demo       # http://localhost:5174 – demo data, no backend needed
npm run build          # type-check + production build → dist/
npm run build:demo     # same, with demo data
npm run preview        # serve dist/
npm run typecheck      # tsc --noEmit (strict)
npm test               # split / ledger / money unit tests (Node ≥ 22)

# Android  (needs Android Studio + SDK 35+, JDK 21)
npm run cap:android    # build → sync → open in Android Studio, then press Run
npm run cap:run:android   # build → sync → run on a connected device / emulator

# iOS      (needs macOS, Xcode 16+; CocoaPods or Swift Package Manager)
npm run cap:ios        # build → sync → open in Xcode, then press Run
npm run cap:run:ios
```

After changing web code, run `npm run cap:sync` (it builds, then copies `dist/` into both native projects).

**Live reload on a device:** run `npm run dev`, then
`CAP_SERVER_URL=http://<your-LAN-IP>:5174 npx cap run android` (or `ios`).

### Talking to the API from a phone
The native app is served from the device itself, so `/api` can't be proxied. Create `app/.env.local` with the API address, then rebuild:

| Target | `VITE_API_URL` |
|---|---|
| Android emulator | `http://10.0.2.2:5000` (also sync with `CAP_ALLOW_HTTP_API=true npx cap sync android` to allow http in dev) |
| iOS simulator | `http://localhost:5000` |
| Physical device | `http://<your-computer-LAN-IP>:5000` |
| Production | `https://api.your-domain` (HTTPS) |

The backend must allow these origins. `../backend/.env.example` already lists them in `CORS_ORIGIN`: `http://localhost:5174, https://localhost` (Android) and `capacitor://localhost` (iOS).

---

## 2. Architecture

```
src/
  main.tsx, App.tsx        entry + providers (Settings → Toast → Auth → Realtime)
  navigation/              AppRoutes (route map), navItems (one nav config), BottomNav (phone),
                           SideNav (tablet rail / desktop sidebar), Headers, useNativeNavigation
  layouts/                 AppShell (responsive frame), MainLayout (tabs), TaskLayout (back header), RequireAuth
  pages/                   one file per screen (table below)
  components/              reusable UI: Avatar, GroupCard, ExpenseCard, BalanceCard, StatusBadge, Modal/ConfirmDialog,
                           Form (Field/Input/Select), NotesInput, AttachmentPicker, InviteCard, UpiQr, Onboarding,
                           AppTour, RewardDisplay, GroupPicker, StateViews (Skeleton/Error/Empty)
  context/                 Auth, Settings (theme + language), Toast, Realtime (Socket.IO + unread), Page (task header)
  hooks/                   useAsync (loading/error + live refresh), useCountdown, useMediaQuery
  services/
    api.ts                 typed API functions – the only thing screens call
    http.ts                axios instance, session token, error helpers
    config.ts              data-mode switch (api | demo)
    platform.ts            the only file that touches Capacitor plugins
    demo/                  DEMO ONLY: sample data + an in-memory server for the same REST routes
  styles/                  tokens.ts (design tokens), ui.ts (component class recipes), index.css
  types/api.ts             response types shared by api + demo
  utils/                   money (integer paise), splits, ledger, date, constants, i18n (EN / தமிழ்)
  assets/                  EVENLY logo
android/  ios/             generated Capacitor native projects (permissions already configured)
```

**Design system.** `src/styles/tokens.ts` is the prototype's Tailwind config copied verbatim: warm cream and deep navy palette, Playfair Display / Instrument Sans / Spline Sans Mono, type scale, radii, spacing and motion. `tailwind.config.ts` imports it, and so does TypeScript (e.g. the QR code colour and native status bar). `styles/ui.ts` holds the prototype's button, card, chip and input class recipes, so every screen shares one look.

**Data separation.** Screens call `services/api.ts`. In `http.ts`, a single interceptor chooses the transport:
* **api mode** (default): real HTTP to the backend.
* **demo mode**: an axios adapter answers from `services/demo/` (same routes, same rules: exact splits, private expenses, host-only edits, receiver confirmation, one-time rewards).

You get demo mode by building with `--mode demo` (`.env.demo`), or by tapping **Try the demo** on the sign-in screen (switch it off with `VITE_ALLOW_DEMO=false`). Demo data is clearly marked with a **DEMO** badge in the header. It lives only in that browser tab (`sessionStorage`) and disappears when the tab closes. Real financial data is never stored on the device. `localStorage` / Capacitor Preferences hold only the session token and the theme/language choice.

**Responsive navigation** (one config in `navigation/navItems.ts`):
| Width | Navigation | Content |
|---|---|---|
| < 768 px (phones) | Prototype bottom tab bar, safe-area aware; dialogs open as bottom sheets | Single column, as designed |
| 768–1023 px (tablets) | Icon rail on the left | Centred column, 2-column grids |
| ≥ 1024 px (desktop) | Labelled sidebar with logo, *Add Expense*, Notifications, Chats | Two-column dashboard, 3-column group grid, forms at a comfortable reading width |

**Native features** (`services/platform.ts`, all with web fallbacks):
| Feature | Plugin | Used for |
|---|---|---|
| Camera / photo library | `@capacitor/camera` | Scan Bill, profile photo |
| Share sheet | `@capacitor/share` | Invite links, CSV/JSON export |
| Clipboard | `@capacitor/clipboard` | Copy invite link / UPI ID |
| Open external apps | `@capacitor/browser` + OS deep links | `upi://pay` to GPay/PhonePe/Paytm, WhatsApp reminders |
| Secure-ish storage | `@capacitor/preferences` | Session token |
| Status bar / splash | `@capacitor/status-bar`, `@capacitor/splash-screen` | Follows light/dark theme |
| Back button & deep links | `@capacitor/app` | Android back = router back (exits from root tabs); `https://evenly.in/join/<code>` opens the app |
| Haptics | `@capacitor/haptics` | Tab taps |
| Keyboard | `@capacitor/keyboard` | Body resize when typing |

Already configured in the native projects:
* **iOS `Info.plist`:** camera and photo-library usage text, plus `LSApplicationQueriesSchemes` for UPI apps and WhatsApp.
* **Android `AndroidManifest.xml`:** CAMERA and READ_MEDIA_IMAGES permissions, a `<queries>` entry so `upi://` intents reach UPI apps on Android 11+, and an invite deep-link intent filter.

For verified App Links / Universal Links, host `/.well-known/assetlinks.json` and `apple-app-site-association` on your domain, and add the *Associated Domains* capability in Xcode.

---

## 3. Screens

| Prototype view | Route | File |
|---|---|---|
| 13 Sign in (+ demo entry, OTP timer, wrong-OTP error) | `/sign-in` | `pages/SignIn.tsx` |
| 1 Home dashboard | `/` | `pages/Home.tsx` |
| 2 Groups management | `/groups` | `pages/Groups.tsx` |
| 7 Create group | `/groups/new` | `pages/CreateGroup.tsx` |
| 8 Group details | `/groups/:id` | `pages/GroupDetail.tsx` |
| 6 Add expense (Equal / Exact / Percent / Shares, scan, notes, privacy, attachments) | `/expenses/new`, `/expenses/:id/edit` | `pages/AddExpense.tsx` |
| 3 Activity (search, filter chips, by date) | `/activity` | `pages/Activity.tsx` |
| 4 Balances (Pending → Awaiting → Confirmed / Disputed → Resolved) | `/balances` | `pages/Balances.tsx` |
| 9 Payment gateway (UPI QR, intent, UTR) | `/settle` | `pages/Settle.tsx` |
| 10 Smart reminders | `/reminders` | `pages/Reminders.tsx` |
| 11 Settlement summary | `/settlement-summary` | `pages/SettlementSummary.tsx` |
| 5 Profile | `/profile` | `pages/Profile.tsx` |
| 12 Help & support | `/help` | `pages/Help.tsx` |
| Connected prototype behaviour: delete-account modal, toasts, dark mode, onboarding, help tour | (global) | `components/*`, `context/*` |
| Extras built on the backend | Expense detail and audit, Payment tracker, Rewards, Notifications, Chats, Join link | `pages/*` |
| Add from contacts (WhatsApp-style: *On EVENLY* / *Invite to EVENLY*, search, multi-select, manual entry) | Create group, Group detail | `components/ContactPicker.tsx`, `services/contacts.ts` |
| Admin console (overview, users, user detail, groups, transactions, payouts, reports, admins, audit log, account) | `/admin`, `/admin/login` | `admin/*` (separate code-split bundle) |

### Production integrations in the app
* **Phone OTP:** when the API reports `phoneAuth: 'firebase'`, `pages/SignIn.tsx` uses `services/firebaseAuth.ts`: the Firebase JS SDK with invisible reCAPTCHA on the web, and `@capacitor-firebase/authentication` (native SMS, auto-retrieval on Android) in the apps. The Firebase ID token is exchanged at `POST /auth/firebase` for an EVENLY session. Otherwise the server OTP flow is used.
* **Contacts:** `services/contacts.ts` reads the phone book on Android/iOS (permission asked only when the user taps *Add from contacts*) or uses the Contact Picker API on supporting browsers. Numbers are normalised to +91 and checked in batches of 1,000 with `POST /users/lookup`.
* **Payments:** when the API returns a Razorpay key, `pages/Settle.tsx` shows **Pay online**: order → Razorpay Checkout (`services/razorpay.ts`) → `POST /payments/razorpay/verify`. The UPI-app + receiver-confirm path stays as the alternative.
* Configuration: `VITE_API_URL` and `VITE_FIREBASE_*` in `.env.production`; see [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).

---

## 4. Verified in this build
* `npm run typecheck`: 0 errors (`strict`, `noUnusedLocals`)
* `npm test`: 5 / 5 passing
* `npm run build` and `npm run build:demo`: succeed
* `npx cap add android`, `npx cap add ios`, `npx cap sync`: succeed. Native compilation was **not** run here (no Android SDK or Xcode in this environment). Build on your machine with the commands above.
* Admin console checked in a browser at 1280 px and 390 px against a mocked API (overview, users, payouts, reports): renders with no console errors. It needs the real backend; in demo mode the login page says so.
* Firebase Phone Auth, Razorpay Checkout and the native contacts permission need your own keys and a device, so they were **not** exercised end to end here.
* Browser end-to-end run in demo mode (390 px phone): **15 / 15 checks passed** with no console errors. Covered: sign-in redirect, OTP timer, wrong-OTP error, onboarding, help tour, computed balances, Save blocked by an unbalanced split, note suggestions, saving an expense, activity filter, receiver confirmation, private-expense hiding, and dark mode. Screens were also checked at 820 px (tablet rail) and 1366 px (desktop sidebar).

## 5. Versions & notes
* **Capacitor 8** is used because Capacitor 9 requires Node 24. On Node 24+ you can upgrade with `npm i @capacitor/{core,cli,android,ios}@9` plus the plugins, then `npx cap sync`.
* Google and Apple sign-in buttons appear on the **web** when the backend has `GOOGLE_CLIENT_ID` / `APPLE_CLIENT_ID` set. In the native apps they are hidden, because the web SDKs don't work inside a WebView; add a native sign-in plugin if you need them there. Phone + OTP works on all three platforms.
* Material Symbols icons from the prototype are replaced by equivalent **Lucide** icons, as requested.
