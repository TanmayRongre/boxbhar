---
title: BoxBhar — Stakeholder Live Demonstration Guide
tags:
  - boxbhar
  - demo-script
  - presentation
aliases:
  - BoxBhar Demo Guide
status: ready-for-demo
live_url: https://boxbhar.onrender.com
---

# BoxBhar — Stakeholder Live Demonstration Guide

> [!info] Demo Setup & Reference
> - **Live Website:** [https://boxbhar.onrender.com](https://boxbhar.onrender.com)
> - **Estimated Time:** 10–12 minutes
> - **Browser Tip:** Keep 2 windows open (Normal + Incognito) to switch cleanly between **Transporter**, **Admin**, **Trader**, and **Driver**.
> - **Full Feature List:** [[BOXBHAR_FEATURES_OVERVIEW]]

> [!note] Demo Mode Behaviour
> In Demo Mode, 6-digit SMS OTP codes appear directly on screen as a green **Dev code**, and tax / Vahan / payment steps are simulated so no real money moves.

---

## Part 1: Landing Page & Value Proposition (2 mins)

- [ ] Open **[https://boxbhar.onrender.com](https://boxbhar.onrender.com)**.
- [ ] **Hero Truck Visualizer:**
  - Drag the **Your cargo (CBM)** slider from `4` to `8` in **Share a truck** mode.
  - Toggle **Book a whole truck** to contrast wasted empty space vs sharing alongside 4 other exporters.
- [ ] **How BoxBhar Works:** Scroll slowly as the section pins and the orange snake line animates across steps `01 → 04`.
- [ ] **Freight Calculator & AI Chat:**
  - Adjust box dimensions or count in **Freight calculator** to show automatic `L × W × H ÷ 6000` volumetric vs actual billing.
  - Click **Ask BoxBhar AI** (bottom-right) and ask: *"How does 25% slot locking work?"*

---

## Part 2: Transporter Onboarding, Vehicle Auto-Fetch & Trip Setup (3 mins)

- [ ] Click **Log in** (top-right) to open `/app`.
- [ ] Enter phone `9888800001` → click **Send code** → copy the green **Dev code** → click **Verify**.
- [ ] Fill **Create your account**:
  - **I am a:** `Transporter (logistics service provider)`
  - **Your name:** `Rajesh Sharma`
  - **Legal entity name:** `Sahyadri Freight Carriers Pvt Ltd`
  - **GSTIN:** `27AABCU9603R1ZN`
  - **PAN:** `AABCU9603R`
  - **Primary operating hub:** `Pune MIDC`
  - **Bank account number:** `123456789012`
  - **UPI ID:** `sahyadri@okicici`
  - Click **Create account**.
- [ ] **Vehicle Registration Auto-Fetch:**
  - Open the **Fleet** tab, type `MH12AB1234`, and click **Fetch details**.
  - **Highlight:** Truck type, usable kg/CBM, model name, GVW, and `ACTIVE` RC badge auto-fill immediately.
  - Enter **Insurance policy:** `POL-998877` and **Insurance valid until:** `2027-12-31` → click **Save vehicle**.

---

## Part 3: Ops Approval — Admin Console (1 min)

- [ ] Open an **Incognito window** → go to `https://boxbhar.onrender.com/app`.
- [ ] Log in with Admin phone `9175404334` (enter the shown Dev code).
- [ ] Under **Inspections**, click **Inspect** next to **Sahyadri Freight Carriers Pvt Ltd** → click **Approve**.

> [!tip] Talking Point
> No transporter can list capacity until BoxBhar Ops verifies their fleet and documents.

---

## Part 4: Publish Trip & AI Empty Space Detection (2 mins)

- [ ] Switch back to your **Transporter window** (`9888800001`) → open **Trips** (refresh if needed).
- [ ] Under **Publish a trip**, fill:
  - **Vehicle:** `MH12AB1234`
  - **Origin hub:** `Pune MIDC` · **Destination hub:** `JNPT`
  - **Departure:** Tomorrow’s date/time · **Hard cutoff:** 2 hours before departure
  - **Usable weight (kg):** `4000` · **Usable volume (CBM):** `14`
  - **Rate per kg (₹):** `5` · **Rate per CBM (₹):** `1200`
  - **Driver mobile:** `9888800003`
  - Click **Publish trip**.
- [ ] **AI Empty Truck Space Analyzer:**
  - Click **Upload space (AI)** (or **Camera space (AI)** on mobile) and select a photo of an empty/partial truck bed.
  - **Highlight:** AI estimates `%` free space, remaining CBM/kg (bounded to the truck's physical capacity), and what cargo fits → click **Apply to trip**.

---

## Part 5: Exporter Search, AI Cargo Estimator & Booking (3 mins)

- [ ] Log out of Admin in the Incognito window and sign in at `/app` with `9888800002`.
- [ ] Fill **Create your account** as a Trader:
  - **I am a:** `Trader / Exporter`
  - **Your name:** `Amit Patel`
  - **Legal entity name:** `Deccan Agro Exports LLP`
  - **GSTIN:** `27AAACP1234A1Z5` · **PAN:** `AAACP1234A` · **IEC:** `0312345678`
  - **Primary operating hub:** `Pune MIDC`
  - Click **Create account** *(auto-verified immediately)*.
- [ ] Click **Pune MIDC → JNPT** → **Book space** on the Sahyadri trip.
- [ ] **AI Cargo Photo Estimator:**
  - Click **Upload photo (AI)** (or **Camera (AI)** on mobile) and upload a photo of boxes/cartons.
  - **Highlight:** AI detects cargo type, box count, dimensions, and weight, **auto-fills the form & Live Quote**, and displays **Space left on truck**.
- [ ] **Lock Slot & Verify e-Way Bill:**
  - Enter **Declared cargo value:** `60000`, fill Consignee (`Global Port CFS`, `JNPT Yard, Navi Mumbai`), check the declaration box, and click **Reserve space (15-minute hold)**.
  - Click **Pay 25% token** → enter `123456789012` → click **Verify e-Way bill**.
  - Note down the **Pickup OTP** and **Delivery OTP**.

---

## Part 6: Driver Loading, e-LR QR & Delivery (2 mins)

- [ ] Log out and sign in at `/app` with the driver’s phone `9888800003`.
  - **Highlight:** Single sign-in automatically routes drivers to `/driver`.
- [ ] Toggle language (`EN` / `HI` / `MR`) at the top-right.
- [ ] Enter **Pickup OTP**, add **2 cargo photos**, enter actual weight (`185`), and click **Submit loading**.
- [ ] Switch back to the **Trader** (`9888800002`) → **My bookings** → **Open** → click **Pay balance** → **View lorry receipt** to show the **QR-verified Digital Lorry Receipt (e-LR)**.
- [ ] *(Optional)* **Mark departed** (Transporter) → **Confirm delivery** with Delivery OTP + e-POD photo (Driver).

---

## Quick Reference — Demo Credentials

| Role | Phone | Key Details |
| :--- | :--- | :--- |
| **Admin (Ops)** | `9175404334` | Approves transporters, resolves disputes |
| **Transporter (LSP)** | `9888800001` | GSTIN `27AABCU9603R1ZN` · PAN `AABCU9603R` · Reg `MH12AB1234` |
| **Trader / Exporter** | `9888800002` | GSTIN `27AAACP1234A1Z5` · PAN `AAACP1234A` · IEC `0312345678` |
| **Driver** | `9888800003` | Assigned on trip; auto-routed to `/driver` |
