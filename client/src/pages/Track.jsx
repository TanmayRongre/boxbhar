import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CheckCircle2, Clock, MapPin, Package, Truck, FileText, Share2 } from 'lucide-react';
import Logo from '../components/Logo';

const STEPS = [
  { key: 'BOOKED', label: 'Booked & Paid' },
  { key: 'ASSIGNED', label: 'Legs Assigned' },
  { key: 'PICKUP_IN_PROGRESS', label: 'Pickup in Progress' },
  { key: 'AT_ORIGIN_HUB', label: 'At Origin Hub' },
  { key: 'IN_TRANSIT', label: 'Line Haul Transit' },
  { key: 'AT_DROP_HUB', label: 'At Drop Hub' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered (POD)' },
];

export default function Track() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch(`/api/v1/track/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Order not found'))))
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [id]);

  const shareWhatsApp = () => {
    const url = window.location.href;
    window.open(`https://wa.me/?text=${encodeURIComponent(`Track your BoxBahar shipment (${id}): ${url}`)}`, '_blank');
  };

  if (err) {
    return (
      <div className="min-h-screen bg-[#070B14] text-white flex flex-col items-center justify-center p-6">
        <Logo />
        <p className="mt-4 text-rose-400">{err}</p>
        <Link to="/" className="mt-4 text-sm text-sky-400 underline">Back to Home</Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#070B14] text-white flex items-center justify-center">
        Loading shipment tracking...
      </div>
    );
  }

  const currentIdx = Math.max(0, STEPS.findIndex((s) => s.key === data.status));

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2"><Logo /></Link>
          <button
            onClick={shareWhatsApp}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" /> Share on WhatsApp
          </button>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400">Shipment ID</p>
              <h1 className="text-xl font-bold text-white">{data.id}</h1>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-sky-500/20 text-sky-300 border border-sky-500/30">
              {data.status.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-sm pt-2 border-t border-slate-800">
            <div><span className="text-slate-400">Corridor:</span> {data.corridor}</div>
            <div><span className="text-slate-400">ETA:</span> {data.eta_range || '2 to 3 days'}</div>
            <div><span className="text-slate-400">Weight:</span> {data.weight_kg} kg ({data.goods_type})</div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs text-slate-300 bg-slate-950/60 p-3 rounded-xl">
            <div className="flex items-start gap-2"><MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" /> <span><b>Pickup:</b> {data.pickup_address}</span></div>
            <div className="flex items-start gap-2"><MapPin className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" /> <span><b>Drop:</b> {data.drop_address}</span></div>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-4">Milestone Timeline</h2>
          <div className="space-y-3">
            {STEPS.map((step, i) => {
              const done = i <= currentIdx;
              return (
                <div key={step.key} className="flex items-center gap-3">
                  {done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  ) : (
                    <Clock className="w-5 h-5 text-slate-600 shrink-0" />
                  )}
                  <span className={done ? 'text-white font-medium text-sm' : 'text-slate-500 text-sm'}>
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-4">Legs & Handover Evidence</h2>
          <div className="space-y-3">
            {(data.legs || []).map((leg) => (
              <div key={leg.id} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-sm">
                <div className="flex items-center gap-3">
                  {leg.type === 'line_haul' ? <Truck className="w-4 h-4 text-sky-400" /> : <Package className="w-4 h-4 text-amber-400" />}
                  <div>
                    <div className="font-medium text-white capitalize">{leg.type.replace('_', ' ')}</div>
                    <div className="text-xs text-slate-400">{leg.from_label} → {leg.to_label}</div>
                  </div>
                </div>
                <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{leg.status}</span>
              </div>
            ))}
          </div>
          {data.invoice_no && (
            <div className="mt-4 pt-4 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-300">
              <FileText className="w-4 h-4 text-sky-400" /> GST Invoice: <span className="font-mono text-white">{data.invoice_no}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
