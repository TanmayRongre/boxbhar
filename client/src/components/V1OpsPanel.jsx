import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, DollarSign, MapPin, RefreshCw, Users } from 'lucide-react';
import { Skeleton, SkeletonList } from './AppShared';

export default function V1OpsPanel({ token }) {
  const [tab, setTab] = useState('board');
  const [board, setBoard] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [rateCards, setRateCards] = useState([]);
  const [partners, setPartners] = useState([]);
  const [finance, setFinance] = useState({ orders: [], dueLegs: [], payouts: [] });
  const [newHub, setNewHub] = useState({ name: '', city: '', hours: '06:00-22:00' });
  const [rcEdit, setRcEdit] = useState(null);
  const [match, setMatch] = useState(null);
  const [confirmPayouts, setConfirmPayouts] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // Never swallow failures into empty arrays: show them.
  const getJson = async (url, fallback) => {
    const r = await fetch(url, { headers });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setErr(`${url} failed (${r.status}): ${d.error || 'Unknown error'}${d.detail ? ` - ${d.detail}` : ''}`);
      return fallback;
    }
    return r.json();
  };

  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(`${url} failed (${r.status}): ${d.error || 'Unknown error'}${d.detail ? ` - ${d.detail}` : ''}`); return null; }
    return d;
  };

  const loadAll = async () => {
    if (!token) return;
    setErr('');
    setLoading(true);
    try {
      const [b, h, rc, p, f] = await Promise.all([
        getJson('/api/v1/ops/board', []),
        getJson('/api/v1/ops/hubs', []),
        getJson('/api/v1/ops/rate-cards', []),
        getJson('/api/v1/ops/partners', []),
        getJson('/api/v1/ops/finance', { orders: [], dueLegs: [], payouts: [] }),
      ]);
      setBoard(b);
      setHubs(h);
      setRateCards(rc);
      setPartners(p);
      setFinance(f);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, [token]);

  const openMatch = async (orderId, legId = null, mode = 'assign') => {
    const d = await getJson(`/api/v1/ops/match/${orderId}`, null);
    if (d) setMatch({ orderId, legId, mode, candidates: d.candidates || [] });
  };

  const assignLeg = async (legId, partner) => {
    if (!partner) return setMsg('Pick a partner first');
    setBusy(true);
    try {
      const d = match.mode === 'reassign'
        ? await post(`/api/v1/ops/legs/${legId}/reassign`, { partnerId: partner.id })
        : await post(`/api/v1/ops/orders/${match.orderId}/assign`, { legId, partnerId: partner.id });
      if (!d) return;
      setMsg(`${match.mode === 'reassign' ? 'Reassigned' : 'Assigned'} leg ${legId} to ${partner.name || partner.phone}`);
      setMatch(null);
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const runPayouts = async () => {
    setConfirmPayouts(false);
    const d = await post('/api/v1/ops/payouts/run');
    if (!d) return;
    setMsg(`Payout run complete: ${d.payoutsCreated?.length || 0} payout(s), ${d.skippedLegs ?? 0} leg(s) already paid`);
    loadAll();
  };

  const toggleBlock = async (p) => {
    await post(`/api/v1/ops/partners/${p.id}/kyc`, { blocked: !p.blocked, kycStatus: 'VERIFIED' });
    loadAll();
  };

  const saveRateCard = async (e) => {
    e.preventDefault();
    const { __new, ...payload } = rcEdit;
    if (__new) delete payload.id;
    const d = await post('/api/v1/ops/rate-cards', payload);
    if (d) { setMsg(__new ? 'Rate card created' : 'Rate card updated'); setRcEdit(null); loadAll(); }
  };

  return (
    <div className="rounded-[var(--r)] bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-h font-bold text-lg text-[var(--ink)]">Ops Control Tower (v1)</h3>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            ['board', 'Live Board'],
            ['pricing', 'Pricing Console'],
            ['partners', 'Partners & KYC'],
            ['hubs', 'Hubs'],
            ['finance', 'Finance'],
          ].map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-[var(--r)] font-semibold ${tab === k ? 'bg-[var(--signal)] text-[var(--on-signal)]' : 'bg-[var(--surface-2)] text-[var(--ink-2)]'}`}
            >
              {label}
            </button>
          ))}
          <button onClick={loadAll} disabled={loading} className="p-1.5 rounded-[var(--r)] bg-[var(--surface-2)] text-[var(--ink-2)] disabled:opacity-50" title="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {err && (
        <div className="text-xs bg-[var(--alarm-wash)] border border-[var(--alarm)]/40 text-[var(--alarm)] px-3 py-2 rounded-[var(--r)] flex justify-between gap-2">
          <span>{err}</span>
          <button onClick={() => setErr('')} className="font-bold">×</button>
        </div>
      )}
      {msg && <div className="text-xs bg-[var(--jade-wash)] border border-[var(--jade)]/40 text-[var(--jade)] px-3 py-2 rounded-[var(--r)]">{msg}</div>}

      {tab === 'board' && (
        <div className="space-y-3">
          {loading ? (
            <SkeletonList rows={2} lines={2} />
          ) : board.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No v1 orders yet.</p>
          ) : (
            board.map((o) => (
              <div key={o.id} className={`p-4 rounded-[var(--r)] border ${o.status === 'EXCEPTION' ? 'bg-[var(--alarm-wash)] border-[var(--alarm)]/40' : 'bg-[var(--surface)] border-[var(--line)]'} space-y-2`}>
                <div className="flex items-center justify-between">
                  <div className="font-h font-semibold text-[var(--ink)] flex items-center gap-2">
                    {o.status === 'EXCEPTION' && <AlertTriangle className="w-4 h-4 text-[var(--alarm)]" />}
                    {o.id} • {o.corridor} • ₹{o.price}
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface-2)] text-[var(--info)]">{o.status}</span>
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  {(o.legs || []).map((l) => (
                    <div key={l.id} className="p-2.5 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] text-xs flex items-center justify-between">
                      <div>
                        <div className="font-semibold capitalize">{l.type.replace('_', ' ')}</div>
                        <div className="text-[var(--muted)]">{l.status}</div>
                      </div>
                      {l.status === 'UNASSIGNED' && (
                        <button onClick={() => openMatch(o.id, l.id, 'assign')} className="px-2 py-1 rounded bg-[var(--signal)] text-[var(--on-signal)] font-semibold">
                          Match partner
                        </button>
                      )}
                      {l.status === 'EXCEPTION' && (
                        <button onClick={() => openMatch(o.id, l.id, 'reassign')} className="px-2 py-1 rounded bg-[var(--amber)] text-[var(--on-amber)] font-semibold">
                          Match partner
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'pricing' && (
        <div className="space-y-2 text-xs">
          {loading && <SkeletonList rows={3} lines={1} />}
          <div className="flex justify-end">
            <button onClick={() => setRcEdit({ __new: true, corridor: '', leg_type: 'line_haul', vehicle_type: '', base_charge: 0, per_km: 0, per_kg: 0, min_charge: 0, margin_pct: 15, benchmark_price: 0 })}
              className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] font-semibold">+ New rate card</button>
          </div>
          {rateCards.map((rc) => (
            <div key={rc.id} className="p-3 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <b className="text-[var(--ink)]">{rc.corridor}</b> • {rc.leg_type} ({rc.vehicle_type})
              </div>
              <div className="flex items-center gap-3 text-[var(--ink-2)]">
                <span>Base ₹{rc.base_charge} | ₹{rc.per_km}/km | Margin {rc.margin_pct}% | Benchmark ₹{rc.benchmark_price}</span>
                <button onClick={() => setRcEdit({ ...rc })} className="px-2 py-1 rounded bg-[var(--surface-2)] text-[var(--info)] font-semibold">Edit</button>
              </div>
            </div>
          ))}
          {rcEdit && (
            <form onSubmit={saveRateCard} className="p-3 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--info)]/40 space-y-2">
              <div className="font-semibold text-[var(--ink)]">{rcEdit.corridor} • {rcEdit.leg_type} ({rcEdit.id})</div>
              {rcEdit.__new && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[['corridor', 'Corridor (e.g. Pune-Nashik)'], ['vehicle_type', 'Vehicle type']].map(([k, ph]) => (
                    <label key={k} className="space-y-1">
                      <span className="text-[var(--muted)] uppercase">{k.replace('_', ' ')}</span>
                      <input className="bb-input"
                        placeholder={ph} value={rcEdit[k] || ''} onChange={(e) => setRcEdit({ ...rcEdit, [k]: e.target.value })} required />
                    </label>
                  ))}
                  <label className="space-y-1">
                    <span className="text-[var(--muted)] uppercase">leg type</span>
                    <select className="bb-select"
                      value={rcEdit.leg_type || 'line_haul'} onChange={(e) => setRcEdit({ ...rcEdit, leg_type: e.target.value })}>
                      {['first_mile', 'line_haul', 'last_mile'].map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </label>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {['base_charge', 'per_km', 'per_kg', 'min_charge', 'margin_pct', 'benchmark_price'].map((k) => (
                  <label key={k} className="space-y-1">
                    <span className="text-[var(--muted)] uppercase">{k.replace('_', ' ')}</span>
                    <input type="number" step="any" className="bb-input"
                      value={rcEdit[k] ?? 0} onChange={(e) => setRcEdit({ ...rcEdit, [k]: e.target.value })} />
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <button className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] font-semibold">{rcEdit.__new ? 'Create rate card' : 'Save rate card'}</button>
                <button type="button" onClick={() => setRcEdit(null)} className="px-3 py-1.5 rounded bg-[var(--surface-2)] text-[var(--ink-2)] font-semibold">Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === 'partners' && (
        <div className="space-y-2 text-xs">
          {loading && <SkeletonList rows={3} lines={1} />}
          {partners.map((p) => (
            <div key={p.id} className="p-3 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--info)]" />
                <span><b>{p.name || p.phone}</b> ({p.role}) • KYC: {p.kyc_status || 'PENDING'}</span>
              </div>
              <button onClick={() => toggleBlock(p)} className={`px-2.5 py-1 rounded font-semibold ${p.blocked ? 'bg-[var(--jade)] text-[var(--on-jade)]' : 'bg-[var(--alarm)] text-[var(--on-jade)]'}`}>
                {p.blocked ? 'Unblock' : 'Block'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'hubs' && (
        <div className="space-y-3 text-xs">
          <form onSubmit={async (e) => {
            e.preventDefault();
            const d = await post('/api/v1/ops/hubs', newHub);
            if (!d) return;
            setNewHub({ name: '', city: '', hours: '06:00-22:00' });
            setMsg('Hub created');
            loadAll();
          }} className="flex flex-wrap gap-2">
            <input className="bb-input" placeholder="Hub name" value={newHub.name} onChange={(e) => setNewHub({ ...newHub, name: e.target.value })} required />
            <input className="bb-input" placeholder="City" value={newHub.city} onChange={(e) => setNewHub({ ...newHub, city: e.target.value })} required />
            <input className="bb-input" placeholder="Hours" value={newHub.hours} onChange={(e) => setNewHub({ ...newHub, hours: e.target.value })} />
            <button className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] font-semibold">Add Hub</button>
          </form>
          <div className="grid sm:grid-cols-2 gap-2">
            {loading && <SkeletonList rows={2} lines={1} className="sm:col-span-2" />}
            {hubs.map((h) => (
              <div key={h.id} className="p-3 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[var(--jade)] shrink-0" />
                <div>
                  <div className="font-semibold text-[var(--ink)]">{h.name} ({h.city})</div>
                  <div className="text-[var(--muted)]">Hours: {h.hours} • ({h.lat}, {h.lng})</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'finance' && (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span>
              Paid Orders: <b>{loading ? <Skeleton className="inline-block h-3 w-6 align-middle" /> : finance.orders.length}</b>
              {' '}• Eligible Legs for Payout: <b>{loading ? <Skeleton className="inline-block h-3 w-6 align-middle" /> : finance.dueLegs.length}</b>
            </span>
            <button onClick={() => setConfirmPayouts(true)} className="px-3 py-1.5 rounded-[var(--r)] bg-[var(--jade)] text-[var(--on-jade)] font-semibold flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5" /> Run Weekly Payouts
            </button>
          </div>
          {loading && <SkeletonList rows={2} lines={1} />}
          {finance.payouts.map((pay) => (
            <div key={pay.id} className="p-2.5 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] flex items-center justify-between">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-[var(--jade)]" /> {pay.id} • Partner #{pay.partner_id}</span>
              <span className="font-semibold text-[var(--jade)]">₹{pay.amount} ({pay.status})</span>
            </div>
          ))}
        </div>
      )}
      {match && (
        <div className="p-3 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--info)]/40 space-y-2 text-xs">
          <div className="flex justify-between items-center">
            <span className="font-semibold text-[var(--ink)]">Choose a partner for {match.orderId}{match.legId ? ` · leg ${match.legId}` : ''}</span>
            <button onClick={() => setMatch(null)} className="px-2 py-1 rounded bg-[var(--surface-2)] text-[var(--ink-2)] font-semibold">Close</button>
          </div>
          {match.candidates.length === 0 ? (
            <p className="text-[var(--muted)]">No available partners.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {match.candidates.map((c) => (
                <div key={c.partnerId} className="p-2.5 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[var(--ink)]">{c.name} ({c.role})</div>
                    <div className="text-[var(--muted)]">{c.phone} · {c.detourKm} km away · {c.compatibility.level}</div>
                  </div>
                  <button onClick={() => assignLeg(match.legId, c)} className="px-2 py-1 rounded bg-[var(--signal)] text-[var(--on-signal)] font-semibold">Assign</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {confirmPayouts && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line-2)] rounded-[var(--r)] p-5 space-y-3 text-sm">
            <h4 className="font-bold text-[var(--ink)]">Run weekly payouts?</h4>
            <p className="text-[var(--ink-2)] text-xs">This creates payout records for every completed, verified leg that has not been paid yet. Already-paid legs are skipped, so it is safe to re-run.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmPayouts(false)} className="px-3 py-1.5 rounded bg-[var(--surface-2)] text-[var(--ink-2)] font-semibold">Cancel</button>
              <button onClick={runPayouts} className="px-3 py-1.5 rounded bg-[var(--jade)] text-[var(--on-jade)] font-semibold">Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
