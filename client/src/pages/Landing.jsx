import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import Logo from '../components/Logo';
import SpecularButton from '../components/SpecularButton';
import { formatChatHtml, inr, rawFetch } from '../lib/api';

const FAQS = [
  [
    'Who is BoxBhar for?',
    'Small and mid-size exporters, manufacturers and traders across Western Maharashtra sending 50 kg to 5 tonnes, plus fleet owners who want paid cargo for empty deck space.'
  ],
  [
    'How is freight calculated? Weight or volume?',
    'Volumetric weight = L × W × H (cm) / 6000. Chargeable weight is the higher of actual weight, volumetric weight, or the trip minimum. If volume dominates and the truck has a per-CBM rate, it is billed by CBM.'
  ],
  [
    'When are phone numbers and contact details shared?',
    'Contact details stay masked until the trader pays the 25% slot token and locks the space. After that, pickup and delivery coordination details unlock.'
  ],
  [
    'What happens if actual loaded weight differs from declared?',
    'Up to ±20% variance is automatically recalculated into the 75% balance due before departure. Above 20%, BoxBhar Ops reviews the loading photos and settles fairly.'
  ]
];

export default function Landing({ theme, onToggleTheme }) {
  const navigate = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [howProgress, setHowProgress] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);
  const howRef = useRef(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
      if (howRef.current) {
        const rect = howRef.current.getBoundingClientRect();
        const total = Math.max(1, rect.height - window.innerHeight);
        const p = Math.min(1, Math.max(0, -rect.top / total));
        setHowProgress(p);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Interactive hero truck system state
  const [wholeTruck, setWholeTruck] = useState(false);
  const [cargoCbm, setCargoCbm] = useState(4);
  const truckCap = 30;
  const others = [6, 4, 2, 2];
  const otherColors = ['#12587F', '#7A5400', '#0B6E52', '#39424B'];
  const othersSum = others.reduce((a, b) => a + b, 0);
  const workingPct = wholeTruck
    ? Math.round((cargoCbm / truckCap) * 100)
    : Math.round(((othersSum + cargoCbm) / truckCap) * 100);
  const openCbm = wholeTruck ? truckCap - cargoCbm : Math.max(truckCap - othersSum - cargoCbm, 0);

  // Simulator state
  const [sim, setSim] = useState({
    len: 50,
    wid: 40,
    hei: 35,
    qty: 12,
    kg: 180,
    rateKg: 5,
    rateCbm: 1200
  });
  const volKg = ((sim.len * sim.wid * sim.hei) / 6000) * sim.qty;
  const cbm = ((sim.len * sim.wid * sim.hei) / 1e6) * sim.qty;
  const chargeable = Math.max(sim.kg, volKg);
  const byVol = volKg > sim.kg && sim.rateCbm > 0;
  const base = byVol ? cbm * sim.rateCbm : chargeable * sim.rateKg;
  const gst = base * 0.18;
  const total = base + gst;
  const token25 = total * 0.25;

  // Support chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [convId, setConvId] = useState(() => {
    try {
      return localStorage.getItem('bb_chat_id');
    } catch {
      return null;
    }
  });
  const [msgs, setMsgs] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const chatBodyRef = useRef(null);

  useEffect(() => {
    if (!chatOpen || !convId) return;
    let active = true;
    const load = async () => {
      try {
        const d = await rawFetch('/api/chat/' + convId);
        if (active && Array.isArray(d.messages)) setMsgs(d.messages);
      } catch {}
    };
    load();
    const id = setInterval(load, 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [chatOpen, convId]);

  useEffect(() => {
    if (chatBodyRef.current) {
      chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
    }
  }, [msgs, chatOpen]);

  async function sendChat(e) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sending) return;
    setChatInput('');
    setSending(true);
    try {
      const r = await rawFetch('/api/chat', 'POST', { convId, text });
      if (r.convId && r.convId !== convId) {
        setConvId(r.convId);
        try {
          localStorage.setItem('bb_chat_id', r.convId);
        } catch {}
      }
      if (Array.isArray(r.messages)) setMsgs(r.messages);
    } catch {}
    setSending(false);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Transparent navbar */}
      <header className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-200 ${scrolled ? 'glass-nav' : 'bg-transparent border-b border-transparent'}`}>
        <div className="w-full px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="text-[var(--on-steel)] inline-flex items-center" aria-label="BoxBhar home">
            <Logo className="h-8 sm:h-9 w-auto" />
          </a>

          <nav className="hidden md:flex items-center gap-1 text-sm font-semibold text-[var(--on-steel-mut)]">
            <a href="#problem" className="px-3 py-2 rounded hover:text-white hover:bg-white/10 transition">The problem</a>
            <a href="#how" className="px-3 py-2 rounded hover:text-white hover:bg-white/10 transition">How it works</a>
            <a href="#calc" className="px-3 py-2 rounded hover:text-white hover:bg-white/10 transition">Calculator</a>
            <a href="#trust" className="px-3 py-2 rounded hover:text-white hover:bg-white/10 transition">Trust</a>
            <a href="#faq" className="px-3 py-2 rounded hover:text-white hover:bg-white/10 transition">FAQ</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/driver"
              className="hidden sm:inline-flex px-3 py-1.5 rounded text-xs font-semibold text-[var(--on-steel)] border border-white/20 hover:bg-white/10 transition"
            >
              Driver app
            </Link>
            <Link
              to="/app"
              className="px-3.5 py-1.5 rounded text-xs sm:text-sm font-semibold bg-[var(--signal)] hover:bg-[var(--signal-2)] text-white transition"
            >
              Open app
            </Link>
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              className="md:hidden px-2.5 py-1.5 rounded text-white border border-white/20"
              aria-label="Menu"
            >
              ☰
            </button>
          </div>
        </div>
        {navOpen && (
          <div className="md:hidden px-4 pb-3 flex flex-col gap-1 text-sm font-medium text-[var(--on-steel)] border-t border-white/10">
            <a href="#problem" onClick={() => setNavOpen(false)} className="py-2">The problem</a>
            <a href="#how" onClick={() => setNavOpen(false)} className="py-2">How it works</a>
            <a href="#calc" onClick={() => setNavOpen(false)} className="py-2">Calculator</a>
            <a href="#trust" onClick={() => setNavOpen(false)} className="py-2">Trust</a>
            <a href="#faq" onClick={() => setNavOpen(false)} className="py-2">FAQ</a>
            <Link to="/driver" className="py-2">Driver app</Link>
          </div>
        )}
      </header>

      {/* Hero */}
      <section id="top" className="relative overflow-hidden bg-[var(--steel)] text-[var(--on-steel)] border-b border-[var(--line-inv)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[580px]"
          style={{
            background:
              'radial-gradient(115% 88% at 50% 0%, rgba(6, 10, 15, 0.88) 0%, rgba(9, 15, 22, 0.58) 54%, rgba(22, 34, 44, 0) 100%)'
          }}
        />
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-28 pb-16 sm:pt-32 sm:pb-20 flex flex-col items-center gap-10">
          <div className="max-w-3xl mx-auto text-center flex flex-col items-center space-y-5">
            <span className="inline-block text-xs font-h uppercase tracking-widest px-3.5 py-1 rounded-full bg-[var(--signal)]/20 text-[#FFA07A] border border-[var(--signal)]/40">
              Western Maharashtra → JNPT &amp; Pipavav
            </span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl leading-[1.06] text-white">
              Share trucks. Book only the kg or CBM your cargo takes.
            </h1>
            <p className="text-base sm:text-lg text-[var(--on-steel-mut)] max-w-2xl leading-relaxed">
              Stop paying for a full 14-foot Eicher when you only have 18 cartons. Lock verified deck space in 60 seconds with a 25% token, e-Way bill verification, and QR lorry receipt.
            </p>
            <div className="flex flex-wrap justify-center gap-4 pt-2">
              <SpecularButton
                size="md"
                radius={12}
                tint="#EA580C"
                tintOpacity={0.85}
                textColor="#ffffff"
                lineColor="#FFD4BC"
                baseColor="#A52E0C"
                onClick={() => navigate('/app')}
              >
                Find truck space →
              </SpecularButton>
              <SpecularButton
                size="md"
                radius={12}
                tint="#ffffff"
                tintOpacity={0.04}
                textColor="#f5f5f5"
                lineColor="#ffffff"
                baseColor="#525252"
                onClick={() => navigate('/app')}
              >
                List empty truck space
              </SpecularButton>
            </div>
            <div className="grid grid-cols-3 gap-6 sm:gap-10 pt-5 border-t border-white/10 w-full max-w-lg">
              <div>
                <div className="text-2xl font-h text-white num">25%</div>
                <div className="text-xs text-[var(--on-steel-mut)]">Slot lock token</div>
              </div>
              <div>
                <div className="text-2xl font-h text-white num">15 min</div>
                <div className="text-xs text-[var(--on-steel-mut)]">Guaranteed hold</div>
              </div>
              <div>
                <div className="text-2xl font-h text-white num">±20%</div>
                <div className="text-xs text-[var(--on-steel-mut)]">Auto variance settle</div>
              </div>
            </div>
          </div>

          <div className="w-full max-w-2xl mx-auto bg-[var(--steel-2)] border border-[var(--line-inv)] rounded p-5 sm:p-6">
            <h3 className="text-lg sm:text-xl text-white">How much of a truck do you need?</h3>
            <p className="text-xs text-[var(--on-steel-mut)] mt-1 mb-4">Slide to set your shipment size in cubic metres (CBM).</p>

            {/* Segmented mode toggle */}
            <div className="grid grid-cols-2 rounded bg-[var(--steel)] p-1 border border-[var(--line-inv)] mb-4" role="group" aria-label="Booking style">
              <button
                type="button"
                aria-pressed={wholeTruck}
                onClick={() => setWholeTruck(true)}
                className={`py-2 px-3 rounded text-xs font-semibold transition cursor-pointer ${
                  wholeTruck ? 'bg-[var(--steel-2)] text-white shadow' : 'text-[var(--on-steel-mut)] hover:text-white'
                }`}
              >
                Book a whole truck
              </button>
              <button
                type="button"
                aria-pressed={!wholeTruck}
                onClick={() => setWholeTruck(false)}
                className={`py-2 px-3 rounded text-xs font-semibold transition cursor-pointer ${
                  !wholeTruck ? 'bg-[var(--steel-2)] text-white shadow' : 'text-[var(--on-steel-mut)] hover:text-white'
                }`}
              >
                Share a truck
              </button>
            </div>

            {/* Visual Truck Diagram */}
            <div className="flex items-stretch">
              <div
                className="flex-1 h-16 rounded-l border-2 border-white/20 bg-[var(--steel)] flex overflow-hidden text-xs font-semibold text-white"
                role="img"
                aria-label="Truck space diagram"
              >
                {!wholeTruck &&
                  others.map((v, i) => (
                    <span
                      key={i}
                      style={{ flex: v, background: otherColors[i] }}
                      className="flex items-center justify-center border-r border-black/25 num"
                    >
                      {v}
                    </span>
                  ))}
                <span
                  style={{ flex: cargoCbm }}
                  className="flex items-center justify-center bg-[#EA580C] text-white border-r border-black/25 num px-1 text-center"
                >
                  {wholeTruck ? cargoCbm : `You ${cargoCbm}`}
                </span>
                <span
                  style={{
                    flex: openCbm,
                    backgroundImage:
                      'repeating-linear-gradient(-45deg, rgba(255,255,255,0.06), rgba(255,255,255,0.06) 6px, transparent 6px, transparent 12px)'
                  }}
                  className="flex items-center justify-center text-[11px] text-[var(--on-steel-mut)] px-1 text-center"
                >
                  {wholeTruck ? 'Empty space, still paid for' : openCbm > 3 ? 'Open' : ''}
                </span>
              </div>
              {/* Truck cab */}
              <div className="w-11 bg-[#0B1218] border-y-2 border-r-2 border-white/20 rounded-r-lg flex items-start justify-end p-2" aria-hidden="true">
                <div className="w-4 h-4 rounded-sm bg-sky-300/80" />
              </div>
            </div>
            {/* Wheels */}
            <div className="flex justify-between px-6 -mt-2 mb-4" aria-hidden="true">
              <span className="w-5 h-5 rounded-full bg-[#0B1218] border-2 border-white/30 inline-block" />
              <span className="w-5 h-5 rounded-full bg-[#0B1218] border-2 border-white/30 inline-block" />
              <span className="w-5 h-5 rounded-full bg-[#0B1218] border-2 border-white/30 inline-block" />
            </div>

            {/* Slider */}
            <div className="flex justify-between text-xs uppercase tracking-wider text-[var(--on-steel-mut)] mb-1.5">
              <span>Your cargo</span>
              <span className="text-white font-semibold num">{cargoCbm} CBM</span>
            </div>
            <input
              type="range"
              min="1"
              max="15"
              value={cargoCbm}
              onChange={(e) => setCargoCbm(Number(e.target.value))}
              className="w-full accent-[#EA580C] cursor-pointer mb-4"
            />

            {/* Readout */}
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="p-3 rounded bg-[var(--steel)]/80 border border-[var(--line-inv)]">
                <div className="text-2xl font-h text-white num">{workingPct}%</div>
                <div className="text-xs text-[var(--on-steel-mut)]">of the truck is working</div>
              </div>
              <div className="p-3 rounded bg-[var(--steel)]/80 border border-[var(--line-inv)]">
                <div className="text-2xl font-h text-white num">{openCbm}</div>
                <div className="text-xs text-[var(--on-steel-mut)]">
                  {wholeTruck ? 'CBM travelling empty' : 'CBM still open'}
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--on-steel-mut)] leading-relaxed">
              {wholeTruck
                ? `Only ${cargoCbm} of 30 CBM is working. The rest of the truck travels empty.`
                : `Your ${cargoCbm} CBM sits beside four other small exporters. ${openCbm} CBM is still open for more bookings, so the truck leaves nearly full.`}
            </p>
          </div>
        </div>
      </section>

      {/* Problem & Solution */}
      <section id="problem" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 grid md:grid-cols-2 gap-6">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-6 space-y-3">
          <span className="text-xs font-h uppercase tracking-widest text-[var(--signal)]">For Exporters &amp; Traders</span>
          <h2 className="text-2xl">Small batch cargo shouldn’t pay full-truck rates</h2>
          <p className="text-sm text-[var(--ink-2)] leading-relaxed">
            Sending 300 kg or 2 CBM to JNPT usually means paying ₹12,000+ for an entire truck or waiting days on informal brokers. With BoxBhar, you upload or enter carton dimensions, see exact volumetric pricing, and lock a verified slot.
          </p>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-6 space-y-3">
          <span className="text-xs font-h uppercase tracking-widest text-[var(--jade)]">For Fleet Owners &amp; LSPs</span>
          <h2 className="text-2xl">Monetize every empty cubic meter on your deck</h2>
          <p className="text-sm text-[var(--ink-2)] leading-relaxed">
            Leaving Chakan or Nashik at 60% load wastes diesel and margin. Publish your remaining kg and CBM, or snap a photo of the empty truck bed for AI estimation — BoxBhar collects 25% upfront and settles 80% on departure.
          </p>
        </div>
      </section>

      {/* How it works (pinned scroll-driven snake timeline) */}
      <section id="how" ref={howRef} className="relative bg-[var(--paper-2)] border-y border-[var(--line)] min-h-[220vh]">
        <div className="sticky top-16 min-h-[calc(100vh-4rem)] flex items-center py-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 w-full">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <span className="text-xs font-h uppercase tracking-widest text-[var(--signal)]">Step by step</span>
                <h2 className="text-3xl mt-1">How BoxBhar works</h2>
              </div>
              <span className="text-xs text-[var(--muted)]">
                Scroll to trace 01 → 04 ({Math.round(howProgress * 100)}%)
              </span>
            </div>

            {/* Snake SVG connector (desktop) */}
            <div className="hidden lg:block relative mb-6">
              <svg viewBox="0 0 1000 90" className="w-full h-20 overflow-visible" aria-hidden="true">
                <path
                  d="M 110 45 C 200 10, 270 80, 365 45 C 460 10, 540 80, 635 45 C 730 10, 800 80, 890 45"
                  fill="none"
                  stroke="var(--line-2)"
                  strokeWidth="3"
                  strokeDasharray="6 6"
                />
                <path
                  d="M 110 45 C 200 10, 270 80, 365 45 C 460 10, 540 80, 635 45 C 730 10, 800 80, 890 45"
                  fill="none"
                  stroke="#EA580C"
                  strokeWidth="4"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray="100"
                  strokeDashoffset={100 - howProgress * 100}
                  style={{ transition: 'stroke-dashoffset 80ms linear' }}
                />
                {[
                  [110, 45, 0],
                  [365, 45, 0.28],
                  [635, 45, 0.56],
                  [890, 45, 0.84]
                ].map(([cx, cy, thresh], idx) => {
                  const active = howProgress >= thresh;
                  return (
                    <g key={idx}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={active ? 10 : 7}
                        fill={active ? '#EA580C' : 'var(--surface)'}
                        stroke={active ? '#EA580C' : 'var(--line-2)'}
                        strokeWidth="3"
                        style={{ transition: 'all 250ms ease' }}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                ['01', 'Search or AI-estimate', 'Match by route, cutoff, kg/CBM — or snap a cargo photo for instant AI box & volume estimation.'],
                ['02', 'Lock with 25% token', '15-minute exclusive hold while you pay 25%. Contacts unlock immediately after payment.'],
                ['03', 'OTP + photo loading', 'Driver verifies 4-digit pickup OTP, uploads 2–4 loading photos, and records actual scale weight.'],
                ['04', 'e-LR QR & e-POD', 'Digital Lorry Receipt with public QR is issued automatically; delivery OTP + e-POD triggers settlement.']
              ].map(([n, title, desc], idx) => {
                const active = howProgress >= idx * 0.25;
                return (
                  <div
                    key={n}
                    className={`bg-[var(--surface)] border rounded p-5 space-y-2 transition-all duration-500 ${
                      active
                        ? 'opacity-100 translate-y-0 scale-100 border-[var(--signal)]/60 shadow-lg'
                        : 'opacity-20 translate-y-6 scale-95 border-[var(--line)]'
                    }`}
                  >
                    <span
                      className={`inline-flex w-8 h-8 items-center justify-center rounded text-xs font-h transition-colors ${
                        active ? 'bg-[var(--signal)] text-white' : 'bg-[var(--steel)] text-white/70'
                      }`}
                    >
                      {n}
                    </span>
                    <h3 className="text-base pt-1">{title}</h3>
                    <p className="text-sm text-[var(--muted)] leading-relaxed">{desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Calculator */}
      <section id="calc" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 grid lg:grid-cols-2 gap-8 items-start">
        <div className="space-y-3">
          <span className="text-xs font-h uppercase tracking-widest text-[var(--signal)]">Transparent Pricing</span>
          <h2 className="text-3xl">Try the volumetric freight simulator</h2>
          <p className="text-sm text-[var(--ink-2)] leading-relaxed">
            BoxBhar uses the standard <strong>L × W × H (cm) ÷ 6000</strong> formula. Chargeable weight is the higher of actual gross weight and volumetric weight.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            {[
              ['len', 'Length (cm)'],
              ['wid', 'Width (cm)'],
              ['hei', 'Height (cm)'],
              ['qty', 'Box count'],
              ['kg', 'Actual weight (kg)'],
              ['rateKg', 'Rate / kg (₹)']
            ].map(([k, label]) => (
              <div key={k}>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">{label}</label>
                <input
                  type="number"
                  min="1"
                  className="bb-input num"
                  value={sim[k]}
                  onChange={(e) => setSim((s) => ({ ...s, [k]: Math.max(0, Number(e.target.value)) }))}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[var(--steel)] text-[var(--on-steel)] rounded p-6 border border-[var(--line-inv)] space-y-4">
          <div className="flex justify-between items-baseline">
            <span className="text-xs uppercase tracking-wider text-[var(--on-steel-mut)]">Estimated Total (incl. 18% GST)</span>
            <span className="text-3xl font-h text-[var(--signal)] num">{inr(total)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm border-t border-white/10 pt-4">
            <div><span className="text-[var(--on-steel-mut)] block text-xs">Volumetric weight</span><strong className="num">{volKg.toFixed(1)} kg</strong></div>
            <div><span className="text-[var(--on-steel-mut)] block text-xs">Volume</span><strong className="num">{cbm.toFixed(2)} CBM</strong></div>
            <div><span className="text-[var(--on-steel-mut)] block text-xs">Chargeable</span><strong className="num">{chargeable.toFixed(1)} kg ({byVol ? 'CBM' : 'KG'})</strong></div>
            <div><span className="text-[var(--on-steel-mut)] block text-xs">25% slot token</span><strong className="num text-emerald-300">{inr(token25)}</strong></div>
          </div>
          <SpecularButton
            size="md"
            radius={12}
            tint="#EA580C"
            tintOpacity={0.85}
            textColor="#ffffff"
            lineColor="#FFD4BC"
            baseColor="#A52E0C"
            className="w-full"
            onClick={() => navigate('/app')}
          >
            Book real truck space →
          </SpecularButton>
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="bg-[var(--paper-2)] border-y border-[var(--line)] py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid md:grid-cols-3 gap-6">
          {[
            ['Verified KYC & Fleet', 'GSTIN, PAN, IEC, RC, insurance, fitness & permits are verified before any transporter can list trips.'],
            ['Accuracy Score (0–100)', 'Weighted across capacity accuracy (40%), punctuality (35%), and fulfilment (25%). Below 50 suspends listings.'],
            ['Escrow-style Split Flow', '25% token locks space, 75% balance due only after verified loading photos, 80% advance released on departure.']
          ].map(([t, d]) => (
            <div key={t} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-2">
              <h3 className="text-lg">{t}</h3>
              <p className="text-sm text-[var(--muted)] leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-16 w-full">
        <h2 className="text-3xl mb-6">Frequently asked questions</h2>
        <div className="space-y-3">
          {FAQS.map(([q, a], idx) => (
            <div key={q} className="bg-[var(--surface)] border border-[var(--line)] rounded overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                className="w-full px-5 py-4 text-left font-h text-base flex justify-between items-center cursor-pointer"
              >
                <span>{q}</span>
                <span className="text-[var(--muted)]">{openFaq === idx ? '−' : '+'}</span>
              </button>
              {openFaq === idx && <div className="px-5 pb-4 text-sm text-[var(--ink-2)] leading-relaxed">{a}</div>}
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-[var(--steel)] text-[var(--on-steel-mut)] border-t border-[var(--line-inv)] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap justify-between items-center gap-4 text-xs">
          <span>© {new Date().getFullYear()} BoxBhar · Western Maharashtra Road-Freight Marketplace</span>
          <div className="flex gap-4">
            <Link to="/privacy" className="hover:text-white">Privacy</Link>
            <Link to="/terms" className="hover:text-white">Terms</Link>
            <Link to="/driver" className="hover:text-white">Driver</Link>
            <Link to="/team" className="hover:text-white">Team</Link>
          </div>
        </div>
      </footer>

      {/* Support Chat Widget */}
      <div className="fixed bottom-5 right-5 z-40">
        {!chatOpen ? (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="px-4 py-2.5 rounded-full bg-[var(--signal)] hover:bg-[var(--signal-2)] text-white text-sm font-semibold shadow-lg cursor-pointer flex items-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            Ask BoxBhar AI
          </button>
        ) : (
          <div className="w-80 sm:w-96 bg-[var(--surface)] border border-[var(--line)] rounded shadow-2xl overflow-hidden flex flex-col max-h-[460px]">
            <div className="bg-[var(--steel)] text-white px-4 py-3 flex justify-between items-center">
              <span className="font-h text-sm">BoxBhar Assistant</span>
              <button type="button" onClick={() => setChatOpen(false)} className="text-white/70 hover:text-white cursor-pointer">✕</button>
            </div>
            <div ref={chatBodyRef} className="p-3 space-y-2 overflow-y-auto flex-1 min-h-[220px] text-sm">
              {msgs.length === 0 && (
                <p className="text-[var(--muted)] text-xs">Ask about pricing, GSTIN/e-Way bill rules, or type "human" for BoxBhar Ops.</p>
              )}
              {msgs.map((m, i) => (
                <div
                  key={i}
                  className={`px-3 py-2 rounded max-w-[85%] ${
                    m.sender === 'visitor'
                      ? 'ml-auto bg-[var(--signal)] text-white'
                      : 'mr-auto bg-[var(--surface-2)] text-[var(--ink)]'
                  }`}
                  dangerouslySetInnerHTML={{ __html: formatChatHtml(m.text) }}
                />
              ))}
            </div>
            <form onSubmit={sendChat} className="p-2 border-t border-[var(--line)] flex gap-2">
              <input
                className="bb-input text-sm"
                placeholder="Ask a question..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
              />
              <button type="submit" disabled={sending} className="px-3 py-2 rounded bg-[var(--signal)] text-white text-xs font-semibold cursor-pointer">
                Send
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
