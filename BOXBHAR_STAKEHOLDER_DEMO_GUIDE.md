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

## Part 1: Landing Page & Value Proposition (2 mins)
- [ ] Open **[https://boxbhar.onrender.com](https://boxbhar.onrender.com)**.
- [ ] **Hero Truck Visualizer:** Drag the **Your cargo (CBM)** slider (`4` → `8`) in **Share a truck** mode, then toggle **Book a whole truck** to contrast wasted empty space vs sharing alongside 4 other exporters.
- [ ] **How BoxBhar Works:** Scroll slowly as the section pins and the orange snake line animates across steps `01 → 04`.
- [ ] **Freight Calculator & AI Chat:** Adjust box dimensions/count to show `L × W × H ÷ 6000` volumetric vs actual billing; click **Ask BoxBhar AI** and ask *"How does 25% slot locking work?"*.

## Part 2: Transporter Onboarding, Vehicle Auto-Fetch & Trip Setup (3 mins)
- [ ] Click **Log in** (top-right) to open `/app`.
- [ ] Enter phone `9888800001` → **Send code** → copy the green **Dev code** → **Verify**.
- [ ] Fill **Create your account**:
  - **I am a:** `Transporter (logistics service provider)` · **Name:** `Rajesh Sharma` · **Legal entity:** `Sahyadri Freight Carriers Pvt Ltd`
  - **GSTIN:** `27AABCU9603R1ZN` · **PAN:** `AABCU9603R` · **Hub:** `Pune MIDC`
  - **Bank account:** `123456789012` · **UPI ID:** `sahyadri@okicici` → **Create account**.
- [ ] **Vehicle Registration Auto-Fetch (Fleet tab):** Type `MH12AB1234` → click **Fetch details** (auto-fills truck type, kg/CBM, model, GVW, and `ACTIVE` RC badge). Enter **Insurance policy:** `POL-998877`, **Valid until:** `2027-12-31` → **Save vehicle**.

## Part 3: Ops Approval — Admin Console (1 min)
- [ ] Open an **Incognito window** → `https://boxbhar.onrender.com/app` → log in with Admin phone `9175404334`.
- [ ] Under **Inspections**, click **Inspect** next to **Sahyadri Freight Carriers Pvt Ltd** → click **Approve**.
> [!tip] Talking Point
> No transporter can list capacity until BoxBhar Ops verifies their fleet and documents.

## Part 4: Publish Trip & AI Empty Space Detection (2 mins)
- [ ] Switch back to **Transporter** (`9888800001`) → **Trips** (refresh if needed).
- [ ] Under **Publish a trip**, select `MH12AB1234`, **Origin:** `Pune MIDC`, **Destination:** `JNPT`, tomorrow's **Departure** & **Hard cutoff** (2h prior), **Weight:** `4000`, **Volume:** `14`, **Rate/kg:** `5`, **Rate/CBM:** `1200`, **Driver:** `9888800003` → **Publish trip**.
- [ ] Click **Upload space (AI)** (or **Camera space (AI)** on mobile) on the trip card and select a truck bed photo → AI estimates `%` free, remaining CBM/kg, and what cargo fits → **Apply to trip**.

## Part 5: Exporter Search, AI Cargo Estimator & Booking (3 mins)
- [ ] Log out of Admin in Incognito and sign in at `/app` with `9888800002`.
- [ ] Fill **Create your account**: `Trader / Exporter` · **Name:** `Amit Patel` · **Legal entity:** `Deccan Agro Exports LLP` · **GSTIN:** `27AAACP1234A1Z5` · **PAN:** `AAACP1234A` · **IEC:** `0312345678` · **Hub:** `Pune MIDC` → **Create account** *(auto-verified)*.
- [ ] Click **Pune MIDC → JNPT** → **Book space** on the Sahyadri trip.
- [ ] Click **Upload photo (AI)** (or **Camera (AI)** on mobile) and upload a photo of boxes/cartons → AI estimates cargo type, box count, dimensions, weight, **auto-fills the form & Live Quote**, and shows **Space left on truck**.
- [ ] Enter **Declared value:** `60000`, Consignee (`Global Port CFS`, `JNPT Yard, Navi Mumbai`), check declaration → **Reserve space** → **Pay 25% token** → verify e-Way bill `123456789012` → note down **Pickup OTP** and **Delivery OTP**.

## Part 6: Driver Loading, e-LR QR & Delivery (2 mins)
- [ ] Log out and sign in at `/app` with driver phone `9888800003` *(auto-routes to `/driver`)*.
- [ ] Toggle language (`EN` / `HI` / `MR`), enter **Pickup OTP**, add **2 cargo photos**, enter actual weight (`185`), and click **Submit loading**.
- [ ] Switch back to **Trader** (`9888800002`) → **My bookings** → **Open** → **Pay balance** → **View lorry receipt** to show the **QR-verified Digital Lorry Receipt (e-LR)**.
- [ ] *(Optional)* **Mark departed** (Transporter) → **Confirm delivery** with Delivery OTP + e-POD photo (Driver).

## Quick Reference — Demo Credentials
| Role | Phone | Key Details |
| :--- | :--- | :--- |
| **Admin (Ops)** | `9175404334` | Approves transporters, resolves disputes |
| **Transporter (LSP)** | `9888800001` | GSTIN `27AABCU9603R1ZN` · PAN `AABCU9603R` · Reg `MH12AB1234` |
| **Trader / Exporter** | `9888800002` | GSTIN `27AAACP1234A1Z5` · PAN `AAACP1234A` · IEC `0312345678` |
| **Driver** | `9888800003` | Assigned on trip; auto-routed to `/driver` |
