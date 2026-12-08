# BoxBhar Pre-Launch Checklist

This checklist lists every legal placeholder, vehicle specification, and mock integration that must be completed before switching from demo mode to live production.

---

## 1. Legal Placeholders (`public/privacy.html` & `public/terms.html`)

Review both draft pages with legal counsel (including Digital Personal Data Protection Act, 2023 compliance) and replace all `[placeholder]` fields:

### `public/privacy.html`
- **Line 5:** `[date]` — Effective / last-updated date
- **Line 6:** `[business name, address and email]` — Registered legal entity name, office address, and contact email
- **Line 9:** `[list providers]` — Third-party SMS, payment gateway, and hosting providers
- **Line 10:** `[Retention periods, including tax and transport record requirements]` — Data retention schedule
- **Line 11:** `[email]` — Contact email for data access, correction, and deletion requests

### `public/terms.html`
- **Line 5:** `[date]` — Effective / last-updated date
- **Line 9:** `[refund terms]` — Exact refund/forfeiture policy for the 25% slot token
- **Line 9:** `[Settlement and dispute terms]` — Payout timing, variance adjustments, and settlement rules
- **Line 10:** `[Escalation and liability terms]` — Dispute escalation path and carrier/marketplace liability
- **Line 11:** `[Limitation of liability, insurance and claims terms]` — Cargo insurance and liability caps
- **Line 12:** `[How you will be notified]` — Notice method for Terms updates

---

## 2. Vehicle Specifications (`src/logic.js`)

- **`src/logic.js` (lines 18–27, `VEHICLE_SPECS`):** Replace placeholder `kg` (max weight), `cbm` (max volume), and `detention` (per-day INR rate) values with certified manufacturer figures and approved commercial detention rates for:
  - `TATA_ACE`
  - `EICHER_14FT`
  - `EICHER_17FT`
  - `EICHER_19FT`
  - `CONTAINER_20FT`
  - `CONTAINER_22FT`
  - `SXL_32FT`
  - `MXL_32FT`

---

## 3. Live External Integrations (`src/adapters.js` & `server.js`)

Currently `INTEGRATIONS=mock` in `.env` uses simulated checks and payments. Before going live, implement the `live` object in `src/adapters.js` and configure SMS in `server.js`:

- **`src/adapters.js` (line 10):** `verifyTax({ gstin, pan, legal_name })` — Connect to a live GSP / GST verification API
- **`src/adapters.js` (line 17):** `verifyIec(iec)` — Connect to the live DGFT IEC verification API
- **`src/adapters.js` (line 18):** `verifyVehicle(reg)` — Connect to the live Vahan / Sarathi registry API
- **`src/adapters.js` (line 19):** `collect({ amount })` — Connect to Razorpay / Cashfree payment collection
- **`src/adapters.js` (line 20):** `payout({ amount })` — Connect to RazorpayX / Cashfree split-settlement payouts
- **`src/adapters.js` (line 21):** `whatsapp(phone, text)` — Connect to WhatsApp Business API
- **`server.js` (lines 66–75):** `sendSms(phone, code)` — Set `SMS_PROVIDER=msg91` with `MSG91_AUTHKEY` and `MSG91_TEMPLATE_ID` in `.env`, and verify the MSG91 v5 endpoint parameters

---

## 4. Production Environment & Data Hardening

- **`.env`:**
  - Set `NODE_ENV=production` and `INTEGRATIONS=live`
  - Replace `dev-*` values in `OTP_PEPPER`, `TEAM_SECRET`, and `TEAM_PASSWORD` with strong random secrets (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
  - Set `PUBLIC_URL` to your live HTTPS domain (used in e-LR verification QR codes)
  - Set `ADMIN_PHONES` to the comma-separated BoxBhar Ops phone numbers
- **Currency precision (`src/schema.js` line 2):** Switch monetary columns from 2-decimal rupees to integer paise before processing real transactions.
- **Storage & Backups:** Mount persistent storage for `DB_FILE` and `UPLOAD_DIR` (or migrate to PostgreSQL and S3) and schedule automated backups.
