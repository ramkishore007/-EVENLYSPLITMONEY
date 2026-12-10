# Deploying EVENLY to production

This guide takes you from zero accounts to a live web app, Android app and iOS app with
real OTP sign-in, real online payments and the admin console. Follow the steps in order;
each one ends with a check so you know it worked.

```
 Android / iOS app (Capacitor)  ─┐
 Web app (app/dist)             ─┼──►  EVENLY API (Node.js, backend/)  ──►  MongoDB Atlas
 Admin console (/admin)         ─┘          │            │
                                            │            └──►  Razorpay (orders, webhooks)
                                            └──►  Firebase (verifies phone-login tokens)
```

| You need | Cost to start | Used for |
|---|---|---|
| MongoDB Atlas | Free M0 cluster (upgrade to M10+ for real traffic and backups) | All data |
| Firebase project | Phone Auth needs the **Blaze** (pay-as-you-go) plan; each SMS is billed | OTP sign-in |
| Razorpay account | No fee to sign up; a % fee per payment. Live mode needs KYC | Online payments |
| A server for the API | Render / Railway / any Linux VM (₹500–1,500 a month to start) | backend/ |
| A domain with HTTPS | ~₹1,000 a year | `app.yourdomain.com`, `api.yourdomain.com` |
| Google Play developer account | US$25 once | Android release |
| Apple Developer Program | US$99 a year, plus a Mac with Xcode | iOS release |

> Prices and dashboard menu names change. Where this guide names a menu, look for the closest match.

---

## Step 1 — MongoDB Atlas

1. Sign up at <https://www.mongodb.com/cloud/atlas> → **Create** a cluster. Choose the **Mumbai (ap-south-1)** region to keep latency low for Indian users.
2. **Database Access** → *Add new database user* → username `evenly`, a long generated password, role *Read and write to any database*.
3. **Network Access** → add your API server's outbound IP. (While testing you may add `0.0.0.0/0`; remove it before launch.)
4. **Connect → Drivers** → copy the connection string and add the database name `evenly`:
   ```
   mongodb+srv://evenly:<password>@cluster0.xxxxx.mongodb.net/evenly?retryWrites=true&w=majority
   ```
   Atlas clusters are replica sets, so the transactions EVENLY uses for money work out of the box.
5. For production, use M10 or above and turn on **Backup** (continuous cloud backup).

✅ Check: `MONGODB_URI=<string> node -e "require('mongoose').connect(process.env.MONGODB_URI).then(()=>{console.log('ok');process.exit()})"` prints `ok` (run from `backend/`).

Indexes are created automatically when the API starts. See `docs/DATABASE.md` for every collection.

---

## Step 2 — Firebase Phone Authentication (OTP sign-in)

With `PHONE_AUTH=firebase`, Google sends the SMS and checks the code. The app then sends EVENLY a
Firebase ID token, and the API verifies it against Google's public keys before signing the user in.

1. <https://console.firebase.google.com> → **Add project** (e.g. `evenly-prod`). Google Analytics is optional.
2. **Upgrade to Blaze** (bottom-left → *Upgrade*). Phone Auth SMS does not work on the free plan. Set a budget alert under Google Cloud Billing.
3. **Build → Authentication → Get started → Sign-in method → Phone → Enable.**
   - Add a few **test phone numbers** with fixed codes (e.g. `+91 99999 00001` → `123456`) for testing and for the App Store / Play reviewers. They never send an SMS.
4. **Authentication → Settings → Authorized domains:** add your web domain (`app.yourdomain.com`). `localhost` is there already.
5. **Authentication → Settings → SMS region policy:** allow only **India** (plus any countries you serve). This blocks SMS-pumping fraud.
6. **Project settings → General → Your apps:**
   - **Web app** (`</>`): register it and copy `apiKey`, `authDomain`, `projectId`, `appId` into `app/.env.production` (`VITE_FIREBASE_*`).
   - **Android app**: package name `in.evenly.app`. Add the **SHA-1 and SHA-256** fingerprints of *both* your debug keystore and your release/upload key (Step 8), plus the **Play App Signing** key from Play Console → *App integrity*. Download `google-services.json` → put it in `app/android/app/`.
   - **iOS app**: bundle ID `in.evenly.app`. Download `GoogleService-Info.plist` → open `app/ios/App/App.xcodeproj` (or the workspace) in Xcode and drag the file into the **App** target.
