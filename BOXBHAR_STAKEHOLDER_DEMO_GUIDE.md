---
title: BoxBhar — Complete Stakeholder Walkthrough
tags:
  - boxbhar
  - demo-script
  - walkthrough
  - presentation
aliases:
  - BoxBhar Demo Guide
status: ready-for-demo
live_url: https://boxbhar.onrender.com
---

# BoxBhar — Complete Stakeholder Walkthrough
> [!info] Setup & Links
> - **Live Website:** [https://boxbhar.onrender.com](https://boxbhar.onrender.com)
> - **Single Sign-In Portal:** [https://boxbhar.onrender.com/app](https://boxbhar.onrender.com/app)
> - **Team Ops Inbox:** [https://boxbhar.onrender.com/team](https://boxbhar.onrender.com/team)
> - **Browser Tip:** Keep 2 windows open (Normal + Incognito) to switch cleanly between **Transporter**, **Admin**, **Trader**, and **Driver**.
> - **Full Feature Reference:** [[BOXBHAR_FEATURES_OVERVIEW]]

> [!note] Demo Mode Behaviour
> In Demo Mode, 6-digit SMS OTP codes appear directly on screen as a green **Dev code**, and tax / Vahan / payment steps are simulated so no real money moves.

## 1. Landing Page & Value Proposition (`/`)
- [ ] Open **[https://boxbhar.onrender.com](https://boxbhar.onrender.com)** and point out the transparent glass navbar with a single **Log in** entry point.
- [ ] **Hero Truck Visualizer:** Drag **Your cargo (CBM)** (`4` → `8`) in **Share a truck** mode, then toggle **Book a whole truck** to contrast wasted empty space vs sharing alongside 4 other exporters.
- [ ] **Problem Section:** Briefly highlight the two sides — exporters paying for empty air vs fleet owners running half-empty.
- [ ] **Pinned Scroll Timeline ("How BoxBhar Works"):** Scroll slowly as the section pins and the orange snake line animates across `01 → 04`, spawning each step card 1-by-1.
- [ ] **Freight Calculator:** Change box dimensions or count to demonstrate `L × W × H ÷ 6000` volumetric vs actual weight, `18%` GST, and `25%` token calculation.
- [ ] **Trust & FAQ:** Scroll past the 3 trust pillars (KYC/Fleet, Accuracy Score, Escrow-style split flow) and expand a FAQ item.
- [ ] **AI Support Chat:** Click **Ask BoxBhar AI** (bottom-right) and ask *"How does 25% slot locking work?"* (or type `human` to demonstrate Ops handoff to `/team`).

## 2. Transporter Onboarding & Vehicle Lookup (`/app`)
- [ ] Click **Log in** in the navbar to open `/app`.
- [ ] Enter phone `9888800001` → click **Send code** → copy the green **Dev code** → click **Verify**.
- [ ] Fill **Create your account**:
  - **I am a:** `Transporter (logistics service provider)` · **Your name:** `Rajesh Sharma` · **Legal entity name:** `Sahyadri Freight Carriers Pvt Ltd`
  - **GSTIN:** `27AABCU9603R1ZN` · **PAN:** `AABCU9603R` · **Primary operating hub:** `Pune MIDC`
  - **Bank account number:** `123456789012` · **UPI ID:** `sahyadri@okicici` → click **Create account**.
- [ ] **Dashboard Tab:** Show initial `PENDING_INSPECTION` badge and the **Data accuracy score** bar.
- [ ] **Fleet Tab — Vehicle Auto-Fetch:**
  - Type `MH12AB1234` → click **Fetch details** (auto-fills Vehicle type, Usable kg, Usable CBM, model name, GVW, and `ACTIVE` RC badge).
  - Enter **Insurance policy number:** `POL-998877`, **Insurance valid until:** `2027-12-31`.
  - Optionally attach sample files for **RC copy**, **Insurance**, **Fitness**, **Permit**, and **Driver licence** → click **Save vehicle**.

## 3. Admin Inspection & Approval (`/app`)
- [ ] Open an **Incognito window** → go to `https://boxbhar.onrender.com/app`.
- [ ] Log in with Admin phone `9175404334` (enter the shown Dev code).
- [ ] **Inspections Tab:** Click **Inspect** next to **Sahyadri Freight Carriers Pvt Ltd**, review vehicle specs/documents, and click **Approve** *(note that Ops can also click **Request changes** with a reason)*.
> [!tip] Talking Point
> No transporter can publish trips until BoxBhar Ops verifies their fleet and documents.

## 4. Publish Trip & AI Empty Space Detection (`/app`)
- [ ] Switch back to your **Transporter window** (`9888800001`) → click **Trips** (refresh if needed).
- [ ] Under **Publish a trip**, fill:
  - **Vehicle:** `MH12AB1234` · **Origin hub:** `Pune MIDC` · **Destination hub:** `JNPT`
  - **Departure:** Tomorrow’s date/time · **Hard cutoff:** 2 hours before departure
  - **Usable weight (kg):** `4000` · **Usable volume (CBM):** `14`
  - **Rate per kg (₹):** `5` · **Rate per CBM (₹):** `1200` · **Driver mobile:** `9888800003` → click **Publish trip**.
- [ ] **AI Empty Space Estimator:**
  - On the trip card, click **Upload space (AI)** (or **Camera space (AI)** on mobile) and pick a truck bed photo.
  - Review the AI modal (`%` free, CBM, kg, what fits, bounded to the truck's physical capacity) → click **Apply to trip** to update live space.
  - Point out the other trip controls: **Update space**, **Mark full**, **Assign driver**, **Mark departed**, and **Cancel trip**.

## 5. Exporter Search, AI Cargo Estimator & Booking (`/app`)
- [ ] Log out of Admin in the Incognito window and sign in at `/app` with `9888800002`.
- [ ] Fill **Create your account**: `Trader / Exporter` · **Name:** `Amit Patel` · **Legal entity:** `Deccan Agro Exports LLP` · **GSTIN:** `27AAACP1234A1Z5` · **PAN:** `AAACP1234A` · **IEC:** `0312345678` · **Hub:** `Pune MIDC` → **Create account** *(auto-verified immediately; show **Profile** tab if needed)*.
- [ ] **Find Space Tab:** Click the **Pune MIDC → JNPT** chip → review route timeline, accuracy score badge, and weight/volume bars → click **Book space**.
- [ ] **AI Cargo Photo Estimator:**
  - Click **Upload photo (AI)** (or **Camera (AI)** on mobile) and pick a cargo/boxes photo.
  - **Highlight:** AI detects cargo type, box count, dimensions, and weight, **auto-fills the form & Live Quote**, and displays **Space left on truck**.
- [ ] **Complete Reservation:**
  - Enter **Declared cargo value (₹):** `60000` (triggers the e-Way bill gate > ₹50,000).
  - Fill **Consignee name:** `Global Port CFS`, **Delivery address:** `JNPT Yard, Navi Mumbai`, **Pickup address:** `Chakan MIDC Phase II`.
  - Check the cargo declaration box → click **Reserve space (15-minute hold)**.

## 6. Slot Lock, Contact Unmasking, e-Way Bill & Chat (`/app`)
- [ ] **DRAFT State:** Point out the 15-minute hold and click **Pay 25% token** → status moves to `SLOT_LOCKED` *(contact details in chat are now unmasked)*.
- [ ] **e-Way Bill Gate:** Enter 12-digit e-Way bill `123456789012` (plus optional file attachment) → click **Verify e-Way bill** → status moves to `EWAY_VERIFIED`.
- [ ] **OTPs Generated:** Show **Pickup OTP** and **Delivery OTP** (with **Copy pickup OTP**). Note both OTPs down.
- [ ] **Booking Chat:** Send a quick test message in the booking chat to show real-time trader–transporter messaging.

## 7. Driver Loading & 3-Language Mobile View (`/app` → `/driver`)
- [ ] Log out and sign in at `/app` with the driver’s phone `9888800003`.
  - **Highlight:** Single sign-in automatically routes drivers straight to `/driver`.
- [ ] Toggle language (**EN / HI / MR**) at the top-right to show regional accessibility.
- [ ] **3-Step Guided Loading:**
  - Enter the **Pickup OTP** (4 digits).
  - Click **Add photo** to capture/upload **2 loading photos** (show thumbnail preview & delete button).
  - Enter **Actual weight (kg):** `185` (within `±20%` auto-recalculates balance; `>20%` escalates to Admin Disputes) → click **Submit loading**.

## 8. Balance Payment, e-LR QR, Departure & Delivery
- [ ] **Trader (`9888800002`):** Open **My bookings** → **Open** → click **Pay balance** → status becomes `LOADED`.
- [ ] **Digital Lorry Receipt (e-LR):** Click **View lorry receipt** → show consignor/consignee, GSTIN, e-Way bill, vehicle/driver, **public verification QR**, and **Print / Save PDF**.
- [ ] **Transporter (`9888800001`):** Open **Bookings** → **Open** → click **Mark departed** (`IN_TRANSIT`).
- [ ] **Driver (`9888800003`):** Refresh `/driver` → enter **Delivery OTP**, upload **e-POD photo**, and click **Confirm delivery** (`DELIVERED` / `SETTLED`).

## 9. Ops Overview, Disputes & Team Inbox (`/app` & `/team`)
- [ ] **Admin (`9175404334`):** Open **Disputes** (explain `>20%` variance resolution with detention days) and **Overview** (live GMV, weight/volume fill rates, pending inspections, open disputes).
- [ ] **Team Ops (`/team`):** Open [https://boxbhar.onrender.com/team](https://boxbhar.onrender.com/team) and log in with `TEAM_PASSWORD` to show visitor/calculator metrics and live support chat takeover.

## Quick Reference — Demo Credentials
| Role | Phone | Key Details |
| :--- | :--- | :--- |
| **Admin (Ops)** | `9175404334` | Approves transporters, resolves disputes |
| **Transporter (LSP)** | `9888800001` | GSTIN `27AABCU9603R1ZN` · PAN `AABCU9603R` · Reg `MH12AB1234` |
| **Trader / Exporter** | `9888800002` | GSTIN `27AAACP1234A1Z5` · PAN `AAACP1234A` · IEC `0312345678` |
| **Driver** | `9888800003` | Assigned on trip; auto-routed to `/driver` |


---

## BoxBahar v1 Demo Flow (Dec 2026)

1. **Shipper Quote & Book (`/` or `/app`)**: Enter From/To pincodes, weight, and goods type → view all-in quote & ETA → confirm prohibited-items checklist → pay in full → open `/track/:id` public tracking link.
2. **Ops Assign (`/app` as Admin)**: Open **Ops Control Tower (v1)** → 1-Click Assign `first_mile`, `line_haul`, and `last_mile` legs to partners, or manage Hubs, Rate Cards, KYC, and Weekly Payouts.
3. **Partner Execution (`/driver`)**: Switch language (EN/HI/MR) → Accept job → tap step buttons through `HANDED_OVER` / `DELIVERED` with handover OTP & photo.
