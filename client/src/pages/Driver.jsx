import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fileToBase64, pickFile, rawFetch } from '../lib/api';

const T = {
  en: { title: 'Driver', phone: 'Mobile number', send: 'Send code', code: 'Code', verify: 'Verify', trips: 'Your pickups', none: 'No pickups assigned yet', pickup: 'Pickup OTP (4 digits)', photos: 'Photos of cargo in the vehicle (2 to 4)', add: 'Add photo', weight: 'Actual weight (kg)', submit: 'Submit loading', delivery: 'Delivery OTP (4 digits)', epod: 'Photo of signed delivery receipt', deliver: 'Confirm delivery', done: 'Done. Thank you.', wait: 'Loaded. Waiting for transporter departure.', disp: 'Weight difference under review by BoxBhar.', logout: 'Log out', pay: 'Waiting for trader to pay the balance.', refresh: 'Refresh', from: 'From', to: 'To' },
  hi: { title: 'ड्राइवर', phone: 'मोबाइल नंबर', send: 'कोड भेजें', code: 'कोड', verify: 'सत्यापित करें', trips: 'आपके पिकअप', none: 'अभी कोई पिकअप नहीं मिला', pickup: 'पिकअप OTP (4 अंक)', photos: 'गाड़ी में माल की फोटो (2 से 4)', add: 'फोटो जोड़ें', weight: 'वास्तविक वज़न (किलो)', submit: 'लोडिंग जमा करें', delivery: 'डिलीवरी OTP (4 अंक)', epod: 'हस्ताक्षर की हुई डिलीवरी रसीद की फोटो', deliver: 'डिलिवरी की पुष्टि करें', done: 'हो गया। धन्यवाद।', wait: 'माल लोड हो गया। ट्रांसपोर्टर के रवाना करने का इंतज़ार है।', disp: 'वज़न के अंतर की जाँच BoxBhar कर रहा है।', logout: 'लॉग आउट', pay: 'व्यापारी के बकाया भुगतान का इंतज़ार है।', refresh: 'रीफ़्रेश', from: 'से', to: 'तक' },
  mr: { title: 'ड्रायव्हर', phone: 'मोबाइल नंबर', send: 'कोड पाठवा', code: 'कोड', verify: 'पडताळा', trips: 'तुमचे पिकअप', none: 'अजून कोणतेही पिकअप नाहीत', pickup: 'पिकअप OTP (4 अंक)', photos: 'गाडीतील मालाचे फोटो (2 ते 4)', add: 'फोटो जोडा', weight: 'प्रत्यक्ष वजन (किलो)', submit: 'लोडिंग सबमिट करा', delivery: 'डिलिव्हरी OTP (4 अंक)', epod: 'सही केलेल्या डिलिव्हरी पावतीचा फोटो', deliver: 'डिलिव्हरी निश्चित करा', done: 'झाले. धन्यवाद.', wait: 'माल लोड झाला. ट्रान्सपोर्टर निघाल्याचे नोंदवेपर्यंत थांबा.', disp: 'वजनातील फरकाची BoxBhar तपासणी करत आहे.', logout: 'लॉग आउट', pay: 'व्यापाऱ्याने उर्वरित रक्कम भरण्याची वाट पाहत आहे.', refresh: 'रिफ्रेश', from: 'पासून', to: 'पर्यंत' }
};

