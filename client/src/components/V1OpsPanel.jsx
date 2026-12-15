import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, DollarSign, MapPin, RefreshCw, Users } from 'lucide-react';

export default function V1OpsPanel({ token }) {
  const [tab, setTab] = useState('board');
  const [board, setBoard] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [rateCards, setRateCards] = useState([]);
  const [partners, setPartners] = useState([]);
  const [finance, setFinance] = useState({ orders: [], dueLegs: [], payouts: [] });
  const [newHub, setNewHub] = useState({ name: '', city: '', hours: '06:00-22:00' });
  const [msg, setMsg] = useState('');

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const loadAll = async () => {
    if (!token) return;
    const [b, h, rc, p, f] = await Promise.all([
      fetch('/api/v1/ops/board', { headers }).then((r) => (r.ok ? r.json() : [])),
      fetch('/api/v1/ops/hubs', { headers }).then((r) => (r.ok ? r.json() : [])),
      fetch('/api/v1/ops/rate-cards', { headers }).then((r) => (r.ok ? r.json() : [])),
      fetch('/api/v1/ops/partners', { headers }).then((r) => (r.ok ? r.json() : [])),
      fetch('/api/v1/ops/finance', { headers }).then((r) => (r.ok ? r.json() : { orders: [], dueLegs: [], payouts: [] })),
    ]);
    setBoard(b);
    setHubs(h);
    setRateCards(rc);
    setPartners(p);
    setFinance(f);
  };

  useEffect(() => { loadAll(); }, [token]);

  const assignLeg = async (orderId, legId) => {
    const partner = partners[0];
    if (!partner) return setMsg('No verified partners available');
    await fetch(`/api/v1/ops/orders/${orderId}/assign`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ legId, partnerId: partner.id }),
    });
    setMsg(`Assigned leg ${legId} to ${partner.name || partner.phone}`);
    loadAll();
  };

  const runPayouts = async () => {
    const r = await fetch('/api/v1/ops/payouts/run', { method: 'POST', headers });
    const d = await r.json();
    setMsg(`Weekly payout run complete: ${d.payoutsCreated?.length || 0} payout(s)`);
    loadAll();
  };

  const toggleBlock = async (p) => {
    await fetch(`/api/v1/ops/partners/${p.id}/kyc`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ blocked: !p.blocked, kycStatus: 'VERIFIED' }),
    });
    loadAll();
  };

  return (
    <div className="rounded-2xl bg-slate-900 text-slate-100 border border-slate-800 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-lg">Ops Control Tower (v1)</h3>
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
              className={`px-3 py-1.5 rounded-lg font-semibold ${tab === k ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
            >
              {label}
            </button>
          ))}
          <button onClick={loadAll} className="p-1.5 rounded-lg bg-slate-800 text-slate-300" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {msg && <div className="text-xs bg-emerald-950/50 border border-emerald-700/50 text-emerald-300 px-3 py-2 rounded-lg">{msg}</div>}

      {tab === 'board' && (
        <div className="space-y-3">
          {board.length === 0 ? (
            <p className="text-sm text-slate-400">No v1 orders yet.</p>
          ) : (
            board.map((o) => (
              <div key={o.id} className={`p-4 rounded-xl border ${o.status === 'EXCEPTION' ? 'bg-rose-950/30 border-rose-700' : 'bg-slate-950 border-slate-800'} space-y-2`}>
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-white flex items-center gap-2">
                    {o.status === 'EXCEPTION' && <AlertTriangle className="w-4 h-4 text-rose-400" />}
                    {o.id} • {o.corridor} • ₹{o.price}
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-sky-300">{o.status}</span>
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  {(o.legs || []).map((l) => (
                    <div key={l.id} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs flex items-center justify-between">
                      <div>
                        <div className="font-semibold capitalize">{l.type.replace('_', ' ')}</div>
                        <div className="text-slate-400">{l.status}</div>
                      </div>
                      {l.status === 'UNASSIGNED' && (
                        <button onClick={() => assignLeg(o.id, l.id)} className="px-2 py-1 rounded bg-sky-500 text-slate-950 font-semibold">
                          1-Click Assign
                        </button>
                      )}
                      {l.status === 'EXCEPTION' && (
                        <button onClick={async () => {
                          const partner = partners[0];
                          if (!partner) return setMsg('No partners available');
                          await fetch(`/api/v1/ops/legs/${l.id}/reassign`, { method: 'POST', headers, body: JSON.stringify({ partnerId: partner.id }) });
                          setMsg(`Reassigned leg ${l.id}`);
                          loadAll();
                        }} className="px-2 py-1 rounded bg-amber-500 text-slate-950 font-semibold">
                          Reassign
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
          {rateCards.map((rc) => (
            <div key={rc.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <b className="text-white">{rc.corridor}</b> • {rc.leg_type} ({rc.vehicle_type})
              </div>
              <div className="text-slate-300">
                Base ₹{rc.base_charge} | ₹{rc.per_km}/km | Margin {rc.margin_pct}% | Benchmark ₹{rc.benchmark_price}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'partners' && (
        <div className="space-y-2 text-xs">
          {partners.map((p) => (
            <div key={p.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                <span><b>{p.name || p.phone}</b> ({p.role}) • KYC: {p.kyc_status || 'PENDING'}</span>
              </div>
              <button onClick={() => toggleBlock(p)} className={`px-2.5 py-1 rounded font-semibold ${p.blocked ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'}`}>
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
            await fetch('/api/v1/ops/hubs', { method: 'POST', headers, body: JSON.stringify(newHub) });
            setNewHub({ name: '', city: '', hours: '06:00-22:00' });
            setMsg('Hub created');
            loadAll();
          }} className="flex flex-wrap gap-2">
            <input className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800" placeholder="Hub name" value={newHub.name} onChange={(e) => setNewHub({ ...newHub, name: e.target.value })} required />
            <input className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800" placeholder="City" value={newHub.city} onChange={(e) => setNewHub({ ...newHub, city: e.target.value })} required />
            <input className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800" placeholder="Hours" value={newHub.hours} onChange={(e) => setNewHub({ ...newHub, hours: e.target.value })} />
            <button className="px-3 py-1.5 rounded bg-sky-500 text-slate-950 font-semibold">Add Hub</button>
          </form>
          <div className="grid sm:grid-cols-2 gap-2">
            {hubs.map((h) => (
              <div key={h.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">{h.name} ({h.city})</div>
                  <div className="text-slate-400">Hours: {h.hours} • ({h.lat}, {h.lng})</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'finance' && (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span>Paid Orders: <b>{finance.orders.length}</b> • Eligible Legs for Payout: <b>{finance.dueLegs.length}</b></span>
            <button onClick={runPayouts} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5" /> Run Weekly Payouts
            </button>
          </div>
          {finance.payouts.map((pay) => (
            <div key={pay.id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {pay.id} • Partner #{pay.partner_id}</span>
              <span className="font-semibold text-emerald-400">₹{pay.amount} ({pay.status})</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
