import React, { useEffect, useState } from 'react';
import { CheckCircle2, Globe, MapPin, Navigation, AlertTriangle, IndianRupee } from 'lucide-react';

const LANG_LABELS = {
  en: { title: 'Today’s Jobs (v1)', accept: 'Accept Job', decline: 'Decline', earnings: 'Earnings', gps: 'Send GPS Ping' },
  hi: { title: 'आज के काम (v1)', accept: 'काम स्वीकार करें', decline: 'अस्वीकार करें', earnings: 'कमाई', gps: 'GPS लोकेशन भेजें' },
  mr: { title: 'आजची कामे (v1)', accept: 'काम स्वीकारा', decline: 'नाकारा', earnings: 'कमाई', gps: 'GPS लोकेशन पाठवा' },
};

const NEXT_STEP = {
  ACCEPTED: 'REACHED_PICKUP',
  REACHED_PICKUP: 'LOADED',
  LOADED: 'DEPARTED',
  DEPARTED: 'REACHED_HUB',
  REACHED_HUB: 'HANDED_OVER',
  HANDED_OVER: 'DELIVERED',
};

export default function V1PartnerPanel({ token }) {
  const [lang, setLang] = useState('en');
  const [jobs, setJobs] = useState([]);
  const [earnings, setEarnings] = useState({ legs: [], payouts: [] });
  const [otpInput, setOtpInput] = useState({});
  const [msg, setMsg] = useState('');

  const t = LANG_LABELS[lang] || LANG_LABELS.en;

  const load = async () => {
    if (!token) return;
    const [jr, er] = await Promise.all([
      fetch('/api/v1/partner/jobs', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/v1/partner/earnings', { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (jr.ok) setJobs(await jr.json());
    if (er.ok) setEarnings(await er.json());
  };

  useEffect(() => { load(); }, [token]);

  const changeLang = async (l) => {
    setLang(l);
    if (!token) return;
    await fetch('/api/v1/partner/language', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ language: l }),
    });
  };

  const respond = async (legId, accept) => {
    await fetch(`/api/v1/partner/legs/${legId}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ accept }),
    });
    load();
  };

  const advanceStep = async (leg) => {
    const next = NEXT_STEP[leg.status] || 'DELIVERED';
    const needsProof = ['HANDED_OVER', 'DELIVERED'].includes(next);
    const r = await fetch(`/api/v1/partner/legs/${leg.id}/step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        step: next,
        otp: needsProof ? otpInput[leg.id] || leg.handover_otp : undefined,
        photoUrl: needsProof ? '/uploads/handover-proof.jpg' : undefined,
      }),
    });
    const d = await r.json();
    setMsg(r.ok ? `Updated to ${next}` : d.error || 'Failed');
    load();
  };

  const sendGps = async (legId) => {
    await fetch(`/api/v1/partner/legs/${legId}/gps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ lat: 17.6805, lng: 74.0183 }),
    });
    setMsg('GPS ping recorded');
  };

  const raiseException = async (legId) => {
    await fetch(`/api/v1/partner/legs/${legId}/exception`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: 'Vehicle delay / breakdown' }),
    });
    setMsg('Exception reported to Ops');
    load();
  };

  if (!token) return null;

  return (
    <div className="rounded-2xl bg-slate-900 text-slate-100 border border-slate-800 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-lg">{t.title}</h3>
        <div className="flex items-center gap-1.5 text-xs">
          <Globe className="w-4 h-4 text-sky-400" />
          {['en', 'hi', 'mr'].map((l) => (
            <button
              key={l}
              onClick={() => changeLang(l)}
              className={`px-2.5 py-1 rounded-md font-semibold uppercase ${lang === l ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {msg && <div className="text-xs bg-sky-950/60 border border-sky-700/60 text-sky-200 px-3 py-2 rounded-lg">{msg}</div>}

      {jobs.length === 0 ? (
        <p className="text-sm text-slate-400">No v1 leg jobs assigned yet.</p>
      ) : (
        <div className="space-y-3">
          {jobs.map((leg) => (
            <div key={leg.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs uppercase font-semibold text-sky-400">{leg.type.replace('_', ' ')}</span>
                  <div className="font-semibold text-white">{leg.order_id} • {leg.weight_kg} kg</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-emerald-400">₹{leg.payout}</div>
                  <div className="text-xs text-slate-400">{leg.status}</div>
                </div>
              </div>
              <div className="text-xs text-slate-300 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" /> {leg.from_label} → {leg.to_label}
              </div>

              {leg.status === 'OFFERED' ? (
                <div className="flex gap-2">
                  <button onClick={() => respond(leg.id, true)} className="flex-1 py-2.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-sm">{t.accept}</button>
                  <button onClick={() => respond(leg.id, false)} className="px-4 py-2.5 rounded-lg bg-slate-800 text-slate-300 font-semibold text-sm">{t.decline}</button>
                </div>
              ) : NEXT_STEP[leg.status] ? (
                <div className="space-y-2">
                  {['REACHED_HUB', 'HANDED_OVER'].includes(leg.status) && (
                    <input
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm"
                      placeholder="Enter handover / receiver OTP"
                      value={otpInput[leg.id] || ''}
                      onChange={(e) => setOtpInput({ ...otpInput, [leg.id]: e.target.value })}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => advanceStep(leg)} className="flex-1 py-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> {NEXT_STEP[leg.status].replace(/_/g, ' ')}
                    </button>
                    <button onClick={() => sendGps(leg.id)} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-semibold flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5 text-sky-400" /> {t.gps}
                    </button>
                    <button onClick={() => raiseException(leg.id)} className="px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-800/60 text-rose-300 text-xs font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Exception
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1"><IndianRupee className="w-3.5 h-3.5 text-emerald-400" /> {t.earnings}: {earnings.payouts.length} payout(s)</span>
        <span>Completed legs: {earnings.legs.filter((l) => ['HANDED_OVER', 'DELIVERED'].includes(l.status)).length}</span>
      </div>
    </div>
  );
}
