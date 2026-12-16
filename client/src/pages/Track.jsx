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
    window.open(`https://wa.me/?text=${encodeURIComponent(`Track your BoxBhar shipment (${id}): ${url}`)}`, '_blank');
  };

  if (err) {
    return (
      <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)] flex flex-col items-center justify-center p-6">
        <Logo />
        <p className="mt-4 text-[var(--alarm)]">{err}</p>
        <Link to="/" className="mt-4 text-sm text-[var(--signal)] underline">Back to Home</Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)] flex flex-col items-center justify-center gap-3" role="status" aria-label="Loading shipment tracking">
        <div className="bb-skel h-4 w-48" />
        <div className="bb-skel h-3 w-32" />
        <span className="sr-only">Loading shipment tracking...</span>
      </div>
    );
  }

  const currentIdx = Math.max(0, STEPS.findIndex((s) => s.key === data.status));

  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)] p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-[var(--ink)]"><Logo /></Link>
          <button
            onClick={shareWhatsApp}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--r)] bg-[var(--jade)] hover:opacity-90 text-[var(--on-jade)] text-xs font-semibold cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" /> Share on WhatsApp
          </button>
        </div>

        <div className="rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-wider text-[var(--muted)]">Shipment ID</p>
              <h1 className="text-xl font-h font-bold text-[var(--ink)]">{data.id}</h1>
            </div>
            <span className="px-3 py-1 rounded-[var(--r)] text-xs font-semibold bg-[var(--info-wash)] text-[var(--info)] border border-[var(--info)]/40">
              {data.status.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-sm pt-2 border-t border-[var(--line)]">
            <div><span className="text-[var(--muted)]">Corridor:</span> {data.corridor}</div>
            <div><span className="text-[var(--muted)]">ETA:</span> {data.eta_range || '2 to 3 days'}</div>
            <div><span className="text-[var(--muted)]">Weight:</span> {data.weight_kg} kg ({data.goods_type})</div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs text-[var(--ink-2)] bg-[var(--paper-2)] p-3 rounded-[var(--r)]">
            <div className="flex items-start gap-2"><MapPin className="w-4 h-4 text-[var(--jade)] shrink-0 mt-0.5" /> <span><b>Pickup:</b> {data.pickup_address}</span></div>
            <div className="flex items-start gap-2"><MapPin className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5" /> <span><b>Drop:</b> {data.drop_address}</span></div>
          </div>
        </div>

        <div className="rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] p-6">
          <h2 className="text-sm font-h font-semibold uppercase tracking-wider text-[var(--muted)] mb-4">Milestone Timeline</h2>
          <div className="space-y-3">
            {STEPS.map((step, i) => {
              const done = i <= currentIdx;
              return (
                <div key={step.key} className="flex items-center gap-3">
                  {done ? (
                    <CheckCircle2 className="w-5 h-5 text-[var(--jade)] shrink-0" />
                  ) : (
                    <Clock className="w-5 h-5 text-[var(--muted)] shrink-0" />
                  )}
                  <span className={done ? 'text-[var(--ink)] font-medium text-sm' : 'text-[var(--muted)] text-sm'}>
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] p-6">
          <h2 className="text-sm font-h font-semibold uppercase tracking-wider text-[var(--muted)] mb-4">Legs & Handover Evidence</h2>
          <div className="space-y-3">
            {(data.legs || []).map((leg) => (
              <div key={leg.id} className="p-3 rounded-[var(--r)] bg-[var(--paper-2)] border border-[var(--line)] flex items-center justify-between text-sm">
                <div className="flex items-center gap-3">
                  {leg.type === 'line_haul' ? <Truck className="w-4 h-4 text-[var(--info)]" /> : <Package className="w-4 h-4 text-[var(--amber)]" />}
                  <div>
                    <div className="font-medium text-[var(--ink)] capitalize">{leg.type.replace('_', ' ')}</div>
                    <div className="text-xs text-[var(--muted)]">{leg.from_label} → {leg.to_label}</div>
                  </div>
                </div>
                <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface-2)] text-[var(--ink-2)]">{leg.status}</span>
              </div>
            ))}
          </div>
          {data.invoice_no && (
            <div className="mt-4 pt-4 border-t border-[var(--line)] flex items-center gap-2 text-xs text-[var(--ink-2)]">
              <FileText className="w-4 h-4 text-[var(--info)]" /> GST Invoice: <span className="font-mono text-[var(--ink)]">{data.invoice_no}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
