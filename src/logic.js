'use strict';
// Pure business rules from the MVP spec. No database or network here, so they are easy to test.
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;

// ---- Tax identifiers ----
const GCH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function gstinCheckChar(first14) {
  let s = 0;
  for (let i = 0; i < 14; i++) { const v = GCH.indexOf(first14[i]) * (i % 2 ? 2 : 1); s += Math.floor(v / 36) + (v % 36); }
  return GCH[(36 - (s % 36)) % 36];
}
const isPan = p => /^[A-Z]{5}\d{4}[A-Z]$/.test(p || '');
const isGstin = g => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g || '') && +g.slice(0, 2) >= 1 && +g.slice(0, 2) <= 38 && gstinCheckChar(g.slice(0, 14)) === g[14];
const isIec = i => /^[A-Z0-9]{10}$/.test(i || '');
const makeGstin = (state, pan, entity = '1') => { const b = state + pan + entity + 'Z'; return b + gstinCheckChar(b); }; // for tests

// ---- Vehicle specs: PLACEHOLDER numbers. Replace with certified manufacturer values before launch. ----
const VEHICLE_SPECS = {
  TATA_ACE: { label: 'Tata Ace', kg: 750, cbm: 6, detention: 1500 },
  EICHER_14FT: { label: '14 ft Eicher', kg: 4000, cbm: 14, detention: 1500 },
  EICHER_17FT: { label: '17 ft Eicher', kg: 6000, cbm: 23, detention: 1500 },
  EICHER_19FT: { label: '19 ft Eicher', kg: 7500, cbm: 26, detention: 1500 },
  CONTAINER_20FT: { label: '20 ft Container', kg: 9000, cbm: 33, detention: 3000 },
  CONTAINER_22FT: { label: '22 ft Container', kg: 10000, cbm: 39, detention: 3000 },
  SXL_32FT: { label: '32 ft SXL', kg: 8000, cbm: 60, detention: 3000 },
  MXL_32FT: { label: '32 ft MXL', kg: 15000, cbm: 60, detention: 3000 }
};

// ---- Volumetric pricing (spec Module 3) ----
const GST_RATE = 0.18;
function price({ boxes, actual_kg, trip, gst_mode = 'FORWARD' }) {
  const volKg = boxes.reduce((a, b) => a + (b.length_cm * b.width_cm * b.height_cm / 6000) * b.qty, 0);
  const cbm = boxes.reduce((a, b) => a + (b.length_cm * b.width_cm * b.height_cm / 1e6) * b.qty, 0);
  const count = boxes.reduce((a, b) => a + b.qty, 0);
  const minW = trip.min_weight_kg || 0;
  const chargeable = Math.max(actual_kg, volKg, minW);
  const volumeDominated = volKg > actual_kg && volKg >= minW && trip.rate_per_cbm > 0;
  const base = volumeDominated ? cbm * trip.rate_per_cbm : chargeable * trip.rate_per_kg;
  const pickup = trip.pickup_type === 'DOOR_TO_HUB' ? (trip.pickup_surcharge || 0) : 0;
  const hamali = trip.hamali_mode === 'FLAT' ? (trip.hamali_amount || 0) : trip.hamali_mode === 'PER_BOX' ? (trip.hamali_amount || 0) * count : 0;
  const fees = pickup + hamali, subtotal = base + fees;
  const gst = gst_mode === 'RCM' ? 0 : subtotal * GST_RATE;
  return { volumetric_kg: r2(volKg), cbm: r2(cbm), box_count: count, chargeable_kg: r2(chargeable), basis: volumeDominated ? 'CBM' : 'KG',
    base_freight: r2(base), pickup_surcharge: r2(pickup), hamali_surcharge: r2(hamali), fees: r2(fees), subtotal: r2(subtotal), gst: r2(gst), total: r2(subtotal + gst) };
}

// ---- Booking state machine ----
const NEXT = { DRAFT: ['SLOT_LOCKED', 'CANCELLED'], SLOT_LOCKED: ['EWAY_VERIFIED', 'CANCELLED'], EWAY_VERIFIED: ['LOADED', 'DISPUTED', 'CANCELLED'],
  DISPUTED: ['EWAY_VERIFIED', 'CANCELLED'], LOADED: ['IN_TRANSIT', 'DISPUTED'], IN_TRANSIT: ['DELIVERED', 'DISPUTED'], DELIVERED: ['SETTLED', 'DISPUTED'], SETTLED: [], CANCELLED: [] };
const canMove = (from, to) => (NEXT[from] || []).includes(to);

// ---- Anti-disintermediation masking (spec Module 6) ----
const MASK = '[CONTACT_HIDDEN]';
function maskContacts(text) {
  let hit = false; const sub = re => { text = text.replace(re, () => { hit = true; return MASK; }); };
  sub(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*/g);                 // emails and UPI handles (name@okhdfcbank, name@paytm ...)
  sub(/(?:\+|00)\d[\d\s\-().]{7,}\d/g);                 // international dialing formats
  sub(/(?<!\d)\d(?:[\s\-.]?\d){9,}(?!\d)/g);             // 10+ digits, even when spaced out
  return { text, masked: hit };
}

// ---- Data accuracy score (spec Module 7) ----
function accuracyScore({ ratios, departed, onTime, cancels }) {
  const cap = ratios.length ? 100 * ratios.reduce((a, b) => a + b, 0) / ratios.length : 100;
  const punct = departed ? 100 * onTime / departed : 100;
  const fulfil = Math.max(0, 100 - 20 * cancels); // each cancellation = -5 points overall (20 x 25% weight)
  return r2(Math.max(0, Math.min(100, 0.4 * cap + 0.35 * punct + 0.25 * fulfil)));
}
module.exports = { r2, isPan, isGstin, isIec, makeGstin, VEHICLE_SPECS, price, canMove, maskContacts, accuracyScore, GST_RATE };
