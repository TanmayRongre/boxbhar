---
title: BoxBhar — Platform Features & Product Overview
tags:
  - boxbhar
  - product-overview
  - logistics
  - mvp
aliases:
  - BoxBhar Features
status: ready-for-demo
live_url: https://boxbhar.onrender.com
---

# BoxBhar — Platform Features & Product Overview

> [!info] Live Links & Related Notes
> - **Live Website:** [https://boxbhar.onrender.com](https://boxbhar.onrender.com)
> - **Single Sign-In Portal:** [https://boxbhar.onrender.com/app](https://boxbhar.onrender.com/app)
> - **Ops & Support Inbox:** [https://boxbhar.onrender.com/team](https://boxbhar.onrender.com/team)
> - **Presenter Script:** [[BOXBHAR_STAKEHOLDER_DEMO_GUIDE]]

---

## 1. What Is BoxBhar?

**BoxBhar** is a B2B shared road-freight marketplace connecting **MSME exporters / traders** with **verified logistics service providers (LSPs)** across Western Maharashtra corridors (`Pune MIDC`, `Nashik`, `Kolhapur` → `JNPT` / `Pipavav`).

Instead of booking an entire truck for partial loads or waiting on informal brokers, exporters book only the **kilograms (kg)** or **cubic meters (CBM)** their cargo occupies, while fleet owners monetize empty deck space on scheduled trips.

---

## 2. Core User Roles & Capabilities

### A. Landing Experience (`/`)
- **Interactive Truck Capacity Visualizer:** Live 30 CBM truck diagram comparing *Book a whole truck* vs *Share a truck* with a cargo slider showing deck utilization and open CBM.
- **Pinned Scroll Timeline ("How BoxBhar Works"):** Animated 4-step snake progression (`01` Search / AI Estimate → `02` 25% Slot Lock → `03` OTP & Photo Loading → `04` e-LR QR & e-POD Settlement).
- **Volumetric Freight Calculator:** Instant estimator using `L × W × H (cm) ÷ 6000` vs actual weight, `18%` GST, and `25%` slot token calculation.
- **AI Support Chat Widget:** Built-in Groq AI assistant answering corridor, pricing, GSTIN/e-Way bill, and platform questions, with seamless human handoff to `/team`.

---

### B. Unified Single Sign-In & Onboarding (`/app`)
- **Passwordless Mobile OTP Login:** Single sign-in page for **Traders**, **Transporters**, **Drivers**, and **BoxBhar Admins**.
- **Automatic Role Routing:** Logging in as a Driver automatically routes to the mobile-first `/driver` interface; Traders, LSPs, and Admins land on their respective dashboards.
- **KYC & Tax Verification:**
  - Traders verify via **GSTIN** (with checksum validation), **PAN**, and **IEC** (for EXIM shipments).
  - Transporters submit **GSTIN**, **PAN**, bank/UPI payout details, and undergo fleet inspection before publishing trips.

---

### C. Trader / Exporter Features
- **Smart Space Search:** Filter by route (quick chips for *Pune MIDC → JNPT*, *Nashik → JNPT*, *Kolhapur → Pipavav*), weight (kg), volume (CBM), body type, departure window, and transporter accuracy score.
- **AI Cargo Photo Estimator (`Camera (AI)` & `Upload photo (AI)`):**
  - Snap a photo directly on mobile (`capture="environment"`) or upload an image of cargo/cartons/cart.
  - Grounded with the selected truck's capacity bounds (`vehicle_type`, `body_type`, `total_cbm`, `total_kg`, `free_cbm`, `free_kg`) and server-side clamping.
  - Estimates box count, average box dimensions, total CBM, and weight, **auto-fills the booking form & Live Quote**, and calculates **remaining space left on the truck**.
- **Sticky Live Quote & 15-Minute Hold:** Real-time calculation of volumetric weight, chargeable basis (`KG` vs `CBM`), pickup/hamali fees, GST, and `25%` token.
- **Slot Locking & Contact Privacy:** Phone numbers and direct contacts stay masked in chat until the `25%` slot token is paid.
- **e-Way Bill Verification & OTP Controls:** Built-in e-Way bill gate (mandatory above `₹50,000`), pickup OTP, delivery OTP, and live shipment chat with OpenStreetMap location pins.
- **Digital Lorry Receipt (e-LR) with QR:** Auto-issued upon loading/balance payment with printable PDF view and public QR verification (`/api/v1/lr-verify/:lrNumber`).

---

### D. Transporter / Fleet Owner (LSP) Features
- **Vehicle Registration Auto-Lookup (`Fetch details`):** Enter an Indian registration number (e.g. `MH12AB1234`) to auto-fill truck type, usable kg, usable CBM, model, GVW, and RC status.
- **Fleet & Document Vault:** Upload and store RC, Insurance, Fitness Certificate, Permit, and Driver Licence documents.
- **Trip Publishing & Live Space Management:**
  - Publish scheduled trips with stops, departure time, hard booking cutoff, per-kg/per-CBM rates, and driver mobile assignment.
  - **AI Empty Space Estimator (`Camera space (AI)` & `Upload space (AI)`):** Snap/upload a photo of empty truck bed space to estimate `%` free, remaining CBM/kg (clamped to the truck's physical max limits), and what cargo fits — apply to live trip capacity in 1 click.
- **Data Accuracy Score (0–100):** Weighted across capacity accuracy (`40%`), punctuality (`35%`), and fulfilment (`25%`).

---

### E. Driver App (`/driver`)
- **3-Language Mobile Interface:** Instant switch between **English**, **Hindi (हिन्दी)**, and **Marathi (मराठी)**.
- **3-Step Guided Loading:** `1. Pickup OTP` → `2. Camera Loading Photos (2–4)` → `3. Actual Scale Weight`.
- **Variance Handling:** Automatically recalculates the `75%` balance within `±20%` weight variance; escalates variances above `20%` to BoxBhar Ops.
- **Delivery Confirmation (e-POD):** 4-digit delivery OTP + signed receipt photo triggers settlement.

---

### F. BoxBhar Ops / Admin Features
- **Admin Console (`/app`):** Inspect and approve/reject pending transporters, resolve weight disputes with optional detention charges, and monitor GMV, fill rates, and open disputes.
- **Team Support Inbox (`/team`):** Live visitor metrics, conversion funnel tracking, and real-time chat takeover from AI support.

---

## 3. Demo Mode vs. Live Production Readiness

> [!note] Environment Status
> Database, file storage, and AI space/chat endpoints run live today; KYC, Vahan RC, payments, and SMS OTP are currently simulated (`INTEGRATIONS=mock`) for safe demonstration.

| Capability | Current Demo Mode | Live Production |
| :--- | :--- | :--- |
| **Database & Media** | Live **Supabase PostgreSQL + Storage** | Live **Supabase PostgreSQL + Storage** |
| **AI Space & Chat** | Live **Groq Vision** (`qwen/qwen3.8-27b`) & **Groq Chat** | Live **Groq Vision** & **Groq Chat** |
| **Vehicle RC Lookup** | Simulated Indian Vahan catalog (`Demo Vahan`) | Plug-in **Surepass / Signzy / Vahan API** in `src/adapters.js` |
| **Payments & Payouts** | Simulated token/balance/advance (`INTEGRATIONS=mock`) | Connect **Razorpay / Cashfree** split payouts |
| **GSTIN / PAN / IEC** | Format + checksum + mock rules | Connect **GSP & DGFT** APIs |
| **SMS OTP** | Displayed on screen (`Dev code`) | Connect **MSG91** (`SMS_PROVIDER=msg91`) |
