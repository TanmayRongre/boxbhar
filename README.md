# BoxBhar MVP (Road Transport v1.0)

One Node server that runs everything: the marketing site, the marketplace app, the driver page, the team console and the API, all stored in one SQLite file.

| Address | What it is | Who uses it |
|---|---|---|
| `/` | Explainer website with OTP login and a chat to the team | Visitors |
| `/app` | The marketplace app | Traders, transporters, BoxBhar Ops |
| `/driver` | Ultra-light driver page (English, Hindi, Marathi) | Drivers |
| `/team` | Visitor-chat inbox and site performance | BoxBhar team |
| `/privacy`, `/terms` | Draft legal pages with [placeholders] to fill in | Everyone |
| `/api/v1/...` | The marketplace API | The pages above |

## Design
All screens share one design system in `public/brand.css` (colours, type, buttons, forms, cards). Change the brand colours once at the top of that file. Icons are inline SVG, so the site loads no image files.

The website shows no prices. Before launch, fill in the [placeholders] in `public/privacy.html` and `public/terms.html` and have them reviewed by a lawyer.

## Run it
```
npm install
cp .env.example .env     # on Windows: copy .env.example .env
npm start
```
Open http://localhost:3000/app. Codes are shown on screen in development mode, so no SMS is needed.
Set `ADMIN_PHONES=<your 10-digit number>` in `.env` and log in with that number to become BoxBhar Ops.
Check everything works: `npm test` (runs 32 spec checks end to end).

## Try the whole journey in about 10 minutes
Use three browser windows (or a normal and two private windows), each logged in with a different phone number.
1. **Ops** (your ADMIN_PHONES number): nothing to do yet.
2. **Transporter**: create an account as a Transporter (GSTIN and PAN must be valid; see "Test data"). Fleet: add a vehicle. Note you cannot publish trips yet.
3. **Ops**: Inspections, Review, Approve.
4. **Transporter**: Trips, publish a trip, and put a driver's mobile number in "Driver mobile".
5. **Trader**: create an account, Find space, Book, reserve, pay the 25% token, add the e-Way bill.
6. **Driver**: log in at `/driver` with the driver's number, enter the pickup OTP (the trader sees it), take two photos, enter the weight.
7. **Trader**: pay the balance. The cargo is LOADED and a lorry receipt appears.
8. **Transporter**: Mark departed. **Driver**: enter the delivery OTP and a photo. The booking settles automatically after `SETTLE_MINUTES`.

### Test data
In demo mode, tax checks accept any GSTIN with a correct format and checksum whose middle ten characters equal the PAN. Generate one with:
`node -e "console.log(require('./src/logic').makeGstin('27','ABCDE1234F'))"`
A legal name containing the word MISMATCH is rejected, so you can see the ACTION_REQUIRED path.
Vehicle numbers look like `MH12AB1234`.

## What follows the spec
Modules 1 to 7 are built, with these simplifications (details in "Differences from the spec" below).
- **Onboarding:** trader KYC with GSTIN/PAN/IEC checks, LSP inspection gate (`ERR_LSP_NOT_VERIFIED`), Ops approve/reject/suspend.
- **Space:** trips with weight and volume capacity, hard cutoff, 15-minute atomic hold, release by background job, LSP overrides (update space, mark full, mark departed, cancel).
- **Pricing:** volumetric weight (L x W x H / 6000), chargeable weight, GST or reverse charge.
- **Booking:** DRAFT, SLOT_LOCKED, EWAY_VERIFIED, LOADED, IN_TRANSIT, DELIVERED, SETTLED, plus CANCELLED and DISPUTED.
- **Money:** 25% token, 75% balance plus variance, 80% advance to the transporter at LOADED, final 20% less 5% platform take after delivery.
- **Compliance:** e-Way bill gate above Rs 50,000, pickup and delivery OTPs, digital lorry receipt with QR (public verification link).
- **Chat:** one chat per booking, contact details masked until the slot is locked, location pins.
- **Ops:** inspection queue, dispute and detention desk, accuracy scores, overview.

## Differences from the spec (please read)
| Spec | What this build does | Why |
|---|---|---|
| PostgreSQL, Redis | SQLite, no Redis | Runs with zero setup. The schema follows section 4 and the logic uses plain SQL transactions, so moving to PostgreSQL is a contained job. |
| Payment gateway (Razorpay/Cashfree) | **Mock**: payments always succeed | Needs your merchant account. Replace `collect` and `payout` in `src/adapters.js`. |
| GSTIN/PAN, DGFT, Vahan API checks | **Mock**: format and checksum only | Needs paid API accounts. Replace the `verify*` functions in `src/adapters.js`. |
| WhatsApp Business API | **Mock**: logs a line | Needs a provider account. |
| WebSocket / Firebase chat | Refreshes every 4 seconds | Simple and reliable at MVP scale. |
| S3 media storage | Files on disk (`UPLOAD_DIR`) | Use a persistent disk, or move to S3 later. |
| Headless PDF e-LR | Printable lorry receipt page (use "Save as PDF") | No extra tooling. |
| Chat file attachments | Text and location pins only | Documents go through the booking upload steps. |
| Native Android/iOS apps | Responsive web app | Faster to ship and test. |
| UUID user ids | Integer user ids, UUIDs for everything else | Reuses the existing login. |
| Money as decimals | Rupees rounded to 2 decimals | Switch to integer paise before real money moves. |

## Assumptions I made where the spec was silent (change them if wrong)
- **Vehicle limits are placeholders** (`VEHICLE_SPECS` in `src/logic.js`). Replace with certified manufacturer figures.
- **Detention rate** for 20 and 22 ft containers is set to Rs 3,000/day (spec only names LCV and 32 ft).
- **Transporter payout base** is freight plus fees before GST. Advance is 80% of it, final is 20% minus 5% of it (plus any detention levied).
- **Variance rule:** over 5% above declared weight reprices the booking; over 20% goes to the Ops queue.
- **Settlement delay** is 60 minutes after delivery (`SETTLE_MINUTES`; the spec says within 4 hours).
- **Capacity accuracy** compares declared and loaded weight per booking. **Punctuality** counts a departure within 60 minutes of the published time. Each cancelled trip costs 5 points.
- **Refunds** after a transporter cancels are only flagged (`refund_due`) for Ops; the spec does not say how to refund.
- **Driver** accounts are created automatically when a transporter assigns a driver's number to a trip.
- Only one admin-style Ops role exists, and contact masking catches digits, emails and UPI handles but not numbers written in words.

## Before real money or real customers
1. Replace the mock integrations (`src/adapters.js`) and set `INTEGRATIONS=live`.
2. Real SMS for OTP (see the earlier launch guide).
3. Persistent disk for `DB_FILE` and `UPLOAD_DIR`, plus weekly backups.
4. Get the vehicle specs, the payout split, the refund rules and the privacy/consent text checked by the right people.
5. Add an automated backup, individual Ops logins and an audit log.