7. **iOS only — silent push for phone verification:** Apple Developer → *Keys* → create an **APNs key** → upload it in Firebase → *Project settings → Cloud Messaging → Apple app configuration*. In Xcode → *Signing & Capabilities* add **Push Notifications** and **Background Modes → Remote notifications**. Also add the `REVERSED_CLIENT_ID` from `GoogleService-Info.plist` as a URL scheme (*Info → URL Types*); Firebase uses it for the reCAPTCHA fallback.
8. **Android only:** in Google Cloud Console for the same project, make sure the **Play Integrity API** is enabled. Firebase uses it to check that the request comes from your real app.
9. Backend: `PHONE_AUTH=firebase`, `FIREBASE_PROJECT_ID=evenly-prod`. No service-account key is needed; the API only verifies tokens.

✅ Check: sign in on the web build with a test number and its fixed code. In the admin console (Step 6), the user shows **Registered via firebase phone**.

### Alternative: MSG91 sends the OTP (no Firebase)

Use this if you'd rather pay MSG91 directly (often cheaper per SMS in India). The API makes the code,
stores only a bcrypt hash, and checks it.

1. Register on a **DLT portal** (Jio TrueConnect, Vodafone Idea Vilpower, Airtel, …). This is a TRAI requirement for any business SMS in India. Register your **entity** (company or proprietorship), a **sender ID / header** (e.g. `EVNLYI`) and a **content template**, for example:
   `{#var#} is your EVENLY verification code. It expires in 5 minutes. Do not share it.`
   Approval takes from a few hours to a few days.
2. At <https://msg91.com>: **OTP → Create template** → paste the same text with `##OTP##` where the code goes. Add the **DLT template ID** and sender ID, then copy MSG91's **template_id**.
3. **API → Auth key** → copy it.
4. Backend: `PHONE_AUTH=server`, `OTP_PROVIDER=msg91`, `MSG91_AUTH_KEY=…`, `MSG91_TEMPLATE_ID=…`, `OTP_LENGTH=6`, `OTP_DEV_ECHO=false`.

(Twilio works the same way with `OTP_PROVIDER=twilio` and the `TWILIO_*` variables, but SMS to India still needs DLT registration.)

The API refuses to start in production with `OTP_PROVIDER=dev` or `OTP_DEV_ECHO=true`.

---

## Step 3 — Razorpay (collecting money from users)

How the money moves: when A pays B ₹500 online, Razorpay collects it into **your** Razorpay
merchant account. It must then reach B in one of two ways:

- **Manual payouts** (the default): the payment appears in **Admin → Payouts** as "due to B". You transfer it to B's UPI ID or bank account and record the UTR there. Simple, but you hold other people's money for a short time. Speak to your CA / lawyer about whether that needs a payment-aggregator licence or escrow arrangement for your volume.
- **Razorpay Route** (automatic, recommended at scale): each receiver is onboarded as a Razorpay **linked account** (`acc_…`, KYC done by Razorpay), and every payment is split straight to them. Set `RAZORPAY_ROUTE_ENABLED=true` and save each receiver's `acc_…` ID on their profile (Admin → user → *Edit profile*). Route must be activated on your account by Razorpay.

Receivers can still be paid directly with **any UPI app** (the receiver then confirms). That path never touches your account and has no gateway fee.

