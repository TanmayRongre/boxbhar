import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import V1ShipperFlow from '../components/V1ShipperFlow';
import V1OpsPanel from '../components/V1OpsPanel';
import { Badge, CapBars, RouteLine, Skeleton } from '../components/AppShared';
import { Modal, Toast } from '../components/UI';
import { api, dt, fileToBase64, getToken, inr, openMedia, pickFile, rawFetch, setToken, uploadMedia } from '../lib/api';

const STEPS = ['DRAFT', 'SLOT_LOCKED', 'EWAY_VERIFIED', 'LOADED', 'IN_TRANSIT', 'DELIVERED', 'SETTLED'];

export default function Marketplace() {
  const [token, setTok] = useState(() => getToken());
  const [me, setMe] = useState(null);
  const [specs, setSpecs] = useState({});
  const [tab, setTab] = useState('');
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(Boolean(token));

  // Login state
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [code, setCode] = useState('');

  // Onboarding state
  const [ob, setOb] = useState({ role: 'TRADER', name: '', legal_name: '', gstin: '', pan: '', iec: '', hub: '', language: 'en', bank_account: '', upi_id: '' });

  // Trader Search & Book state
  const [sf, setSf] = useState({ origin: '', dest: '', kg: '', cbm: '', body: '', from: '', to: '', min_score: '' });
  const [trips, setTrips] = useState(null);
  const [bookingTrip, setBookingTrip] = useState(null);

  // Bookings & Detail
  const [bookings, setBookings] = useState([]);
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [lrDoc, setLrDoc] = useState(null);

  // LSP Fleet & Trips
  const [vehicles, setVehicles] = useState([]);
  const [myTrips, setMyTrips] = useState([]);
  const [aiSpaceModal, setAiSpaceModal] = useState(null);
  const [updateSpaceModal, setUpdateSpaceModal] = useState(null);
  const [driverModal, setDriverModal] = useState(null);

  // Admin
  const [adminLsps, setAdminLsps] = useState([]);
  const [adminLspDetail, setAdminLspDetail] = useState(null);
  const [disputes, setDisputes] = useState([]);
  const [overview, setOverview] = useState(null);

  const showToast = (m) => {
    setToast(m);
    setTimeout(() => setToast(''), 3500);
  };

  const wrap = (fn) => async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      if (e.status === 401) {
        logout();
        return;
      }
      showToast(e.message);
    }
  };

  function logout() {
    setToken(null);
    setTok(null);
    setMe(null);
    setTab('');
  }

  async function boot() {
    setLoading(true);
    try {
      const [m, sp] = await Promise.all([api('GET', '/me'), api('GET', '/vehicle-specs')]);
      setMe(m);
      setSpecs(sp);
      if (m.role) {
        const def = m.role === 'TRADER' ? 'search' : m.role === 'LSP' ? 'home' : 'queue';
        setTab((t) => t || def);
      }
    } catch (e) {
      if (e.status === 401) logout();
      else showToast(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) boot();
  }, [token]);

  useEffect(() => {
    if (!me?.role || !tab) return;
    if (tab === 'bookings') {
      api('GET', '/bookings').then(setBookings).catch((e) => showToast(e.message));
    } else if (tab === 'fleet') {
      api('GET', '/vehicles').then(setVehicles).catch((e) => showToast(e.message));
    } else if (tab === 'trips') {
      Promise.all([api('GET', '/trips/mine'), api('GET', '/vehicles')])
        .then(([t, v]) => {
          setMyTrips(t);
          setVehicles(v);
        })
        .catch((e) => showToast(e.message));
    } else if (tab === 'queue') {
      api('GET', '/admin/lsps').then(setAdminLsps).catch((e) => showToast(e.message));
    } else if (tab === 'disputes') {
      api('GET', '/admin/disputes').then(setDisputes).catch((e) => showToast(e.message));
    } else if (tab === 'overview') {
      api('GET', '/admin/overview').then(setOverview).catch((e) => showToast(e.message));
    }
  }, [tab, me?.role]);

  useEffect(() => {
    if (!detailId) {
      setDetail(null);
      return;
    }
    api('GET', '/bookings/' + detailId).then(setDetail).catch((e) => showToast(e.message));
  }, [detailId]);

  const sendOtp = wrap(async (e) => {
    e.preventDefault();
    const r = await rawFetch('/api/otp/send', 'POST', { phone: phone.trim() }, '');
    setOtpSent(true);
    if (r.devCode) setDevCode(r.devCode);
    showToast('Code sent.');
  });

  const verifyOtp = wrap(async (e) => {
    e.preventDefault();
    const r = await rawFetch('/api/otp/verify', 'POST', { phone: phone.trim(), code: code.trim() }, '');
    setToken(r.token);
    setTok(r.token);
  });

  const submitOnboarding = wrap(async (e) => {
    e.preventDefault();
    const r = await api('POST', '/onboarding', ob);
    showToast(r.role === 'trader' ? 'KYC: ' + r.kyc_status : 'Submitted for inspection.');
    await boot();
  });

  const tabs =
    me?.role === 'TRADER'
      ? [['search', 'Find space'], ['bookings', 'My bookings'], ['profile', 'Profile']]
      : me?.role === 'LSP'
      ? [['home', 'Dashboard'], ['fleet', 'Fleet'], ['trips', 'Trips'], ['bookings', 'Bookings']]
      : me?.role === 'ADMIN'
      ? [['queue', 'Inspections'], ['disputes', 'Disputes'], ['overview', 'Overview']]
      : [];

  if (me?.role === 'DRIVER') {
    return <Navigate to="/driver" replace />;
  }

  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <Navbar
        showCta={false}
        rightSlot={
          <>
            {me?.role && (
              <span className="hidden sm:inline text-xs font-semibold text-[var(--on-steel-mut)]">
                {me.name || me.phone} · {me.role}
              </span>
            )}
            {token && (
              <button
                type="button"
                onClick={logout}
                className="px-2.5 py-1 rounded text-xs font-semibold text-[var(--on-steel)] border border-white/20 hover:bg-white/10 cursor-pointer"
              >
                Log out
              </button>
            )}
          </>
        }
        subNav={
          tabs.length > 0 ? (
            <nav className="w-full px-4 sm:px-8 flex gap-1 overflow-x-auto border-t border-[var(--line-inv)]">
              {tabs.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setTab(k);
                    setBookingTrip(null);
                    setDetailId(null);
                    setAdminLspDetail(null);
                  }}
                  className={`px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                    tab === k
                      ? 'text-white border-[var(--signal)] bg-white/5'
                      : 'text-[var(--on-steel-mut)] border-transparent hover:text-white'
                  }`}
                >
                  {l}
                </button>
              ))}
            </nav>
          ) : null
        }
      />

      <main className="max-w-5xl mx-auto px-4 py-6 pb-20 space-y-5">
        {(!me || me.role === 'TRADER' || me.role === 'shipper') && (
          <V1ShipperFlow token={token} onLoginRequired={() => document.getElementById('bb-login')?.scrollIntoView({ behavior: 'smooth' })} />
        )}
        {(me?.role === 'ADMIN' || me?.role === 'admin') && (
          <V1OpsPanel token={token} />
        )}
        {loading && (
          <div className="max-w-md mx-auto bg-[var(--surface)] border border-[var(--line)] rounded p-6 space-y-3" role="status" aria-label="Loading">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {/* Login */}
        {!token && (
          <form id="bb-login" onSubmit={otpSent ? verifyOtp : sendOtp} className="max-w-md mx-auto bg-[var(--surface)] border border-[var(--line)] rounded p-6 space-y-4">
            <h1 className="text-2xl">Sign in with your mobile number</h1>
            <p className="text-sm text-[var(--muted)]">No password needed. We send a 6-digit code by SMS.</p>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Mobile number (10 digits)</label>
              <input className="bb-input num" maxLength={10} required placeholder="9876543210" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            {!otpSent ? (
              <button type="submit" className="px-4 py-2.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">Send code</button>
            ) : (
              <div className="space-y-3">
                {devCode && <div className="p-2.5 rounded bg-[var(--jade-wash)] text-[var(--jade)] text-xs font-semibold">Dev code: {devCode}</div>}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">6-digit code</label>
                  <input className="bb-input num" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} />
                </div>
                <div className="flex gap-2">
                  <button type="submit" className="px-4 py-2.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">Verify</button>
                  <button type="button" onClick={sendOtp} className="px-4 py-2.5 rounded border border-[var(--line-2)] text-sm font-semibold cursor-pointer">Resend</button>
                </div>
              </div>
            )}
          </form>
        )}

        {/* Onboarding */}
        {me && !me.role && (
          <form onSubmit={submitOnboarding} className="bg-[var(--surface)] border border-[var(--line)] rounded p-6 space-y-4">
            <h1 className="text-2xl">Create your account</h1>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">I am a</label>
                <select className="bb-select" value={ob.role} onChange={(e) => setOb({ ...ob, role: e.target.value })}>
                  <option value="TRADER">Trader / Exporter</option>
                  <option value="LSP">Transporter (logistics service provider)</option>
                </select>
              </div>
              <Field label="Your name" required value={ob.name} onChange={(v) => setOb({ ...ob, name: v })} />
              <Field label="Legal entity name" required value={ob.legal_name} onChange={(v) => setOb({ ...ob, legal_name: v })} />
              <Field label="GSTIN" required value={ob.gstin} onChange={(v) => setOb({ ...ob, gstin: v.toUpperCase() })} />
              <Field label="PAN" required value={ob.pan} onChange={(v) => setOb({ ...ob, pan: v.toUpperCase() })} />
              <Field label="Primary operating hub or MIDC zone" required value={ob.hub} onChange={(v) => setOb({ ...ob, hub: v })} />
              {ob.role === 'TRADER' ? (
                <Field label="IEC (if exporting)" value={ob.iec} onChange={(v) => setOb({ ...ob, iec: v.toUpperCase() })} />
              ) : (
                <>
                  <Field label="Bank account number" value={ob.bank_account} onChange={(v) => setOb({ ...ob, bank_account: v })} />
                  <Field label="UPI ID" value={ob.upi_id} onChange={(v) => setOb({ ...ob, upi_id: v })} />
                </>
              )}
            </div>
            <button type="submit" className="px-5 py-2.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">Create account</button>
          </form>
        )}

        {/* Demo banner */}
        {me?.role && me.integrations === 'mock' && (
          <div className="p-3 rounded bg-[var(--amber-wash)] text-[var(--amber)] border border-[var(--amber)]/30 text-xs font-semibold">
            Demo mode: payments, tax checks and vehicle checks are simulated. No real money moves.
          </div>
        )}

        {/* TRADER: Search */}
        {me?.role === 'TRADER' && tab === 'search' && !bookingTrip && (
          <SearchView
            me={me}
            sf={sf}
            setSf={setSf}
            trips={trips}
            onSearch={wrap(async (params = sf) => {
              const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
              setTrips(await api('GET', '/trips/search?' + q));
            })}
            onBook={setBookingTrip}
          />
        )}

        {/* TRADER: Book */}
        {me?.role === 'TRADER' && tab === 'search' && bookingTrip && (
          <BookView
            trip={bookingTrip}
            onBack={() => setBookingTrip(null)}
            onBooked={(id) => {
              setBookingTrip(null);
              setTab('bookings');
              setDetailId(id);
            }}
            showToast={showToast}
            wrap={wrap}
          />
        )}

        {/* TRADER: Profile */}
        {me?.role === 'TRADER' && tab === 'profile' && (
          <ProfileView me={me} onSaved={boot} showToast={showToast} wrap={wrap} />
        )}

        {/* BOOKINGS (Trader + LSP) */}
        {me?.role && tab === 'bookings' && !detailId && (
          <div className="space-y-3">
            <h2 className="text-2xl">Bookings</h2>
            {bookings.length === 0 ? (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 flex justify-between items-center">
                <span className="text-sm text-[var(--muted)]">No bookings yet.</span>
                {me.role === 'TRADER' && (
                  <button type="button" onClick={() => setTab('search')} className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Find space</button>
                )}
              </div>
            ) : (
              bookings.map((b) => (
                <div key={b.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4 flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <div className="font-h text-base">{b.route}</div>
                    <div className="text-xs text-[var(--muted)]">
                      {dt(b.created)} · {b.chargeable_kg} kg · {b.total_amount != null ? inr(b.total_amount) : b.lsp_base != null ? 'Your share ' + inr(b.lsp_base) : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={b.status === 'CANCELLED' ? 'r' : b.status === 'SETTLED' ? 'g' : 'o'}>{b.status}</Badge>
                    <button type="button" onClick={() => setDetailId(b.id)} className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Open</button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {me?.role && tab === 'bookings' && detailId && detail && (
          <BookingDetail
            b={detail}
            onBack={() => setDetailId(null)}
            onRefresh={() => api('GET', '/bookings/' + detailId).then(setDetail)}
            onOpenLr={async () => setLrDoc(await api('GET', `/bookings/${detailId}/lr`))}
            showToast={showToast}
            wrap={wrap}
          />
        )}

        {/* LSP: Dashboard */}
        {me?.role === 'LSP' && tab === 'home' && (
          <div className="space-y-4">
            <h2 className="text-2xl">Dashboard</h2>
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-sm">Inspection:</span>
                <Badge tone={me.lsp.inspection_status === 'VERIFIED' ? 'g' : me.lsp.inspection_status === 'PENDING_INSPECTION' ? 'o' : 'r'}>
                  {me.lsp.inspection_status.replace('_', ' ')}
                </Badge>
              </div>
              {me.lsp.inspection_status !== 'VERIFIED' && (
                <p className="text-xs text-[var(--muted)]">Add your vehicles and documents under Fleet. BoxBhar Ops will review them before you can publish trips.</p>
              )}
              <div className="text-sm">
                Data accuracy score: <strong className="num">{me.lsp.accuracy_score}</strong>
              </div>
              <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden max-w-md">
                <div className="h-full bg-[var(--jade)]" style={{ width: `${me.lsp.accuracy_score}%` }} />
              </div>
            </div>
          </div>
        )}

        {/* LSP: Fleet */}
        {me?.role === 'LSP' && tab === 'fleet' && (
          <FleetView
            vehicles={vehicles}
            specs={specs}
            onReload={() => api('GET', '/vehicles').then(setVehicles)}
            showToast={showToast}
            wrap={wrap}
          />
        )}

        {/* LSP: Trips */}
        {me?.role === 'LSP' && tab === 'trips' && (
          <TripsView
            trips={myTrips}
            vehicles={vehicles}
            specs={specs}
            onReload={() => api('GET', '/trips/mine').then(setMyTrips)}
            onAiSpace={wrap(async (t, useCamera = false) => {
              const f = await pickFile('image/*', useCamera ? 'environment' : undefined);
              if (!f) return;
              showToast('Analyzing empty truck space...');
              const x = await fileToBase64(f);
              const r = await api('POST', '/ai/analyze-space', {
                mode: 'truck_space',
                mime: x.mime,
                data: x.data,
                vehicle_type: t.vehicle.truck_type,
                body_type: t.body_type,
                total_cbm: t.total_cbm,
                total_kg: t.total_kg,
                free_cbm: t.free_cbm,
                free_kg: t.free_kg
              });
              setAiSpaceModal({ trip: t, res: r, free_kg: r.estimated_free_kg, free_cbm: r.estimated_free_cbm });
            })}
            onUpdateSpace={(t) => setUpdateSpaceModal({ trip: t, free_kg: t.free_kg, free_cbm: t.free_cbm })}
            onAssignDriver={(t) => setDriverModal({ trip: t, phone: t.driver_phone || '' })}
            showToast={showToast}
            wrap={wrap}
          />
        )}

        {/* ADMIN */}
        {me?.role === 'ADMIN' && tab === 'queue' && !adminLspDetail && (
          <div className="space-y-3">
            <h2 className="text-2xl">Transporter inspections</h2>
            {adminLsps.length === 0 ? (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 text-sm text-[var(--muted)]">No transporters yet.</div>
            ) : (
              adminLsps.map((l) => (
                <div key={l.user_id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4 flex justify-between items-center gap-3">
                  <div>
                    <div className="font-h text-base">{l.company_name}</div>
                    <div className="text-xs text-[var(--muted)]">{l.phone} · {l.vehicles} vehicles · {l.hub}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={l.inspection_status === 'VERIFIED' ? 'g' : l.inspection_status === 'PENDING_INSPECTION' ? 'o' : 'r'}>
                      {l.inspection_status}
                    </Badge>
                    <button
                      type="button"
                      onClick={wrap(async () => setAdminLspDetail(await api('GET', '/admin/lsps/' + l.user_id)))}
                      className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {me?.role === 'ADMIN' && tab === 'queue' && adminLspDetail && (
          <AdminInspectView
            lsp={adminLspDetail}
            specs={specs}
            onBack={() => setAdminLspDetail(null)}
            onDone={() => {
              setAdminLspDetail(null);
              api('GET', '/admin/lsps').then(setAdminLsps);
            }}
            showToast={showToast}
            wrap={wrap}
          />
        )}

        {me?.role === 'ADMIN' && tab === 'disputes' && (
          <DisputesView
            disputes={disputes}
            onReload={() => api('GET', '/admin/disputes').then(setDisputes)}
            showToast={showToast}
            wrap={wrap}
          />
        )}

        {me?.role === 'ADMIN' && tab === 'overview' && overview && (
          <div className="space-y-4">
            <h2 className="text-2xl">Overview</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                [inr(overview.gmv), 'Collected'],
                [overview.fill_rate_pct + '%', 'Weight fill rate'],
                [overview.fill_rate_cbm_pct + '%', 'Volume fill rate'],
                [overview.pending_inspections, 'Inspections waiting'],
                [overview.open_disputes, 'Open disputes']
              ].map(([k, l]) => (
                <div key={l} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4">
                  <div className="text-2xl font-h num">{k}</div>
                  <div className="text-xs text-[var(--muted)]">{l}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <Modal open={Boolean(aiSpaceModal)} onClose={() => setAiSpaceModal(null)}>
        {aiSpaceModal && (
          <div className="space-y-4">
            <h3 className="text-lg">AI Empty Space Estimate</h3>
            <div className="p-3 rounded bg-[var(--jade-wash)] text-[var(--jade)] text-xs space-y-1">
              <div className="font-semibold">
                {aiSpaceModal.res.estimated_free_pct}% free (~{aiSpaceModal.res.estimated_free_cbm} CBM / {aiSpaceModal.res.estimated_free_kg} kg) · {aiSpaceModal.res.source === 'groq_vision' ? 'Groq Vision' : 'Demo'}
              </div>
              <div><strong>Fits:</strong> {aiSpaceModal.res.suggested_cargo}</div>
              <div>{aiSpaceModal.res.fits_summary}</div>
            </div>
            <Field label="Free weight now (kg)" type="number" value={aiSpaceModal.free_kg} onChange={(v) => setAiSpaceModal({ ...aiSpaceModal, free_kg: v })} />
            <Field label="Free volume now (CBM)" type="number" value={aiSpaceModal.free_cbm} onChange={(v) => setAiSpaceModal({ ...aiSpaceModal, free_cbm: v })} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAiSpaceModal(null)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={wrap(async () => {
                  await api('PATCH', '/trips/' + aiSpaceModal.trip.id, { action: 'update_space', free_kg: +aiSpaceModal.free_kg, free_cbm: +aiSpaceModal.free_cbm });
                  setAiSpaceModal(null);
                  showToast('Trip space updated.');
                  api('GET', '/trips/mine').then(setMyTrips);
                })}
                className="px-4 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer"
              >
                Apply to trip
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(updateSpaceModal)} onClose={() => setUpdateSpaceModal(null)}>
        {updateSpaceModal && (
          <div className="space-y-3">
            <h3 className="text-lg">Update free space</h3>
            <Field label="Free weight (kg)" type="number" value={updateSpaceModal.free_kg} onChange={(v) => setUpdateSpaceModal({ ...updateSpaceModal, free_kg: v })} />
            <Field label="Free volume (CBM)" type="number" value={updateSpaceModal.free_cbm} onChange={(v) => setUpdateSpaceModal({ ...updateSpaceModal, free_cbm: v })} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setUpdateSpaceModal(null)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold">Cancel</button>
              <button
                type="button"
                onClick={wrap(async () => {
                  await api('PATCH', '/trips/' + updateSpaceModal.trip.id, { action: 'update_space', free_kg: +updateSpaceModal.free_kg, free_cbm: +updateSpaceModal.free_cbm });
                  setUpdateSpaceModal(null);
                  showToast('Done.');
                  api('GET', '/trips/mine').then(setMyTrips);
                })}
                className="px-4 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(driverModal)} onClose={() => setDriverModal(null)}>
        {driverModal && (
          <div className="space-y-3">
            <h3 className="text-lg">Assign driver</h3>
            <Field label="Driver mobile (10 digits)" value={driverModal.phone} onChange={(v) => setDriverModal({ ...driverModal, phone: v })} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDriverModal(null)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold">Cancel</button>
              <button
                type="button"
                onClick={wrap(async () => {
                  await api('PATCH', '/trips/' + driverModal.trip.id, { action: 'assign_driver', phone: driverModal.phone });
                  setDriverModal(null);
                  showToast('Driver assigned.');
                  api('GET', '/trips/mine').then(setMyTrips);
                })}
                className="px-4 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(lrDoc)} onClose={() => setLrDoc(null)} wide>
        {lrDoc && (
          <div className="space-y-4">
            <div className="flex justify-between items-start gap-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-[var(--muted)]">Digital Lorry Receipt</div>
                <h3 className="text-xl">{lrDoc.number}</h3>
                <p className="text-xs text-[var(--muted)] mt-1">Carrier: {lrDoc.carrier} · Route: {lrDoc.route}</p>
              </div>
              <img src={lrDoc.qr} alt="QR" className="w-24 h-24 border border-[var(--line)] bg-white p-1 rounded" />
            </div>
            <div className="text-xs space-y-1 border-t border-[var(--line)] pt-3">
              <div><strong>Consignor:</strong> {lrDoc.consignor.name} ({lrDoc.consignor.gstin})</div>
              <div><strong>Consignee:</strong> {lrDoc.consignee.name} ({lrDoc.consignee.address})</div>
              <div><strong>Cargo:</strong> {lrDoc.chargeable_kg} kg · {lrDoc.box_count} boxes · {inr(lrDoc.cargo_value)}</div>
              <div><strong>Vehicle / Driver:</strong> {lrDoc.vehicle} / {lrDoc.driver_mobile || '-'}</div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLrDoc(null)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold">Close</button>
              <button type="button" onClick={() => window.print()} className="px-4 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold">Print / Save PDF</button>
            </div>
          </div>
        )}
      </Modal>

      <Toast message={toast} />
    </div>
  );
}

function Field({ label, type = 'text', value, onChange, required, placeholder }) {
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">{label}</label>
      <input
        className="bb-input"
        type={type}
        required={required}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function SearchView({ me, sf, setSf, trips, onSearch, onBook }) {
  return (
    <div className="space-y-4">
      <h2 className="text-2xl">Find space on a truck</h2>
      {me.kyc_status !== 'VERIFIED' && (
        <div className="p-3 rounded bg-[var(--alarm-wash)] text-[var(--alarm)] text-xs font-semibold">
          Your KYC needs attention before you can book. Open Profile.
        </div>
      )}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Popular routes:</span>
          {[['Pune MIDC', 'JNPT'], ['Nashik', 'JNPT'], ['Kolhapur', 'Pipavav']].map(([o, d]) => (
            <button
              key={o + d}
              type="button"
              onClick={() => {
                const next = { ...sf, origin: o, dest: d };
                setSf(next);
                onSearch(next);
              }}
              className="px-2.5 py-1 rounded-full border border-[var(--line-2)] text-xs font-semibold hover:border-[var(--signal)] cursor-pointer"
            >
              {o} → {d}
            </button>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="From" value={sf.origin} onChange={(v) => setSf({ ...sf, origin: v })} />
          <Field label="To" value={sf.dest} onChange={(v) => setSf({ ...sf, dest: v })} />
          <Field label="Weight needed (kg)" type="number" value={sf.kg} onChange={(v) => setSf({ ...sf, kg: v })} />
          <Field label="Volume needed (CBM)" type="number" value={sf.cbm} onChange={(v) => setSf({ ...sf, cbm: v })} />
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onSearch(sf)} className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">Search</button>
          <button
            type="button"
            onClick={() => {
              const empty = { origin: '', dest: '', kg: '', cbm: '', body: '', from: '', to: '', min_score: '' };
              setSf(empty);
              onSearch(empty);
            }}
            className="px-4 py-2 rounded border border-[var(--line-2)] text-sm font-semibold cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {trips && (
        <div className="space-y-3">
          {trips.length === 0 ? (
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 text-sm text-[var(--muted)]">No trucks match. Try fewer filters.</div>
          ) : (
            trips.map((t) => (
              <div key={t.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h3 className="text-lg">{t.company_name}</h3>
                  <div className="flex gap-1.5">
                    {t.verified_accurate && <Badge tone="g">Verified Accurate</Badge>}
                    <Badge>Verified LSP</Badge>
                    <Badge tone="o">Score {t.accuracy_score}</Badge>
                  </div>
                </div>
                <RouteLine stops={t.stops} origin={t.origin_hub} dest={t.dest_hub} />
                <p className="text-xs text-[var(--muted)]">
                  {t.vehicle.truck_type.replace('_', ' ')} · {t.body_type.toLowerCase()} body · departs {dt(t.departure_at)} (cutoff {dt(t.cutoff_at)})
                </p>
                <CapBars freeKg={t.free_kg} totalKg={t.total_kg} freeCbm={t.free_cbm} totalCbm={t.total_cbm} />
                <div className="flex justify-between items-center pt-1">
                  <span className="text-sm num">
                    <strong>{inr(t.all_in_rate_per_kg)}/kg</strong> incl. GST{t.rate_per_cbm ? ` · ${inr(t.rate_per_cbm)}/CBM` : ''}
                  </span>
                  <button type="button" onClick={() => onBook(t)} className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">
                    Book space
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function BookView({ trip, onBack, onBooked, showToast, wrap }) {
  const [boxes, setBoxes] = useState([{ length_cm: '', width_cm: '', height_cm: '', qty: '' }]);
  const [actualKg, setActualKg] = useState('');
  const [cargoValue, setCargoValue] = useState('');
  const [routeType, setRouteType] = useState('DOMESTIC');
  const [gstMode, setGstMode] = useState('FORWARD');
  const [consignee, setConsignee] = useState({ name: '', gstin: '', phone: '', address: '' });
  const [pickupAddress, setPickupAddress] = useState('');
  const [decl, setDecl] = useState(false);
  const [quote, setQuote] = useState(null);
  const [aiRes, setAiRes] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  const payload = {
    trip_id: trip.id,
    boxes: boxes.map((b) => ({ length_cm: +b.length_cm, width_cm: +b.width_cm, height_cm: +b.height_cm, qty: +b.qty })),
    actual_kg: +actualKg || 0,
    cargo_value: +cargoValue || 0,
    route_type: routeType,
    gst_mode: gstMode,
    pickup_address: pickupAddress,
    consignee,
    declaration: decl
  };

  useEffect(() => {
    const t = setTimeout(() => {
      api('POST', '/quote/booking', payload).then(setQuote).catch(() => setQuote(null));
    }, 250);
    return () => clearTimeout(t);
  }, [boxes, actualKg, gstMode]);

  const analyzePhoto = wrap(async (useCamera = false) => {
    const f = await pickFile('image/*', useCamera ? 'environment' : undefined);
    if (!f) return;
    setAnalyzing(true);
    try {
      const x = await fileToBase64(f);
      const r = await api('POST', '/ai/analyze-space', {
        mode: 'cargo',
        mime: x.mime,
        data: x.data,
        vehicle_type: trip.vehicle?.truck_type,
        body_type: trip.body_type,
        total_cbm: trip.total_cbm,
        total_kg: trip.total_kg,
        free_cbm: trip.free_cbm,
        free_kg: trip.free_kg
      });
      setAiRes(r);
      if (r.avg_box_cm) {
        setBoxes((prev) => [
          {
            length_cm: r.avg_box_cm.length_cm,
            width_cm: r.avg_box_cm.width_cm,
            height_cm: r.avg_box_cm.height_cm,
            qty: r.estimated_boxes
          },
          ...prev.slice(1)
        ]);
      }
      setActualKg(String(r.estimated_kg));
      showToast('Cargo estimated & pre-filled.');
    } finally {
      setAnalyzing(false);
    }
  });

  const reserve = wrap(async (e) => {
    e.preventDefault();
    const r = await api('POST', '/bookings', payload);
    onBooked(r.id);
  });

  return (
    <form onSubmit={reserve} className="space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl">Book: {trip.origin_hub} → {trip.dest_hub}</h2>
          <p className="text-xs text-[var(--muted)]">Truck free: <strong>{trip.free_kg} kg</strong> · <strong>{trip.free_cbm} CBM</strong> · 15-minute hold</p>
        </div>
        <button type="button" onClick={onBack} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Back</button>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="text-base">Cargo dimensions &amp; weight</h3>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => analyzePhoto(true)} disabled={analyzing} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold hover:border-[var(--signal)] cursor-pointer">
                  {analyzing ? 'Analyzing...' : 'Camera (AI)'}
                </button>
                <button type="button" onClick={() => analyzePhoto(false)} disabled={analyzing} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold hover:border-[var(--signal)] cursor-pointer">
                  {analyzing ? 'Analyzing...' : 'Upload photo (AI)'}
                </button>
              </div>
            </div>
            {aiRes && (
              <div className={`p-3 rounded text-xs ${aiRes.fits === false ? 'bg-[var(--alarm-wash)] text-[var(--alarm)]' : 'bg-[var(--jade-wash)] text-[var(--jade)]'}`}>
                <strong>AI Estimate ({aiRes.source === 'groq_vision' ? 'Groq Vision' : 'Demo'} · {aiRes.confidence}):</strong> {aiRes.cargo_type} · ~{aiRes.estimated_boxes} boxes · <strong>{aiRes.estimated_cbm} CBM</strong> · <strong>{aiRes.estimated_kg} kg</strong>
                <div className="mt-1 opacity-90">
                  {aiRes.fits_summary}
                  {aiRes.remaining_cbm != null && ` · Space left on truck: ${aiRes.remaining_cbm} CBM / ${aiRes.remaining_kg} kg`}
                </div>
              </div>
            )}
            {boxes.map((bx, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-2">
                {[['length_cm', 'L (cm)'], ['width_cm', 'W (cm)'], ['height_cm', 'H (cm)'], ['qty', 'Qty']].map(([k, l]) => (
                  <Field
                    key={k}
                    label={l}
                    type="number"
                    value={bx[k]}
                    onChange={(v) => setBoxes((p) => p.map((item, i) => (i === idx ? { ...item, [k]: v } : item)))}
                  />
                ))}
              </div>
            ))}
            <button type="button" onClick={() => setBoxes((p) => [...p, { length_cm: '', width_cm: '', height_cm: '', qty: '' }])} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">
              + Add another box size
            </button>
            <div className="grid sm:grid-cols-2 gap-3 pt-2">
              <Field label="Total actual weight (kg)" type="number" required value={actualKg} onChange={setActualKg} />
              <Field label="Declared cargo value (₹)" type="number" required value={cargoValue} onChange={setCargoValue} />
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Shipment type</label>
                <select className="bb-select" value={routeType} onChange={(e) => setRouteType(e.target.value)}>
                  <option value="DOMESTIC">Domestic</option>
                  <option value="EXIM">Export / import (needs IEC)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">GST</label>
                <select className="bb-select" value={gstMode} onChange={(e) => setGstMode(e.target.value)}>
                  <option value="FORWARD">Forward charge (18%)</option>
                  <option value="RCM">Reverse charge</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
            <h3 className="text-base">Consignee &amp; pickup</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Consignee name" required value={consignee.name} onChange={(v) => setConsignee({ ...consignee, name: v })} />
              <Field label="Consignee GSTIN (optional)" value={consignee.gstin} onChange={(v) => setConsignee({ ...consignee, gstin: v })} />
              <Field label="Consignee phone (optional)" value={consignee.phone} onChange={(v) => setConsignee({ ...consignee, phone: v })} />
              <Field label="Delivery address" required value={consignee.address} onChange={(v) => setConsignee({ ...consignee, address: v })} />
              <Field label="Pickup address" value={pickupAddress} onChange={setPickupAddress} />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-24">
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-base">Live Quote</h3>
              <Badge tone="o">15m Hold</Badge>
            </div>
            {!quote ? (
              <p className="text-xs text-[var(--muted)]">Enter your cargo dimensions and weight to see the price.</p>
            ) : (
              <div className="text-sm space-y-1.5">
                <div className="flex justify-between"><span className="text-[var(--muted)]">Volumetric</span><span className="num">{quote.volumetric_kg} kg</span></div>
                <div className="flex justify-between"><span className="text-[var(--muted)]">Chargeable ({quote.basis})</span><strong className="num">{quote.chargeable_kg} kg</strong></div>
                <div className="flex justify-between"><span className="text-[var(--muted)]">Base freight + fees</span><span className="num">{inr(quote.base_freight + quote.fees)}</span></div>
                <div className="flex justify-between"><span className="text-[var(--muted)]">GST</span><span className="num">{inr(quote.gst)}</span></div>
                <div className="flex justify-between border-t border-[var(--line)] pt-2 text-base font-h"><span>Total</span><span className="num">{inr(quote.total)}</span></div>
                <div className="flex justify-between text-xs text-[var(--jade)] font-semibold"><span>25% token to lock slot</span><span className="num">{inr(quote.total * 0.25)}</span></div>
              </div>
            )}
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
            <label className="flex items-start gap-2 text-xs text-[var(--ink-2)] cursor-pointer">
              <input type="checkbox" checked={decl} onChange={(e) => setDecl(e.target.checked)} className="mt-0.5" />
              <span>I certify that this cargo contains non-hazardous, non-restricted commercial goods compliant with national transport laws.</span>
            </label>
            <button type="submit" disabled={!decl} className="w-full py-2.5 rounded bg-[var(--signal)] disabled:opacity-40 text-white text-sm font-semibold cursor-pointer">
              Reserve space (15-minute hold)
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function ProfileView({ me, onSaved, showToast, wrap }) {
  const [f, setF] = useState({ legal_name: me.legal_name || '', gstin: me.gstin || '', pan: me.pan || '', iec: me.iec || '' });
  const save = wrap(async (e) => {
    e.preventDefault();
    const r = await api('PUT', '/trader/kyc', f);
    showToast('KYC: ' + r.kyc_status);
    onSaved();
  });
  return (
    <form onSubmit={save} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-2xl">Profile</h2>
        <Badge tone={me.kyc_status === 'VERIFIED' ? 'g' : 'r'}>{me.kyc_status}</Badge>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Legal entity name" value={f.legal_name} onChange={(v) => setF({ ...f, legal_name: v })} />
        <Field label="GSTIN" value={f.gstin} onChange={(v) => setF({ ...f, gstin: v.toUpperCase() })} />
        <Field label="PAN" value={f.pan} onChange={(v) => setF({ ...f, pan: v.toUpperCase() })} />
        <Field label="IEC" value={f.iec} onChange={(v) => setF({ ...f, iec: v.toUpperCase() })} />
      </div>
      <button type="submit" className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">Re-check my details</button>
    </form>
  );
}

function BookingDetail({ b, onBack, onRefresh, onOpenLr, showToast, wrap }) {
  const T = b.view === 'TRADER';
  const L = b.view === 'LSP';
  const [ewayNo, setEwayNo] = useState('');
  const [ewayFile, setEwayFile] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [chatText, setChatText] = useState('');

  useEffect(() => {
    if (b.status === 'CANCELLED' || b.view === 'ADMIN') return;
    let ok = true;
    const load = () => api('GET', `/bookings/${b.id}/chat`).then((m) => ok && setMsgs(m)).catch(() => {});
    load();
    const id = setInterval(load, 4000);
    return () => { ok = false; clearInterval(id); };
  }, [b.id, b.status]);

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl">{b.trip.origin_hub} → {b.trip.dest_hub}</h2>
        <button type="button" onClick={onBack} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">All bookings</button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STEPS.map((s, idx) => (
          <span key={s} className={`px-2 py-1 rounded text-[11px] font-semibold ${idx <= STEPS.indexOf(b.status) ? 'bg-[var(--signal)] text-[var(--on-signal)]' : 'bg-[var(--surface-2)] text-[var(--muted)]'}`}>
            {s.replace('_', ' ')}
          </span>
        ))}
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 text-sm space-y-1.5">
        <div><strong>Transporter:</strong> {b.lsp_name} · <strong>Vehicle:</strong> {b.trip.vehicle.reg_number}</div>
        <div><strong>Boxes:</strong> {b.box_count} · {b.cbm} CBM · <strong>Chargeable:</strong> {b.chargeable_kg} kg</div>
        <div><strong>Consignee:</strong> {b.consignee.name}, {b.consignee.address}</div>
        <div className="font-h text-base pt-1">{T ? `Total: ${inr(b.total_amount)}` : `Your share: ${inr(b.lsp_base)}`}</div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
        {T && b.status === 'DRAFT' && (
          <div className="flex flex-wrap gap-2 items-center">
            <button type="button" onClick={wrap(async () => { await api('POST', `/bookings/${b.id}/pay`, { stage: 'TOKEN' }); showToast('Slot locked.'); onRefresh(); })} className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">
              Pay 25% token ({inr(b.token_due)})
            </button>
            <button type="button" onClick={wrap(async () => { await api('POST', `/bookings/${b.id}/cancel`); onRefresh(); })} className="px-3 py-2 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">
              Cancel
            </button>
          </div>
        )}
        {T && b.status === 'SLOT_LOCKED' && (
          <form onSubmit={wrap(async (e) => {
            e.preventDefault();
            const fid = ewayFile ? await uploadMedia('EWAY_DOC', b.id, ewayFile) : undefined;
            await api('POST', `/bookings/${b.id}/eway`, { number: ewayNo, file_id: fid });
            showToast('e-Way bill verified.');
            onRefresh();
          })} className="flex flex-wrap gap-2 items-end">
            <Field label={`e-Way bill ${b.cargo_value > 50000 ? '(required)' : '(optional)'}`} value={ewayNo} onChange={setEwayNo} />
            <button type="button" onClick={async () => setEwayFile(await pickFile())} className="px-3 py-2.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">
              {ewayFile ? ewayFile.name : 'Attach file'}
            </button>
            <button type="submit" className="px-4 py-2.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Verify e-Way bill</button>
          </form>
        )}
        {T && b.status === 'EWAY_VERIFIED' && (
          <div className="space-y-3">
            <div className="p-3 rounded bg-[var(--amber-wash)] text-[var(--amber)] text-xs font-semibold flex flex-wrap justify-between gap-2">
              <span>Pickup OTP: <strong>{b.pickup_otp}</strong> · Delivery OTP: <strong>{b.delivery_otp}</strong></span>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(b.pickup_otp); showToast('OTP copied.'); }} className="underline cursor-pointer">Copy pickup OTP</button>
            </div>
            {b.loading_submitted ? (
              <button type="button" onClick={wrap(async () => { await api('POST', `/bookings/${b.id}/pay`, { stage: 'BALANCE' }); showToast('Balance paid.'); onRefresh(); })} className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">
                Pay balance ({inr(b.balance_due)})
              </button>
            ) : (
              <p className="text-xs text-[var(--muted)]">Waiting for driver to record loading.</p>
            )}
          </div>
        )}
        {L && b.status === 'LOADED' && (
          <button type="button" onClick={wrap(async () => { await api('POST', `/bookings/${b.id}/depart`); onRefresh(); })} className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">
            Mark departed
          </button>
        )}
        {b.lr_number && (
          <button type="button" onClick={onOpenLr} className="px-4 py-2 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">
            View lorry receipt {b.lr_number}
          </button>
        )}
      </div>

      {b.status !== 'CANCELLED' && b.view !== 'ADMIN' && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
          <h3 className="text-base">Chat</h3>
          <div className="space-y-2 max-h-60 overflow-y-auto text-sm">
            {msgs.map((m, i) => (
              <div key={i} className={`px-3 py-2 rounded max-w-[80%] ${m.mine ? 'ml-auto bg-[var(--signal)] text-[var(--on-signal)]' : 'bg-[var(--surface-2)]'}`}>
                {m.kind === 'LOCATION' ? (
                  <a target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lng}#map=15/${m.lat}/${m.lng}`} className="underline">📍 Location pin</a>
                ) : m.text}
              </div>
            ))}
          </div>
          <form onSubmit={wrap(async (e) => { e.preventDefault(); if (!chatText.trim()) return; const r = await api('POST', `/bookings/${b.id}/chat`, { text: chatText }); setChatText(''); if (r.masked) showToast('Contacts hidden until slot lock.'); })} className="flex gap-2">
            <input className="bb-input text-sm" placeholder="Type a message" value={chatText} onChange={(e) => setChatText(e.target.value)} />
            <button type="submit" className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Send</button>
          </form>
        </div>
      )}
    </div>
  );
}

function FleetView({ vehicles, specs, onReload, showToast, wrap }) {
  const [f, setF] = useState({ reg_number: '', truck_type: Object.keys(specs)[0] || 'EICHER_14FT', max_weight_kg: '', max_volume_cbm: '', insurance_policy: '', insurance_expiry: '' });
  const [info, setInfo] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [docs, setDocs] = useState({});

  const fetchReg = wrap(async () => {
    if (!f.reg_number.trim()) return showToast('Enter a registration number first.');
    setFetching(true);
    try {
      const v = await api('GET', '/vehicles/lookup?reg=' + encodeURIComponent(f.reg_number.trim()));
      setF((p) => ({ ...p, reg_number: v.reg_number, truck_type: v.truck_type, max_weight_kg: v.max_weight_kg, max_volume_cbm: v.max_volume_cbm }));
      setInfo(v);
      showToast('Vehicle details auto-filled.');
    } finally {
      setFetching(false);
    }
  });

  const save = wrap(async (e) => {
    e.preventDefault();
    const T = { rc: 'RC_DOC', insurance: 'INSURANCE_DOC', fitness: 'FITNESS_DOC', permit: 'PERMIT_DOC', dl: 'DL_DOC' };
    const d = {};
    for (const k of Object.keys(docs)) d[k] = await uploadMedia(T[k], null, docs[k]);
    await api('POST', '/vehicles', { ...f, max_weight_kg: +f.max_weight_kg, max_volume_cbm: +f.max_volume_cbm, docs: d });
    showToast('Vehicle saved.');
    setF({ reg_number: '', truck_type: Object.keys(specs)[0] || 'EICHER_14FT', max_weight_kg: '', max_volume_cbm: '', insurance_policy: '', insurance_expiry: '' });
    setInfo(null);
    setDocs({});
    onReload();
  });

  return (
    <div className="space-y-4">
      <h2 className="text-2xl">Fleet</h2>
      {vehicles.map((v) => (
        <div key={v.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4 flex flex-wrap justify-between items-center gap-2">
          <div className="text-sm">
            <strong>{v.reg_number}</strong> · {specs[v.truck_type]?.label || v.truck_type} · {v.max_weight_kg} kg · {v.max_volume_cbm} CBM · ins until {v.insurance_expiry}
          </div>
          <div className="flex gap-1.5">
            {Object.entries(v.docs || {}).map(([k, id]) => (
              <button key={k} type="button" onClick={() => openMedia(id)} className="px-2 py-1 rounded border border-[var(--line-2)] text-xs cursor-pointer">{k.toUpperCase()}</button>
            ))}
          </div>
        </div>
      ))}

      <form onSubmit={save} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-4">
        <h3 className="text-base">Add a vehicle</h3>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Registration number</label>
          <div className="flex gap-2">
            <input className="bb-input" required placeholder="MH12AB1234" value={f.reg_number} onChange={(e) => setF({ ...f, reg_number: e.target.value.toUpperCase() })} />
            <button type="button" onClick={fetchReg} disabled={fetching} className="px-4 py-2 rounded border border-[var(--line-2)] text-xs font-semibold whitespace-nowrap cursor-pointer">
              {fetching ? 'Fetching...' : 'Fetch details'}
            </button>
          </div>
          {info && (
            <div className="mt-2 text-xs flex flex-wrap items-center gap-2">
              <Badge tone="g">{info.rc_status}</Badge>
              <strong>{info.make_model}</strong> · {info.body_type} body · GVW {Number(info.gvw_kg).toLocaleString('en-IN')} kg · {info.source === 'mock_vahan' ? 'Demo Vahan' : 'Live RC'}
            </div>
          )}
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Vehicle type</label>
            <select className="bb-select" value={f.truck_type} onChange={(e) => setF({ ...f, truck_type: e.target.value })}>
              {Object.entries(specs).map(([k, s]) => (
                <option key={k} value={k}>{s.label} (max {s.kg} kg, {s.cbm} CBM)</option>
              ))}
            </select>
          </div>
          <Field label="Usable weight (kg)" type="number" required value={f.max_weight_kg} onChange={(v) => setF({ ...f, max_weight_kg: v })} />
          <Field label="Usable volume (CBM)" type="number" required value={f.max_volume_cbm} onChange={(v) => setF({ ...f, max_volume_cbm: v })} />
          <Field label="Insurance policy number" value={f.insurance_policy} onChange={(v) => setF({ ...f, insurance_policy: v })} />
          <Field label="Insurance valid until" type="date" required value={f.insurance_expiry} onChange={(v) => setF({ ...f, insurance_expiry: v })} />
        </div>
        <div className="flex flex-wrap gap-2">
          {[['rc', 'RC copy'], ['insurance', 'Insurance'], ['fitness', 'Fitness'], ['permit', 'Permit'], ['dl', 'Driver licence']].map(([k, l]) => (
            <button key={k} type="button" onClick={async () => { const fl = await pickFile(); if (fl) setDocs((p) => ({ ...p, [k]: fl })); }} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs cursor-pointer">
              {docs[k] ? `${l}: ${docs[k].name}` : l}
            </button>
          ))}
        </div>
        <button type="submit" className="px-5 py-2.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">Save vehicle</button>
      </form>
    </div>
  );
}

function TripsView({ trips = [], vehicles = [], specs = {}, onReload, onAiSpace, onUpdateSpace, onAssignDriver, showToast, wrap }) {
  const safeTrips = Array.isArray(trips) ? trips : [];
  const safeVehicles = Array.isArray(vehicles) ? vehicles : [];
  const safeSpecs = specs || {};
  const [f, setF] = useState({ vehicle_id: safeVehicles[0]?.id || '', origin_hub: '', dest_hub: '', stops: '', departure_at: '', cutoff_at: '', total_kg: '', total_cbm: '', rate_per_kg: '', rate_per_cbm: '', body_type: 'CLOSED', driver_phone: '' });

  useEffect(() => {
    if (!f.vehicle_id && safeVehicles[0]?.id) setF((p) => ({ ...p, vehicle_id: safeVehicles[0].id }));
  }, [vehicles]);

  const publish = wrap(async (e) => {
    e.preventDefault();
    await api('POST', '/trips', {
      ...f,
      stops: f.stops ? f.stops.split(',').map((s) => s.trim()).filter(Boolean) : [],
      departure_at: new Date(f.departure_at).getTime(),
      cutoff_at: new Date(f.cutoff_at).getTime(),
      total_kg: +f.total_kg,
      total_cbm: +f.total_cbm,
      rate_per_kg: +f.rate_per_kg,
      rate_per_cbm: f.rate_per_cbm ? +f.rate_per_cbm : undefined
    });
    showToast('Trip published.');
    onReload();
  });

  return (
    <div className="space-y-4">
      <h2 className="text-2xl">Trips</h2>
      {safeTrips.map((t) => (
        <div key={t.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-2">
          <div className="flex justify-between items-center">
            <strong className="font-h">{t.vehicle?.reg_number || t.vehicle_id || 'Vehicle'}</strong>
            <Badge tone={t.status === 'OPEN' ? 'g' : 'o'}>{t.status}</Badge>
          </div>
          <RouteLine stops={t.stops} origin={t.origin_hub} dest={t.dest_hub} />
          <p className="text-xs text-[var(--muted)]">Departs {dt(t.departure_at)} · cutoff {dt(t.cutoff_at)} · driver {t.driver_phone || 'not assigned'}</p>
          <CapBars freeKg={t.free_kg} totalKg={t.total_kg} freeCbm={t.free_cbm} totalCbm={t.total_cbm} />
          {!['DEPARTED', 'CANCELLED'].includes(t.status) && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => onAiSpace(t, true)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold hover:border-[var(--signal)] cursor-pointer">Camera space (AI)</button>
              <button type="button" onClick={() => onAiSpace(t, false)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold hover:border-[var(--signal)] cursor-pointer">Upload space (AI)</button>
              <button type="button" onClick={() => onUpdateSpace(t)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Update space</button>
              <button type="button" onClick={wrap(async () => { await api('PATCH', '/trips/' + t.id, { action: 'mark_full' }); onReload(); })} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Mark full</button>
              <button type="button" onClick={() => onAssignDriver(t)} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Assign driver</button>
              <button type="button" onClick={wrap(async () => { await api('PATCH', '/trips/' + t.id, { action: 'mark_departed' }); onReload(); })} className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Mark departed</button>
              <button type="button" onClick={wrap(async () => { await api('PATCH', '/trips/' + t.id, { action: 'cancel' }); onReload(); })} className="px-3 py-1.5 rounded bg-[var(--alarm)] text-[var(--on-alarm)] text-xs font-semibold cursor-pointer">Cancel trip</button>
            </div>
          )}
        </div>
      ))}

      <form onSubmit={publish} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-4">
        <h3 className="text-base">Publish a trip</h3>
        {safeVehicles.length === 0 ? (
          <p className="text-xs text-[var(--alarm)] font-semibold">Add a vehicle first in Fleet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">Vehicle</label>
              <select className="bb-select" value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>
                {safeVehicles.map((v) => <option key={v.id} value={v.id}>{v.reg_number} ({safeSpecs[v.truck_type]?.label || v.truck_type})</option>)}
              </select>
            </div>
            <Field label="Origin hub / MIDC" required value={f.origin_hub} onChange={(v) => setF({ ...f, origin_hub: v })} />
            <Field label="Destination hub / port" required value={f.dest_hub} onChange={(v) => setF({ ...f, dest_hub: v })} />
            <Field label="Departure" type="datetime-local" required value={f.departure_at} onChange={(v) => setF({ ...f, departure_at: v })} />
            <Field label="Hard cutoff" type="datetime-local" required value={f.cutoff_at} onChange={(v) => setF({ ...f, cutoff_at: v })} />
            <Field label="Usable weight (kg)" type="number" required value={f.total_kg} onChange={(v) => setF({ ...f, total_kg: v })} />
            <Field label="Usable volume (CBM)" type="number" required value={f.total_cbm} onChange={(v) => setF({ ...f, total_cbm: v })} />
            <Field label="Rate per kg (₹)" type="number" required value={f.rate_per_kg} onChange={(v) => setF({ ...f, rate_per_kg: v })} />
            <Field label="Rate per CBM (₹)" type="number" value={f.rate_per_cbm} onChange={(v) => setF({ ...f, rate_per_cbm: v })} />
            <Field label="Driver mobile" value={f.driver_phone} onChange={(v) => setF({ ...f, driver_phone: v })} />
          </div>
        )}
        <button type="submit" disabled={safeVehicles.length === 0} className="px-5 py-2.5 rounded bg-[var(--signal)] disabled:opacity-40 text-white text-sm font-semibold cursor-pointer">
          Publish trip
        </button>
      </form>
    </div>
  );
}

function AdminInspectView({ lsp, specs, onBack, onDone, showToast, wrap }) {
  const [reason, setReason] = useState(lsp.review_reason || '');
  const [notes, setNotes] = useState(lsp.notes || '');
  const review = wrap(async (action) => {
    await api('POST', `/admin/lsps/${lsp.user_id}/review`, { action, reason, notes });
    showToast('Saved.');
    onDone();
  });
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl">{lsp.company_name}</h2>
        <button type="button" onClick={onBack} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Back</button>
      </div>
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 text-sm">
        Hub: {lsp.hub} · GSTIN: {lsp.gstin} · PAN: {lsp.pan} · Status: {lsp.inspection_status}
      </div>
      {lsp.vehicles.map((v) => (
        <div key={v.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4 text-sm flex justify-between items-center">
          <span><strong>{v.reg_number}</strong> · {specs[v.truck_type]?.label || v.truck_type} · {v.max_weight_kg} kg / {v.max_volume_cbm} CBM</span>
          <div className="flex gap-1.5">
            {Object.entries(v.docs || {}).map(([k, m]) => (
              <button key={k} type="button" onClick={() => openMedia(m)} className="px-2 py-1 rounded border border-[var(--line-2)] text-xs cursor-pointer">Open {k.toUpperCase()}</button>
            ))}
          </div>
        </div>
      ))}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
        <Field label="Reason (if requesting changes)" value={reason} onChange={setReason} />
        <Field label="Internal notes" value={notes} onChange={setNotes} />
        <div className="flex gap-2">
          <button type="button" onClick={() => review('APPROVE')} className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Approve</button>
          <button type="button" onClick={() => review('ACTION_REQUIRED')} className="px-4 py-2 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Request changes</button>
        </div>
      </div>
    </div>
  );
}

function DisputesView({ disputes, onReload, showToast, wrap }) {
  return (
    <div className="space-y-3">
      <h2 className="text-2xl">Weight disputes</h2>
      {disputes.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 text-sm text-[var(--muted)]">No open disputes.</div>
      ) : (
        disputes.map((d) => (
          <div key={d.id} className="bg-[var(--surface)] border border-[var(--line)] rounded p-5 space-y-3">
            <div className="flex justify-between">
              <strong className="font-h">{d.route}</strong>
              <Badge tone="r">{d.variance_pct}% variance</Badge>
            </div>
            <p className="text-xs text-[var(--muted)]">Declared {d.declared_kg} kg · Actual {d.actual_kg} kg · Detention {inr(d.detention_per_day)}/day</p>
            <div className="flex gap-2">
              <button type="button" onClick={wrap(async () => { await api('POST', `/admin/disputes/${d.id}/resolve`, { action: 'accept_actual', detention_days: 0 }); showToast('Resolved.'); onReload(); })} className="px-3 py-1.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Accept actual</button>
              <button type="button" onClick={wrap(async () => { await api('POST', `/admin/disputes/${d.id}/resolve`, { action: 'hold_declared', detention_days: 0 }); showToast('Resolved.'); onReload(); })} className="px-3 py-1.5 rounded border border-[var(--line-2)] text-xs font-semibold cursor-pointer">Hold declared</button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
