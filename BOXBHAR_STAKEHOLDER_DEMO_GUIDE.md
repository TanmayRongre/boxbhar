# BoxBhar — Stakeholder Live Demonstration Guide

**Live Website:** [https://boxbhar.onrender.com](https://boxbhar.onrender.com)  
**Estimated Demo Time:** 10–12 minutes  
**Recommended Setup:** Keep 2 browser windows ready (Normal window + Incognito window) so you can switch cleanly between **Transporter**, **Admin**, **Trader**, and **Driver** roles.

> **Note on Demo Mode:** In this environment, SMS OTP codes appear directly on screen as a green **Dev code**, and tax/Vahan/payment steps are simulated so no real money moves.

---

## Part 1: Landing Page & Value Proposition (2 mins)

1. Open **[https://boxbhar.onrender.com](https://boxbhar.onrender.com)**.
2. **Hero Truck Visualizer:**
   * Show the default **Share a truck** view and drag the **Your cargo (CBM)** slider from `4` to `8`.
   * Toggle **Book a whole truck** to show how much space travels empty vs sharing alongside 4 other exporters.
3. **Scroll through "How BoxBhar Works":**
   * Pause briefly as the section pins and the orange snake line animates across steps `01 → 04`.
4. **Freight Calculator & AI Chat:**
   * Adjust box dimensions or quantity in **Freight calculator** to show automatic `L × W × H ÷ 6000` volumetric vs actual billing.
   * Click **Ask BoxBhar AI** (bottom-right) and ask: *"How does 25% slot locking work?"* to show the live AI support assistant.

---

## Part 2: Transporter Onboarding, Vehicle Auto-Fetch & Trip Setup (3 mins)

1. Click **Log in** (top-right) to open `/app`.
2. Enter phone **`9888800001`** → click **Send code** → copy the green **Dev code** → click **Verify**.
3. Fill **Create your account** with these test details:
   * **I am a:** `Transporter (logistics service provider)`
   * **Your name:** `Rajesh Sharma`
   * **Legal entity name:** `Sahyadri Freight Carriers Pvt Ltd`
   * **GSTIN:** `27AABCU9603R1ZN`
   * **PAN:** `AABCU9603R`
   * **Primary operating hub:** `Pune MIDC`
   * **Bank account number:** `123456789012`
   * **UPI ID:** `sahyadri@okicici`
   * Click **Create account**.
4. **Show Vehicle Registration Auto-Fetch:**
   * Open the **Fleet** tab.
   * Type **`MH12AB1234`** and click **Fetch details**.
   * **Point out to stakeholders:** Truck type, usable kg, usable CBM, model name, GVW, and `ACTIVE` RC badge auto-fill immediately.
   * Enter **Insurance policy:** `POL-998877` and **Insurance valid until:** `2027-12-31` → click **Save vehicle**.

---

## Part 3: Ops Approval (Admin Console) (1 min)

1. Open an **Incognito window** → go to `https://boxbhar.onrender.com/app`.
2. Log in with Admin phone **`9175404334`** (enter the shown Dev code).
3. Under **Inspections**, click **Inspect** next to **Sahyadri Freight Carriers Pvt Ltd** → click **Approve**.
   * *(Explain to stakeholders that no transporter can list capacity until Ops verifies their fleet and documents.)*

---

## Part 4: Publish Trip & AI Empty Space Detection (2 mins)

1. Switch back to your **Transporter window** (`9888800001`) and open the **Trips** tab (refresh if needed).
2. Under **Publish a trip**, fill:
   * **Vehicle:** `MH12AB1234`
   * **Origin hub:** `Pune MIDC`
   * **Destination hub:** `JNPT`
   * **Departure:** Tomorrow’s date/time
   * **Hard cutoff:** 2 hours before departure
   * **Usable weight (kg):** `4000` · **Usable volume (CBM):** `14`
   * **Rate per kg (₹):** `5` · **Rate per CBM (₹):** `1200`
   * **Driver mobile:** `9888800003`
   * Click **Publish trip**.
3. **Show AI Empty Truck Space Analyzer:**
   * On the trip card, click **Upload space (AI)** (or **Camera space (AI)** on mobile).
   * Select a photo of an empty/partially loaded truck bed.
   * **Point out:** AI estimates `%` free space, remaining CBM/kg, and suggests what cargo fits — click **Apply to trip** to update live capacity.

---

## Part 5: Exporter Search, AI Cargo Estimator & Booking (3 mins)

1. In a fresh session (log out of Admin in the Incognito window), log in at `/app` with **`9888800002`**.
2. Fill **Create your account** as a Trader:
   * **I am a:** `Trader / Exporter`
   * **Your name:** `Amit Patel`
   * **Legal entity name:** `Deccan Agro Exports LLP`
   * **GSTIN:** `27AAACP1234A1Z5`
   * **PAN:** `AAACP1234A`
   * **IEC:** `0312345678`
   * **Primary operating hub:** `Pune MIDC`
   * Click **Create account** *(auto-verified immediately)*.
3. **Search & Book:**
   * Click **Pune MIDC → JNPT** → click **Book space** on the Sahyadri trip.
4. **Show AI Cargo Photo Estimator:**
   * Click **Upload photo (AI)** (or **Camera (AI)** on mobile) and upload a photo of boxes/cartons.
   * **Point out:** AI detects cargo type, box count, dimensions, and weight, **auto-fills the form & Live Quote**, and shows **Space left on truck**.
5. **Lock Slot & Verify e-Way Bill:**
   * Enter **Declared cargo value:** `60000`, fill Consignee details (`Global Port CFS`, `JNPT Yard, Navi Mumbai`), check the declaration box, and click **Reserve space (15-minute hold)**.
   * Click **Pay 25% token** → enter a 12-digit e-Way bill (e.g. `123456789012`) → click **Verify e-Way bill**.
   * **Point out:** The **Pickup OTP** and **Delivery OTP** are now generated. Note down the **Pickup OTP** and **Delivery OTP**.

---

## Part 6: Driver Loading, e-LR QR & Delivery (2 mins)

1. Log out and sign in at `/app` with the driver’s phone **`9888800003`**.
   * **Point out:** The single login page automatically routes drivers to `/driver`.
2. Switch language (`EN` / `HI` / `MR`) at the top-right to show regional driver accessibility.
3. Enter the **Pickup OTP**, add **2 cargo photos**, enter actual weight (e.g. `185`), and click **Submit loading**.
4. Switch back to the **Trader** (`9888800002`) → **My bookings** → **Open** → click **Pay balance** → click **View lorry receipt** to display the **QR-verified Digital Lorry Receipt (e-LR)**.
5. Optionally show **Mark departed** (Transporter) → **Confirm delivery** with Delivery OTP + e-POD photo (Driver) to complete the lifecycle.

---

## Quick Reference — Demo Credentials

| Role | Phone | Key Details |
| :--- | :--- | :--- |
| **Admin (Ops)** | `9175404334` | Approves transporters, resolves disputes |
| **Transporter (LSP)** | `9888800001` | GSTIN `27AABCU9603R1ZN` · PAN `AABCU9603R` · Reg `MH12AB1234` |
| **Trader / Exporter** | `9888800002` | GSTIN `27AAACP1234A1Z5` · PAN `AAACP1234A` · IEC `0312345678` |
| **Driver** | `9888800003` | Assigned on trip; auto-routed to `/driver` |