1. Sign up at <https://dashboard.razorpay.com>. You start in **Test mode**.
2. **Account & Settings → API Keys → Generate key.** Copy the Key ID (`rzp_test_…`) and the Key Secret (shown once).
3. **Account & Settings → Payment capture:** turn on **automatic capture**. (EVENLY also captures authorised payments itself, so either setting works.)
4. **Account & Settings → Webhooks → Add new webhook:**
   - URL: `https://api.yourdomain.com/api/webhooks/razorpay`
   - Secret: a long random string → the same value in `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `order.paid`
5. Backend: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. The app gets the public Key ID from the API; nothing goes in the frontend `.env`.
6. Test with Razorpay's test UPI ID `success@razorpay` (or `failure@razorpay`) and its test cards.
7. **Going live:** complete KYC (**Activate account**). Add your website URL, and make sure it shows terms, a privacy policy, a refund policy and contact details; Razorpay checks these. Then generate **Live** keys and a **separate live webhook**, and swap all three values.

✅ Check: in the app go to Balances → Pay → *Pay online* with `success@razorpay`. The payment becomes **Confirmed** at once, the receiver is notified, and it appears in Admin → Transactions (and in Admin → Payouts if Route is off).

---

## Step 4 — Configure and run the API

All settings are in `backend/.env.example`. The production values that matter:

```env
NODE_ENV=production
PORT=5000
MONGODB_URI=mongodb+srv://…/evenly?retryWrites=true&w=majority
ALLOW_STANDALONE_DB=false

JWT_SECRET=<48+ random bytes>        # node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
ADMIN_JWT_SECRET=<a DIFFERENT 48+ random bytes>
JWT_EXPIRES_IN=30d

CORS_ORIGIN=https://app.yourdomain.com,https://localhost,capacitor://localhost
APP_URL=https://app.yourdomain.com     # invite links point here

PHONE_AUTH=firebase
FIREBASE_PROJECT_ID=evenly-prod
OTP_PROVIDER=msg91                     # only used if PHONE_AUTH=server
OTP_DEV_ECHO=false

RAZORPAY_KEY_ID=rzp_live_…
RAZORPAY_KEY_SECRET=…
RAZORPAY_WEBHOOK_SECRET=…
RAZORPAY_ROUTE_ENABLED=false

UPLOAD_DIR=/var/lib/evenly/uploads     # must be persistent storage
OCR_PROVIDER=tesseract
```

`https://localhost` (Android) and `capacitor://localhost` (iOS) must stay in `CORS_ORIGIN`; they are the mobile apps' origins.

The API refuses to start in production if `JWT_SECRET` or `ADMIN_JWT_SECRET` is missing or weak, if the two are equal, or if dev OTP is on.

### Option A — Render / Railway (managed, easiest)

1. Push the project to a private GitHub repository.
2. Create a **Web Service** → root directory `backend` → build `npm ci --omit=dev` → start `npm start` → Node 20 or 22.
3. Add every variable above under *Environment*.
4. Add a **persistent disk** mounted at `/var/lib/evenly` and set `UPLOAD_DIR=/var/lib/evenly/uploads`. Without one, receipts and photos vanish on every deploy.
5. Add the custom domain `api.yourdomain.com`; HTTPS is issued automatically.
6. Atlas → Network Access: allow the service's outbound IPs (listed in its settings).

### Option B — your own Linux VM (Ubuntu 22.04/24.04)

```bash
# Node 22 + PM2 + Nginx + Certbot
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx
sudo npm i -g pm2
sudo snap install --classic certbot

# Code
sudo mkdir -p /opt/evenly /var/lib/evenly/uploads && sudo chown -R $USER /opt/evenly /var/lib/evenly
git clone <your repo> /opt/evenly && cd /opt/evenly/backend
npm ci --omit=dev
cp .env.example .env && nano .env              # production values
pm2 start server.js --name evenly-api && pm2 save && pm2 startup
```

