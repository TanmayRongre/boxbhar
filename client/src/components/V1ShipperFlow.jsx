import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ExternalLink, ShieldAlert, Truck } from 'lucide-react';

const GOODS_OPTIONS = [
  { value: 'fresh_produce', label: 'Fresh produce (fruits, vegetables)' },
  { value: 'grains_pulses', label: 'Grains and pulses (bagged)' },
  { value: 'packaged_food', label: 'Packaged food & FMCG' },
  { value: 'textiles', label: 'Textiles' },
  { value: 'machinery', label: 'Machinery & metal parts' },
  { value: 'construction', label: 'Construction material (cement, tiles)' },
  { value: 'chemicals', label: 'Chemicals / fertiliser / pesticides' },
];

// Reads the response safely: an empty body (API down / proxy error) must not surface
// as "JSON.parse: unexpected end of data".
const readJson = async (r) => {
  const text = await r.text();
  if (!text) throw new Error(r.ok ? 'The server sent an empty response.' : `The server is not reachable (HTTP ${r.status}). Is the API running?`);
  try { return JSON.parse(text); } catch { throw new Error('The server sent an invalid response.'); }
};

export default function V1ShipperFlow({ token, onLoginRequired }) {
  const [fromPincode, setFromPincode] = useState('416001');
  const [toPincode, setToPincode] = useState('411001');
  const [weightKg, setWeightKg] = useState('250');
  const [goodsType, setGoodsType] = useState('packaged_food');
  const [quote, setQuote] = useState(null);
  const [pickupAddress, setPickupAddress] = useState('MIDC Shiroli, Kolhapur');
  const [dropAddress, setDropAddress] = useState('Chakan Industrial Area, Pune');
  const [declaredValue, setDeclaredValue] = useState('25000');
  const [ewayBillNo, setEwayBillNo] = useState('');
  const [prohibitedConfirmed, setProhibitedConfirmed] = useState(false);
  const [order, setOrder] = useState(null);
  const [paid, setPaid] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const getQuote = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await fetch('/api/v1/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from_pincode: fromPincode, to_pincode: toPincode, weight_kg: Number(weightKg), goods_type: goodsType }),
      });
      const d = await readJson(r);
      if (!r.ok) throw new Error(d.error || 'Quote failed');
      setQuote(d);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const bookOrder = async (e) => {
    e.preventDefault();
    if (!token) {
      setErr('Please sign in with Phone OTP first to book.');
      onLoginRequired?.();
      return;
    }
    setErr('');
    setBusy(true);
    try {
      const r = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          pickup_address: pickupAddress,
          pickup_pincode: fromPincode,
          drop_address: dropAddress,
          drop_pincode: toPincode,
          goods_type: goodsType,
          weight_kg: Number(weightKg),
          declared_value: Number(declaredValue),
          eway_bill_no: ewayBillNo || undefined,
          prohibited_confirmed: prohibitedConfirmed,
        }),
      });
      const d = await readJson(r);
      if (!r.ok) throw new Error(d.error || 'Booking failed');
      setOrder(d);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const payOrder = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await fetch(`/api/v1/orders/${order.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ method: 'UPI' }),
      });
      const d = await readJson(r);
      if (!r.ok) throw new Error(d.error || 'Payment failed');
      setPaid(d);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] p-5 space-y-4 text-[var(--ink)]">
      <div className="flex items-center justify-between">
        <h3 className="font-h font-semibold text-[var(--ink)] flex items-center gap-2">
          <Truck className="w-4 h-4 text-[var(--info)]" /> Instant Door-to-Door Part-Load Quote (v1)
        </h3>
        <span className="text-xs text-[var(--muted)]">One order • One all-in price</span>
      </div>

      <form onSubmit={getQuote} className="grid sm:grid-cols-5 gap-2">
        <input className="bb-input num" placeholder="From pincode" value={fromPincode} onChange={(e) => setFromPincode(e.target.value)} />
        <input className="bb-input num" placeholder="To pincode" value={toPincode} onChange={(e) => setToPincode(e.target.value)} />
        <input className="bb-input num" type="number" placeholder="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
        <select className="bb-select" value={goodsType} onChange={(e) => setGoodsType(e.target.value)}>
          {GOODS_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
        <button disabled={busy} className="px-4 py-2 rounded-[var(--r)] bg-[var(--signal)] hover:bg-[var(--signal-2)] disabled:opacity-50 text-[var(--on-signal)] font-semibold text-sm flex items-center justify-center gap-1 cursor-pointer">
          {busy ? 'Getting price…' : 'Get price'} <ArrowRight className={`w-4 h-4 ${busy ? 'opacity-50' : ''}`} />
        </button>
      </form>

      {err && <div className="text-xs text-[var(--alarm)] bg-[var(--alarm-wash)] border border-[var(--alarm)]/40 p-2.5 rounded-[var(--r)]">{err}</div>}

      {quote && !order && (
        <form onSubmit={bookOrder} className="p-4 rounded-[var(--r)] bg-[var(--paper-2)] border border-[var(--line)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-2xl font-h font-bold text-[var(--ink)]">₹{quote.price.toLocaleString('en-IN')} <span className="text-xs font-normal text-[var(--muted)]">all-in</span></div>
              <div className="text-xs text-[var(--jade)]">ETA: {quote.etaRange} • Includes pickup, line-haul & delivery</div>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <input className="bb-input" placeholder="Pickup address" value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} required />
            <input className="bb-input" placeholder="Drop address" value={dropAddress} onChange={(e) => setDropAddress(e.target.value)} required />
            <input className="bb-input" type="number" placeholder="Declared value (₹)" value={declaredValue} onChange={(e) => setDeclaredValue(e.target.value)} />
            {Number(declaredValue) > 50000 && (
              <input className="bb-input" style={{ borderColor: "var(--amber)" }} placeholder="E-way bill number (required > ₹50k)" value={ewayBillNo} onChange={(e) => setEwayBillNo(e.target.value)} required />
            )}
          </div>
          <label className="flex items-start gap-2 text-xs text-[var(--ink-2)] cursor-pointer">
            <input type="checkbox" checked={prohibitedConfirmed} onChange={(e) => setProhibitedConfirmed(e.target.checked)} className="mt-0.5" />
            <span className="flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5 text-[var(--amber)]" /> I confirm this shipment contains no prohibited items (hazardous, illegal, cash, or high-value jewellery).</span>
          </label>
          <button disabled={busy} className="px-4 py-2 rounded-[var(--r)] bg-[var(--jade)] hover:bg-[var(--jade)] text-[var(--on-jade)] font-semibold text-sm">
            {token ? 'Confirm & Proceed to Payment' : 'Sign in to book'}
          </button>
        </form>
      )}

      {order && !paid && (
        <div className="p-4 rounded-[var(--r)] bg-[var(--paper-2)] border border-[var(--info)]/40 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-h font-semibold text-[var(--ink)]">Order {order.id} created</div>
            <div className="text-xs text-[var(--muted)]">Booking is confirmed after full payment in v1 (UPI / Card / Netbanking)</div>
          </div>
          <button onClick={payOrder} disabled={busy} className="px-4 py-2 rounded-[var(--r)] bg-[var(--signal)] hover:bg-[var(--signal-2)] text-[var(--on-signal)] font-semibold text-sm">
            Pay ₹{order.price.toLocaleString('en-IN')} Now
          </button>
        </div>
      )}

      {paid && (
        <div className="p-4 rounded-[var(--r)] bg-[var(--jade-wash)] border border-[var(--jade)]/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[var(--jade)] text-sm">
            <CheckCircle2 className="w-5 h-5" />
            <span>Booking confirmed! Invoice: <b className="font-mono">{paid.invoiceNo}</b></span>
          </div>
          <Link to={`/track/${order.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--info)] hover:underline">
            Open Public Tracking Link <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