export default function Driver({ theme, onToggleTheme }) {
  const [lang, setLang] = useState(() => localStorage.getItem('bb_dl') || 'en');
  const [token, setToken] = useState(() => localStorage.getItem('bb_token') || '');
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [code, setCode] = useState('');
  const [bookings, setBookings] = useState([]);
  const [err, setErr] = useState('');
  const [photos, setPhotos] = useState({});
  const [epods, setEpods] = useState({});
  const [inputs, setInputs] = useState({});
  const t = (k) => T[lang][k];

  async function loadBookings(tok = token) {
    if (!tok) return;
    try {
      const list = await rawFetch('/api/v1/driver/bookings', 'GET', null, tok);
      setBookings(list);
      setErr('');
    } catch (e) {
      if (e.status === 401) logout();
      else setErr(e.message);
    }
  }

  useEffect(() => {
    if (token) loadBookings(token);
  }, [token]);

  function logout() {
    localStorage.removeItem('bb_token');
    setToken('');
    setBookings([]);
  }

  async function sendOtp() {
    setErr('');
    try {
      const r = await rawFetch('/api/otp/send', 'POST', { phone: phone.trim() }, '');
      setOtpSent(true);
      if (r.devCode) setDevCode(r.devCode);
    } catch (e) {
      setErr(e.message);
    }
  }

  async function verifyOtp() {
    setErr('');
    try {
      const r = await rawFetch('/api/otp/verify', 'POST', { phone: phone.trim(), code: code.trim() }, '');
      localStorage.setItem('bb_token', r.token);
      setToken(r.token);
    } catch (e) {
      setErr(e.message);
    }
  }

  async function addPhoto(bid, isEpod) {
    const f = await pickFile('image/*', 'environment');
    if (!f) return;
    const { data } = await fileToBase64(f, 1280, 0.7);
    const r = await rawFetch('/api/v1/media', 'POST', { type: isEpod ? 'EPOD_PHOTO' : 'LOADING_PHOTO', mime: 'image/jpeg', data, booking_id: bid }, token);
    const src = 'data:image/jpeg;base64,' + data;
    if (isEpod) setEpods((p) => ({ ...p, [bid]: { id: r.id, src } }));
    else setPhotos((p) => ({ ...p, [bid]: [...(p[bid] || []), { id: r.id, src }] }));
  }

  async function submitLoading(bid) {
    setErr('');
    const cur = inputs[bid] || {};
    try {
      await rawFetch(`/api/v1/driver/bookings/${bid}/load`, 'POST', {
        otp: (cur.otp || '').trim(),
        actual_kg: +(cur.weight || 0),
        photos: (photos[bid] || []).map((x) => x.id)
      }, token);
      loadBookings();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function confirmDelivery(bid) {
    setErr('');
    const cur = inputs[bid] || {};
    try {
      await rawFetch(`/api/v1/driver/bookings/${bid}/deliver`, 'POST', {
        otp: (cur.dotp || '').trim(),
        epod: epods[bid]?.id
      }, token);
      alert(t('done'));
      loadBookings();
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <div className="min-h-screen max-w-[540px] mx-auto bg-[var(--paper)] text-[var(--ink)] pb-10">
      <header className="sticky top-0 z-30 glass-nav px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Link to="/" className="text-white font-h text-lg">Box<span className="text-[var(--signal)]">Bhar</span></Link>
          <span className="text-white/70 text-xs uppercase tracking-wider">{t('title')}</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onToggleTheme} className="px-2.5 py-1 rounded text-xs font-semibold text-white border border-white/20 cursor-pointer">
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <select
            value={lang}
            onChange={(e) => {
              setLang(e.target.value);
              localStorage.setItem('bb_dl', e.target.value);
            }}
            className="bg-[var(--steel-2)] text-white text-xs font-semibold px-2.5 py-1.5 rounded border border-white/20"
          >
            <option value="en">EN</option>
            <option value="hi">HI</option>
            <option value="mr">MR</option>
          </select>
        </div>
      </header>

      <main className="p-4 space-y-4">
        {!token ? (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{t('phone')}</label>
            <input className="bb-input text-lg font-semibold tracking-wider num" inputMode="numeric" maxLength={10} placeholder="10-digit" value={phone} onChange={(e) => setPhone(e.target.value)} />
            {devCode && <div className="p-2 rounded bg-[var(--jade-wash)] text-[var(--jade)] text-xs font-semibold">Dev code: {devCode}</div>}
            {err && <div className="text-xs text-[var(--alarm)] font-semibold">{err}</div>}
            <button type="button" onClick={sendOtp} className="w-full py-3 rounded bg-[var(--signal)] text-white font-semibold cursor-pointer">{t('send')}</button>
            {otpSent && (
              <>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] pt-2">{t('code')}</label>
                <input className="bb-input text-lg font-semibold tracking-wider num" inputMode="numeric" maxLength={6} placeholder="6-digit" value={code} onChange={(e) => setCode(e.target.value)} />
                <button type="button" onClick={verifyOtp} className="w-full py-3 rounded bg-[var(--signal)] text-white font-semibold cursor-pointer">{t('verify')}</button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => loadBookings()} className="py-2.5 rounded border border-[var(--line-2)] bg-[var(--surface)] text-sm font-semibold cursor-pointer">{t('refresh')}</button>
              <button type="button" onClick={logout} className="py-2.5 rounded border border-[var(--line-2)] bg-[var(--surface)] text-sm font-semibold cursor-pointer">{t('logout')}</button>
            </div>
            {err && <div className="p-3 rounded bg-[var(--alarm-wash)] text-[var(--alarm)] text-xs font-semibold">{err}</div>}
            <h2 className="text-xs font-h uppercase tracking-widest text-[var(--muted)]">{t('trips')}</h2>
            {bookings.length === 0 ? (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 text-sm text-[var(--muted)]">{t('none')}</div>
            ) : (
              bookings.map((b) => (
                <div key={b.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4 space-y-3">
                  <div className="flex justify-between items-center pb-2 border-b border-[var(--line)]">
                    <span className="font-h text-base">{b.origin} → {b.dest}</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--amber-wash)] text-[var(--amber)]">{b.status.replace('_', ' ')}</span>
                  </div>
                  <div className="text-xs text-[var(--ink-2)] space-y-1">
                    <div><strong className="uppercase mr-1">{t('from')}:</strong>{b.consignor.name}, {b.consignor.address}</div>
                    <div><strong className="uppercase mr-1">{t('to')}:</strong>{b.consignee.name}, {b.consignee.address}</div>
                  </div>
                  {b.status === 'EWAY_VERIFIED' && !b.loading_submitted && (
                    <div className="space-y-2 pt-2">
                      <div className="flex gap-1.5 text-[11px] font-semibold">
                        <span className="flex-1 text-center py-1 rounded bg-[var(--signal-wash)] text-[var(--signal)]">1. OTP</span>
                        <span className={`flex-1 text-center py-1 rounded ${(photos[b.id] || []).length >= 2 ? 'bg-[var(--signal-wash)] text-[var(--signal)]' : 'bg-[var(--surface-2)] text-[var(--muted)]'}`}>2. Photos</span>
                        <span className="flex-1 text-center py-1 rounded bg-[var(--surface-2)] text-[var(--muted)]">3. Weight</span>
                      </div>
                      <input className="bb-input num" placeholder={t('pickup')} maxLength={4} value={inputs[b.id]?.otp || ''} onChange={(e) => setInputs((p) => ({ ...p, [b.id]: { ...p[b.id], otp: e.target.value } }))} />
                      <div className="flex flex-wrap gap-2">
                        {(photos[b.id] || []).map((ph) => (
                          <div key={ph.id} className="relative w-16 h-16 rounded overflow-hidden border border-[var(--line)]">
                            <img src={ph.src} alt="Cargo" className="w-full h-full object-cover" />
                            <button type="button" onClick={() => setPhotos((p) => ({ ...p, [b.id]: p[b.id].filter((x) => x.id !== ph.id) }))} className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white text-xs">×</button>
                          </div>
                        ))}
                      </div>
                      <button type="button" onClick={() => addPhoto(b.id, false)} className="w-full py-2.5 rounded border border-[var(--line-2)] text-sm font-semibold cursor-pointer">{t('add')}</button>
                      <input className="bb-input num" placeholder={t('weight')} value={inputs[b.id]?.weight || ''} onChange={(e) => setInputs((p) => ({ ...p, [b.id]: { ...p[b.id], weight: e.target.value } }))} />
                      <button type="button" onClick={() => submitLoading(b.id)} className="w-full py-3 rounded bg-[var(--signal)] text-white text-sm font-semibold cursor-pointer">{t('submit')}</button>
                    </div>
                  )}
                  {b.status === 'EWAY_VERIFIED' && b.loading_submitted && (
                    <div className="p-3 rounded bg-[var(--amber-wash)] text-[var(--amber)] text-xs font-semibold">{t('pay')}</div>
                  )}
                  {b.status === 'LOADED' && <div className="p-3 rounded bg-[var(--amber-wash)] text-[var(--amber)] text-xs font-semibold">{t('wait')}</div>}
                  {b.status === 'DISPUTED' && <div className="p-3 rounded bg-[var(--alarm-wash)] text-[var(--alarm)] text-xs font-semibold">{t('disp')}</div>}
                  {b.status === 'IN_TRANSIT' && (
                    <div className="space-y-2 pt-2">
                      <input className="bb-input num" placeholder={t('delivery')} maxLength={4} value={inputs[b.id]?.dotp || ''} onChange={(e) => setInputs((p) => ({ ...p, [b.id]: { ...p[b.id], dotp: e.target.value } }))} />
                      {epods[b.id] && (
                        <div className="relative w-16 h-16 rounded overflow-hidden border border-[var(--line)]">
                          <img src={epods[b.id].src} alt="e-POD" className="w-full h-full object-cover" />
                        </div>
                      )}
                      <button type="button" onClick={() => addPhoto(b.id, true)} className="w-full py-2.5 rounded border border-[var(--line-2)] text-sm font-semibold cursor-pointer">{t('add')} ({t('epod')})</button>
                      <button type="button" onClick={() => confirmDelivery(b.id)} className="w-full py-3 rounded bg-[var(--signal)] text-white text-sm font-semibold cursor-pointer">{t('deliver')}</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </>
        )}
      </main>
    </div>
  );
}
