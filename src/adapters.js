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
  async collect({ amount }) { return { ok: true, ref: 'MOCK-IN-' + crypto.randomBytes(5).toString('hex'), amount }; },   // real: Razorpay / Cashfree
  async payout({ amount }) { return { ok: true, ref: 'MOCK-OUT-' + crypto.randomBytes(5).toString('hex'), amount }; },  // real: split settlement / payouts
  async whatsapp(phone, text) { log(`[WhatsApp mock] +91${phone}: ${text}`); }                                         // real: WhatsApp Business API
};
const live = new Proxy({ mode: 'live' }, { get: (t, k) => k === 'mode' ? 'live' : () => { throw new Error(`Live integration "${String(k)}" is not implemented. Edit src/adapters.js.`); } });
module.exports = process.env.INTEGRATIONS === 'live' ? live : mock;