`/etc/nginx/sites-available/evenly-api`:
```nginx
server {
  server_name api.yourdomain.com;
  client_max_body_size 12m;                      # receipts are ≤ 5 MB each
  location / {
    proxy_pass http://127.0.0.1:5000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;      # Socket.IO
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/evenly-api /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.yourdomain.com
```

The app trusts one proxy hop, so rate limits and audit logs see the real client IP behind Nginx or Render.

✅ Check: `curl https://api.yourdomain.com/api/health` → `{"ok":true,…}` and `curl https://api.yourdomain.com/api/auth/providers` shows `"phoneAuth":"firebase"` and your `rzp_` key ID.

---

## Step 5 — Web app

```bash
cd app
cp .env.production .env.production.local     # optional; or edit .env.production directly
# set VITE_API_URL=https://api.yourdomain.com and the VITE_FIREBASE_* values
npm ci
npm run build                                # → app/dist
```

Host `app/dist` on any static host (Netlify, Vercel, Cloudflare Pages, S3 + CloudFront, or Nginx) at
`app.yourdomain.com`, with **all paths rewritten to `/index.html`** (it is a single-page app; `/admin`,
`/join/ABC123` and the rest are client routes).

Or skip separate hosting: build with `VITE_API_URL=` (empty), copy the project including `app/dist` to the
server, and the API serves the web app from the same origin. Then a single domain is enough.

`VITE_ALLOW_DEMO=false` in `.env.production` hides the "Try the demo" button. Demo data never touches the real API.

