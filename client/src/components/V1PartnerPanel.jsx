import React, { useEffect, useState } from 'react';
import { CheckCircle2, Globe, MapPin, Navigation, AlertTriangle, IndianRupee } from 'lucide-react';
import { fileToBase64, pickFile } from '../lib/api';
import { Skeleton, SkeletonList } from './AppShared';

const LANG_KEY = 'bb_lang';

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

const readLang = () => {
  try { return localStorage.getItem(LANG_KEY) || 'en'; } catch { return 'en'; }
};

export default function V1PartnerPanel({ token, lang: langProp }) {
  const [lang, setLang] = useState(() => langProp || readLang());
  const [jobs, setJobs] = useState([]);
  const [earnings, setEarnings] = useState({ legs: [], payouts: [] });
  const [otpInput, setOtpInput] = useState({});
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const t = LANG_LABELS[lang] || LANG_LABELS.en;

  // Stay in sync with the language selector on the driver page (shared bb_lang key).
  useEffect(() => {
    const sync = () => { try { setLang(localStorage.getItem(LANG_KEY) || 'en'); } catch {} };
    if (langProp) setLang(langProp);
    window.addEventListener('bb-lang', sync);
    return () => window.removeEventListener('bb-lang', sync);
  }, [langProp]);

  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [jr, er] = await Promise.all([
        fetch('/api/v1/partner/jobs', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/v1/partner/earnings', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (jr.ok) setJobs(await jr.json());
      if (er.ok) setEarnings(await er.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [token]);

  const changeLang = async (l) => {
    setLang(l);
    try { localStorage.setItem(LANG_KEY, l); } catch {}
    window.dispatchEvent(new Event('bb-lang'));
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

  // Uploads a real photo and returns the media id used as handover evidence.
  const uploadProof = async () => {
    const f = await pickFile('image/*', 'environment');
    if (!f) return null;
    const { data } = await fileToBase64(f, 1280, 0.7);
    const r = await fetch('/api/v1/media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type: 'HANDOVER_PHOTO', mime: 'image/jpeg', data }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error || 'Photo upload failed'); return null; }
    return d.id;
  };

  const advanceStep = async (leg) => {
    const next = NEXT_STEP[leg.status] || 'DELIVERED';
    const needsProof = ['HANDED_OVER', 'DELIVERED'].includes(next);
    const body = { step: next };
    if (needsProof) {
      const otp = (otpInput[leg.id] || '').trim();
      if (!otp) return setMsg('Enter the handover OTP from the receiver.');
      const photoId = await uploadProof();
      if (!photoId) return;
      body.otp = otp;
      body.photoUrl = photoId;
    }
    const r = await fetch(`/api/v1/partner/legs/${leg.id}/step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    setMsg(r.ok ? `Updated to ${next}` : d.error || 'Failed');
    load();
  };

  const sendGps = (legId) => {
    if (!navigator.geolocation) return setMsg('This device cannot share location.');
    setMsg('Getting your location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const r = await fetch(`/api/v1/partner/legs/${legId}/gps`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ lat, lng }),
        });
        setMsg(r.ok ? `Location shared (${lat.toFixed(4)}, ${lng.toFixed(4)})` : 'Could not share location.');
      },
      (err) => setMsg(err.code === 1 ? 'Location permission denied. Enable it to share your position.' : 'Could not get your location. Try again.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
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
    <div className="rounded-[var(--r)] bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-h font-bold text-lg text-[var(--ink)]">{t.title}</h3>
        <div className="flex items-center gap-1.5 text-xs">
          <Globe className="w-4 h-4 text-[var(--info)]" />
          {['en', 'hi', 'mr'].map((l) => (
            <button
              key={l}
              onClick={() => changeLang(l)}
              className={`px-2.5 py-1 rounded-[var(--r)] font-semibold uppercase ${lang === l ? 'bg-[var(--signal)] text-[var(--on-signal)]' : 'bg-[var(--surface-2)] text-[var(--ink-2)]'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {msg && <div className="text-xs bg-[var(--info-wash)] border border-[var(--info)]/40 text-[var(--info)] px-3 py-2 rounded-[var(--r)]">{msg}</div>}

      {loading ? (
        <SkeletonList rows={2} lines={2} />
      ) : jobs.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No v1 leg jobs assigned yet.</p>
      ) : (
        <div className="space-y-3">
          {jobs.map((leg) => (
            <div key={leg.id} className="p-4 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line)] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs uppercase font-semibold text-[var(--info)]">{leg.type.replace('_', ' ')}</span>
                  <div className="font-semibold text-[var(--ink)]">{leg.order_id} • {leg.weight_kg} kg</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-[var(--jade)]">₹{leg.payout}</div>
                  <div className="text-xs text-[var(--muted)]">{leg.status}</div>
                </div>
              </div>
              <div className="text-xs text-[var(--ink-2)] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[var(--jade)]" /> {leg.from_label} → {leg.to_label}
              </div>

              {leg.status === 'OFFERED' ? (
                <div className="flex gap-2">
                  <button onClick={() => respond(leg.id, true)} disabled={loading} className="flex-1 py-2.5 rounded-[var(--r)] bg-[var(--jade)] text-[var(--on-jade)] font-bold text-sm disabled:opacity-50">{t.accept}</button>
                  <button onClick={() => respond(leg.id, false)} disabled={loading} className="px-4 py-2.5 rounded-[var(--r)] bg-[var(--surface-2)] text-[var(--ink-2)] font-semibold text-sm disabled:opacity-50">{t.decline}</button>
                </div>
              ) : NEXT_STEP[leg.status] ? (
                <div className="space-y-2">
                  {['HANDED_OVER', 'DELIVERED'].includes(NEXT_STEP[leg.status]) && (
                    <input
                      className="w-full px-3 py-2 rounded-[var(--r)] bg-[var(--surface)] border border-[var(--line-2)] text-sm"
                      placeholder="Enter handover / receiver OTP"
                      value={otpInput[leg.id] || ''}
                      onChange={(e) => setOtpInput({ ...otpInput, [leg.id]: e.target.value })}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => advanceStep(leg)} className="flex-1 py-3 rounded-[var(--r)] bg-[var(--signal)] hover:bg-[var(--signal-2)] text-[var(--on-signal)] font-bold text-sm flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> {NEXT_STEP[leg.status].replace(/_/g, ' ')}
                    </button>
                    <button onClick={() => sendGps(leg.id)} className="px-3 py-2 rounded-[var(--r)] bg-[var(--surface-2)] text-xs font-semibold flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5 text-[var(--info)]" /> {t.gps}
                    </button>
                    <button onClick={() => raiseException(leg.id)} className="px-3 py-2 rounded-[var(--r)] bg-[var(--alarm-wash)] border border-[var(--alarm)]/40 text-[var(--alarm)] text-xs font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Exception
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between text-xs text-[var(--muted)]">
        <span className="flex items-center gap-1">
          <IndianRupee className="w-3.5 h-3.5 text-[var(--jade)]" /> {t.earnings}:{' '}
          {loading ? <Skeleton className="inline-block h-3 w-5 align-middle" /> : `${earnings.payouts.length} payout(s)`}
        </span>
        <span>
          Completed legs:{' '}
          {loading ? <Skeleton className="inline-block h-3 w-5 align-middle" /> : earnings.legs.filter((l) => ['HANDED_OVER', 'DELIVERED'].includes(l.status)).length}
        </span>
      </div>
    </div>
  );
}
