'use strict';
// Everything that talks to the outside world lives here. Today these are MOCKS so the whole app runs
// without any accounts. To go live, set INTEGRATIONS=live and fill in the "live" functions below.
const crypto = require('crypto');
const L = require('./logic');
const log = (...a) => { if (!process.env.QUIET) console.log(...a); };

const mock = {
  mode: 'mock',
  async verifyTax({ gstin, pan, legal_name }) {            // real: GSP / GST verification API
    if (!L.isGstin(gstin)) return { ok: false, reason: 'GSTIN is not valid.' };
    if (!L.isPan(pan)) return { ok: false, reason: 'PAN is not valid.' };
    if (gstin.slice(2, 12) !== pan) return { ok: false, reason: 'PAN does not match the GSTIN.' };
    if (/MISMATCH/i.test(legal_name || '')) return { ok: false, reason: 'Trade name does not match tax records.' }; // test hook
    return { ok: true };
  },
  async verifyIec(iec) { return L.isIec(iec) ? { ok: true } : { ok: false, reason: 'IEC is not valid.' }; },   // real: DGFT
  async verifyVehicle(reg) { return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(reg) ? { ok: true } : { ok: false, reason: 'Registration number format looks wrong.' }; }, // real: Vahan
  async lookupVehicle(reg) {                                                               // real: Vahan / Surepass RC API
    const clean = String(reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(clean)) return { ok: false, reason: 'Registration number format looks wrong (e.g. MH12AB1234).' };
    const catalog = [
      { truck_type: 'TATA_ACE', make_model: 'Tata Ace Gold Diesel', body_type: 'CLOSED', gvw_kg: 1615 },
      { truck_type: 'EICHER_14FT', make_model: 'Eicher Pro 2095XP (14 ft)', body_type: 'CLOSED', gvw_kg: 10900 },
      { truck_type: 'EICHER_17FT', make_model: 'Eicher Pro 2110 (17 ft)', body_type: 'CLOSED', gvw_kg: 11900 },
      { truck_type: 'EICHER_19FT', make_model: 'Tata 1512 LPT (19 ft)', body_type: 'OPEN', gvw_kg: 16020 },
      { truck_type: 'CONTAINER_20FT', make_model: 'Ashok Leyland Ecomet 1615 (20 ft)', body_type: 'CLOSED', gvw_kg: 16100 },
      { truck_type: 'CONTAINER_22FT', make_model: 'BharatBenz 1617R (22 ft)', body_type: 'CLOSED', gvw_kg: 16200 },
      { truck_type: 'SXL_32FT', make_model: 'Tata Signa 1918.K (32 ft SXL)', body_type: 'CLOSED', gvw_kg: 18500 },
      { truck_type: 'MXL_32FT', make_model: 'Ashok Leyland 2820 (32 ft MXL)', body_type: 'CLOSED', gvw_kg: 28000 }
    ];
    let h = 0; for (let i = 0; i < clean.length; i++) h = (h * 31 + clean.charCodeAt(i)) >>> 0;
    const pick = catalog[h % catalog.length], spec = L.VEHICLE_SPECS[pick.truck_type];
    return {
      ok: true,
      vehicle: {
        reg_number: clean, truck_type: pick.truck_type, make_model: pick.make_model,
        body_type: pick.body_type, gvw_kg: pick.gvw_kg, max_weight_kg: spec.kg, max_volume_cbm: spec.cbm,
        rc_status: 'ACTIVE', fitness_upto: '2028-03-31', source: 'mock_vahan'
      }
    };
  },
  async collect({ amount }) { return { ok: true, ref: 'MOCK-IN-' + crypto.randomBytes(5).toString('hex'), amount }; },   // real: Razorpay / Cashfree
  async payout({ amount }) { return { ok: true, ref: 'MOCK-OUT-' + crypto.randomBytes(5).toString('hex'), amount }; },  // real: split settlement / payouts
  async whatsapp(phone, text) { log(`[WhatsApp mock] +91${phone}: ${text}`); }                                         // real: WhatsApp Business API
};
const live = new Proxy({ mode: 'live' }, { get: (t, k) => k === 'mode' ? 'live' : () => { throw new Error(`Live integration "${String(k)}" is not implemented. Edit src/adapters.js.`); } });
module.exports = process.env.INTEGRATIONS === 'live' ? live : mock;