✅ Check: open `https://app.yourdomain.com`, sign in, create a group and add someone from contacts (on desktop Chrome/Edge you'll get the manual-entry form; on Android Chrome you get the system contact picker).

---

## Step 6 — First admin account and the admin console

On the API server:

```bash
cd backend
npm run create-admin -- --email you@yourdomain.com --name "Your Name" --role superadmin
# prompts for a password (min 12 characters, letters + numbers)
```

Open `https://app.yourdomain.com/admin` and sign in. From **Admins** you can add colleagues:

| Role | Can |
|---|---|
| support | View users, groups, transactions, payouts, reports and the audit log |
| admin | Support + suspend/reactivate users, sign them out, edit profiles, record payouts, export CSV |
| superadmin | Admin + delete (anonymise) accounts and manage admin accounts |

Admin passwords are bcrypt-hashed (cost 12). Five wrong attempts lock the account for 15 minutes,
sessions expire after `ADMIN_SESSION_HOURS`, and every action is in **Audit log**.

Daily routine: **Overview** for anything unusual (disputes, failed payments) → **Payouts** to pay
receivers (if not using Route) → **Transactions** for support questions (search by UTR, Razorpay
payment ID, phone number or user ID).

---

## Step 7 — Android app

Requirements: Android Studio (latest), JDK 21.

```bash
cd app
npm run build              # with production .env values
npx cap sync android       # copies dist + plugins into android/
npx cap open android
```

1. Make sure `app/android/app/google-services.json` exists (Step 2.6). Without it, the Gradle log says *google-services plugin not applied* and phone sign-in fails.
2. **App icon / splash:** replace the images in `android/app/src/main/res/` (or use `@capacitor/assets`).
3. **Version:** in `android/app/build.gradle` raise `versionCode` (integer, +1 on every upload) and set `versionName` (e.g. `1.0.0`).
4. **Upload key:** *Build → Generate Signed Bundle → Android App Bundle → Create new keystore*. Keep the `.jks` and its passwords safe and backed up. Add this key's SHA-1/SHA-256 to Firebase (`keytool -list -v -keystore upload.jks`).
5. Build the **.aab** (release).
6. Google Play Console → *Create app* → fill in **Data safety**. EVENLY collects phone number, name, contacts (used to find friends and not stored unless the user adds them to a group), financial info (payment history), photos (receipts). Add the content rating, privacy policy URL, and a **test login** for reviewers (a Firebase test number + code).
7. Upload to **Internal testing** first, then Production. Once Play App Signing is on, copy the **App signing key** SHA-1/SHA-256 into Firebase too.

The app asks for the **Contacts** permission only when the user taps *Add from contacts*; if they refuse, they can still type numbers.

---

## Step 8 — iOS app

Requirements: a Mac with Xcode 16+, an Apple Developer Program membership.

```bash
cd app
npm run build
npx cap sync ios
npx cap open ios
```

1. Add `GoogleService-Info.plist` to the App target, and set up APNs, Push Notifications, Background Modes and the URL scheme (Step 2.7).
2. *Signing & Capabilities*: choose your Team. The bundle identifier is `in.evenly.app` (change it in `capacitor.config.ts` and Firebase together if you need another).
3. `Info.plist` already contains `NSContactsUsageDescription` and the camera/photo descriptions. Edit the wording if you like; Apple rejects vague text.
4. Set **Version** and **Build** in the target's *General* tab. Choose *Any iOS Device* → **Product → Archive** → *Distribute App → App Store Connect*.
5. App Store Connect → create the app → fill in **App Privacy** (same data as Play's Data safety). Add a **demo account** for review (Firebase test number + code) and a note explaining that payments go through Razorpay.
6. Test with **TestFlight**, then *Submit for Review*.

Apple guideline note: payments between people for real-world expenses (splitting bills) are allowed outside in-app purchase. Say so in the review notes.

---

## Step 9 — Go-live checklist

- [ ] Atlas: production tier, backups on, network access limited to the API's IPs
- [ ] `NODE_ENV=production`, strong and different `JWT_SECRET` / `ADMIN_JWT_SECRET`
- [ ] Firebase: Blaze plan, budget alert, SMS region policy = India, authorised domains set, release SHA keys added
- [ ] Razorpay: live keys, live webhook with the 3 events, KYC done, payouts process decided (manual or Route)
- [ ] `CORS_ORIGIN` = your web domain + `https://localhost` + `capacitor://localhost`
- [ ] `UPLOAD_DIR` on persistent storage, and included in your backups
- [ ] `VITE_ALLOW_DEMO=false` in the production web build
- [ ] A superadmin created; their password stored in a password manager
- [ ] Terms, privacy policy, refund policy and a contact page on your website (Razorpay and both stores check)
- [ ] Monitoring: an uptime check on `/api/health` and `pm2 logs` / your host's log alerts
- [ ] Run the integration tests once against a real replica set: `cd backend && npm run test:integration`

## Updating

```bash
cd /opt/evenly && git pull
cd backend && npm ci --omit=dev && pm2 restart evenly-api     # migrations run automatically at start-up
cd ../app && npm ci && npm run build                           # redeploy dist; for mobile: cap sync + new store build
```

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Web OTP: "reCAPTCHA" or `auth/unauthorized-domain` | Add the domain under Firebase → Authentication → Authorized domains |
| Android OTP: `app not authorized` / `missing-client-identifier` | SHA-1/SHA-256 of the key that signed *this* build not in Firebase, or `google-services.json` missing |
| iOS OTP never arrives | APNs key not uploaded, or the URL scheme (`REVERSED_CLIENT_ID`) missing |
| `auth/quota-exceeded` / `too-many-requests` | Firebase SMS quota or abuse protection; check the Blaze billing and region policy |
| MSG91 sends nothing | DLT template not approved, or the template text doesn't match the DLT text exactly |
| Payment stays *Initiated* | User closed checkout; it becomes Confirmed when the webhook arrives. Check the webhook URL/secret under Razorpay → Webhooks → *Logs* |
| Webhook deliveries fail with 400 `BAD_SIGNATURE` | `RAZORPAY_WEBHOOK_SECRET` differs from the dashboard (test and live webhooks have separate secrets) |
| `Transaction numbers are only allowed on a replica set` | `MONGODB_URI` points at a standalone server; use Atlas |
| Mobile app: network errors, web works | Origin missing from `CORS_ORIGIN`, or `VITE_API_URL` not set to the HTTPS API when building |
