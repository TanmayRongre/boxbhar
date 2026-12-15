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

export default function V1ShipperFlow({ token }) {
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
        body: JSON.stringify({ fromPincode, toPincode, weightKg: Number(weightKg), goodsType }),
      });
      const d = await r.json();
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
      return;
    }
    setErr('');
    setBusy(true);
    try {
      const r = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          pickupAddress,
          pickupPincode: fromPincode,
          dropAddress,
          dropPincode: toPincode,
          goodsType,
          weightKg: Number(weightKg),
          declaredValue: Number(declaredValue),
          ewayBillNo: ewayBillNo || undefined,
          prohibitedConfirmed,
          price: quote?.price,
        }),
      });
      const d = await r.json();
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
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Payment failed');
      setPaid(d);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-4 text-slate-100">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-white flex items-center gap-2">
          <Truck className="w-4 h-4 text-sky-400" /> Instant Door-to-Door Part-Load Quote (v1)
        </h3>
        <span className="text-xs text-slate-400">One order • One all-in price</span>
      </div>

      <form onSubmit={getQuote} className="grid sm:grid-cols-5 gap-2">
        <input className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm" placeholder="From Pincode" value={fromPincode} onChange={(e) => setFromPincode(e.target.value)} />
        <input className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm" placeholder="To Pincode" value={toPincode} onChange={(e) => setToPincode(e.target.value)} />
        <input className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm" type="number" placeholder="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
        <select className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm" value={goodsType} onChange={(e) => setGoodsType(e.target.value)}>
          {GOODS_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
        <button disabled={busy} className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-1">
          Get price <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      {err && <div className="text-xs text-rose-400 bg-rose-950/40 border border-rose-800/50 p-2.5 rounded-lg">{err}</div>}

      {quote && !order && (
        <form onSubmit={bookOrder} className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-2xl font-bold text-white">₹{quote.price.toLocaleString('en-IN')} <span className="text-xs font-normal text-slate-400">all-in</span></div>
              <div className="text-xs text-emerald-400">ETA: {quote.etaRange} • Includes pickup, line-haul & delivery</div>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <input className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm" placeholder="Pickup address" value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} required />
            <input className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm" placeholder="Drop address" value={dropAddress} onChange={(e) => setDropAddress(e.target.value)} required />
            <input className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm" type="number" placeholder="Declared value (₹)" value={declaredValue} onChange={(e) => setDeclaredValue(e.target.value)} />
            {Number(declaredValue) > 50000 && (
              <input className="px-3 py-2 rounded-lg bg-slate-900 border border-amber-600/60 text-sm" placeholder="E-way bill number (required > ₹50k)" value={ewayBillNo} onChange={(e) => setEwayBillNo(e.target.value)} required />
            )}
          </div>
          <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" checked={prohibitedConfirmed} onChange={(e) => setProhibitedConfirmed(e.target.checked)} className="mt-0.5" />
            <span className="flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5 text-amber-400" /> I confirm this shipment contains no prohibited items (hazardous, illegal, cash, or high-value jewellery).</span>
          </label>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm">
            Confirm & Proceed to Payment
          </button>
        </form>
      )}

      {order && !paid && (
        <div className="p-4 rounded-xl bg-slate-950/80 border border-sky-800/60 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-white">Order {order.id} created</div>
            <div className="text-xs text-slate-400">Booking is confirmed after full payment in v1 (UPI / Card / Netbanking)</div>
          </div>
          <button onClick={payOrder} disabled={busy} className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm">
            Pay ₹{order.price.toLocaleString('en-IN')} Now
          </button>
        </div>
      )}

      {paid && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-700/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-emerald-300 text-sm">
            <CheckCircle2 className="w-5 h-5" />
            <span>Booking confirmed! Invoice: <b className="font-mono">{paid.invoiceNo}</b></span>
          </div>
          <Link to={`/track/${order.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:underline">
            Open Public Tracking Link <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
