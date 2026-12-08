'use strict';
const express = require('express'), crypto = require('crypto'), fs = require('fs'), path = require('path'), QRCode = require('qrcode');
const L = require('./logic'), ensure = require('./schema'), A = require('./adapters');

module.exports = function mount(app, { db, auth, env, PROD }) {
  ensure(db);
  const R = express.Router(), r2 = L.r2, now = () => Date.now(), uid = () => crypto.randomUUID();
  const UP = env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'); fs.mkdirSync(UP, { recursive: true });
  const ADMINS = (env.ADMIN_PHONES || '').split(',').map(s => s.trim()).filter(Boolean);
  const MODES = (env.PHASE1_MODES || 'ROAD').split(',');                  // Phase 1: road only. Schema already supports SEA/RAIL/AIR.
  const HOLD_MS = (env.HOLD_MINUTES === undefined ? 15 : +env.HOLD_MINUTES) * 60e3;
  const SETTLE_MS = (env.SETTLE_MINUTES === undefined ? 60 : +env.SETTLE_MINUTES) * 60e3;
  const PUNCT_GRACE_MS = 60 * 60e3, TOKEN = 0.25, ADVANCE = 0.8, TAKE = 0.05, EWAY_LIMIT = 50000;
  const fail = (res, s, code, msg) => res.status(s).json({ error: msg, code });
  const wa = (phone, t) => phone && A.whatsapp(phone, t).catch(() => {});
  const J = s => { try { return JSON.parse(s); } catch (_) { return null; } };
  const ts = v => typeof v === 'number' ? v : Date.parse(v);
  const num = (v, min = 0) => typeof v === 'number' && isFinite(v) && v > min;

  // ---------- auth + roles ----------
  R.use(auth, (req, res, next) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.userId);
    if (!u) return fail(res, 401, 'ERR_AUTH', 'Please log in again.');
    if (!u.role && ADMINS.includes(u.phone)) { db.prepare("UPDATE users SET role='ADMIN' WHERE id=?").run(u.id); u.role = 'ADMIN'; }
    if (!u.role && db.prepare('SELECT 1 FROM trips WHERE driver_phone=?').get(u.phone)) { db.prepare("UPDATE users SET role='DRIVER' WHERE id=?").run(u.id); u.role = 'DRIVER'; }
    req.user = u; next();
  });
  const need = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : fail(res, 403, 'ERR_FORBIDDEN', 'This is not available for your role.');
  const lspOf = id => db.prepare('SELECT * FROM lsp_profiles WHERE user_id=?').get(id);

  R.get('/me', (req, res) => {
    const u = req.user; res.json({ id: u.id, phone: u.phone, role: u.role, name: u.name, legal_name: u.legal_name, kyc_status: u.kyc_status, kyc_reason: u.kyc_reason, gstin: u.gstin, pan: u.pan, iec: u.iec, hub: u.hub, language: u.language, lsp: u.role === 'LSP' ? lspOf(u.id) : null, integrations: A.mode });
  });
  R.get('/vehicle-specs', (req, res) => res.json(L.VEHICLE_SPECS));

  // ---------- Module 1: onboarding ----------
  async function kycCheck(b) {
    const t = await A.verifyTax(b); if (!t.ok) return { status: 'ACTION_REQUIRED', reason: t.reason };
    if (b.iec) { const i = await A.verifyIec(b.iec); if (!i.ok) return { status: 'ACTION_REQUIRED', reason: i.reason }; }
    return { status: 'VERIFIED', reason: null };
  }
  const clean = b => ({ gstin: String(b.gstin || '').trim().toUpperCase(), pan: String(b.pan || '').trim().toUpperCase(), iec: String(b.iec || '').trim().toUpperCase() || null,
    legal_name: String(b.legal_name || '').trim().slice(0, 120), name: String(b.name || '').trim().slice(0, 80), hub: String(b.hub || '').trim().slice(0, 80) });

  R.post('/register', async (req, res) => {
    if (req.user.role) return fail(res, 409, 'ERR_ALREADY_REGISTERED', 'You are already registered.');
    const role = req.body.role, c = clean(req.body);
    if (!['TRADER', 'LSP'].includes(role)) return fail(res, 400, 'ERR_BAD_ROLE', 'Choose Trader or Transporter.');
    if (!c.name || !c.legal_name || !c.hub) return fail(res, 400, 'ERR_MISSING', 'Name, legal entity name and operating hub are required.');
    const lang = ['en', 'hi', 'mr'].includes(req.body.language) ? req.body.language : 'en';
    if (role === 'TRADER') {
      const k = await kycCheck(c);
      db.prepare('UPDATE users SET role=?,name=?,legal_name=?,gstin=?,pan=?,iec=?,hub=?,language=?,kyc_status=?,kyc_reason=? WHERE id=?').run(role, c.name, c.legal_name, c.gstin, c.pan, c.iec, c.hub, lang, k.status, k.reason, req.user.id);
    } else {
      if (!L.isGstin(c.gstin) || !L.isPan(c.pan)) return fail(res, 400, 'ERR_TAX_ID', 'Enter a valid GSTIN and PAN.');
      const bank = String(req.body.bank_account || '').trim(), upi = String(req.body.upi_id || '').trim();
      if (!bank && !upi) return fail(res, 400, 'ERR_MISSING', 'Add a bank account or UPI ID for payouts.');
      db.prepare('UPDATE users SET role=?,name=?,legal_name=?,gstin=?,pan=?,hub=?,language=? WHERE id=?').run(role, c.name, c.legal_name, c.gstin, c.pan, c.hub, lang, req.user.id);
      db.prepare('INSERT INTO lsp_profiles(user_id,company_name,pan,gstin,bank_account,upi_id) VALUES(?,?,?,?,?,?)').run(req.user.id, c.legal_name, c.pan, c.gstin, bank, upi);
    }
    res.json({ ok: true });
  });
  R.put('/trader/kyc', need('TRADER'), async (req, res) => {
    const c = clean({ ...req.user, ...req.body }), k = await kycCheck(c);
    db.prepare('UPDATE users SET legal_name=?,gstin=?,pan=?,iec=?,kyc_status=?,kyc_reason=? WHERE id=?').run(c.legal_name, c.gstin, c.pan, c.iec, k.status, k.reason, req.user.id);
    res.json({ kyc_status: k.status, kyc_reason: k.reason });
  });

  // ---------- uploads ----------
  const MEDIA = ['RC_DOC', 'INSURANCE_DOC', 'FITNESS_DOC', 'PERMIT_DOC', 'DL_DOC', 'EWAY_DOC', 'INVOICE', 'LOADING_PHOTO', 'EPOD_PHOTO'];
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
  function party(u, b) { // may this user see/act on this booking?
    const t = db.prepare('SELECT * FROM trips WHERE id=?').get(b.trip_id);
    return { trip: t, trader: u.id === b.trader_id, lsp: u.id === t.lsp_id, driver: u.role === 'DRIVER' && t.driver_phone === u.phone, admin: u.role === 'ADMIN' };
  }
  R.post('/media', (req, res) => {
    const { type, mime, data, booking_id } = req.body;
    if (!MEDIA.includes(type) || !EXT[mime] || typeof data !== 'string') return fail(res, 400, 'ERR_MEDIA', 'Unsupported file.');
    const buf = Buffer.from(data, 'base64'); if (!buf.length || buf.length > 10 * 1024 * 1024) return fail(res, 400, 'ERR_MEDIA_SIZE', 'Files must be under 10 MB.');
    if (booking_id) { const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(booking_id); if (!b) return fail(res, 404, 'ERR_NOT_FOUND', 'Booking not found.'); const p = party(req.user, b); if (!(p.trader || p.lsp || p.driver)) return fail(res, 403, 'ERR_FORBIDDEN', 'Not your booking.'); }
    const id = uid(), file = id + '.' + EXT[mime]; fs.writeFileSync(path.join(UP, file), buf);
    db.prepare('INSERT INTO trip_media(id,booking_id,type,file_path,mime,uploaded_by,created) VALUES(?,?,?,?,?,?,?)').run(id, booking_id || null, type, file, mime, req.user.id, now());
    res.json({ id, type });
  });
  R.get('/media/:id', (req, res) => {
    const m = db.prepare('SELECT * FROM trip_media WHERE id=?').get(req.params.id); if (!m) return fail(res, 404, 'ERR_NOT_FOUND', 'Not found.');
    let ok = req.user.role === 'ADMIN' || m.uploaded_by === req.user.id;
    if (!ok && m.booking_id) { const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(m.booking_id); const p = b && party(req.user, b); ok = p && (p.trader || p.lsp || p.driver); }
    if (!ok) return fail(res, 403, 'ERR_FORBIDDEN', 'Not allowed.');
    res.type(m.mime).sendFile(path.join(UP, m.file_path));
  });

  // ---------- Module 2: fleet and trips (LSP) ----------
  R.post('/vehicles', need('LSP'), async (req, res) => {
    const b = req.body, reg = String(b.reg_number || '').toUpperCase().replace(/\s/g, ''), spec = L.VEHICLE_SPECS[b.truck_type];
    if (!spec) return fail(res, 400, 'ERR_TRUCK_TYPE', 'Choose a vehicle type.');
    if (!num(b.max_weight_kg) || !num(b.max_volume_cbm)) return fail(res, 400, 'ERR_CAPACITY', 'Enter usable weight and volume.');
    if (b.max_weight_kg > spec.kg || b.max_volume_cbm > spec.cbm) return fail(res, 400, 'ERR_CAPACITY_EXCEEDS_SPEC', `A ${spec.label} can carry at most ${spec.kg} kg and ${spec.cbm} CBM.`);
    const v = await A.verifyVehicle(reg); if (!v.ok) return fail(res, 400, 'ERR_VEHICLE', v.reason);
    if (!b.insurance_expiry || Date.parse(b.insurance_expiry) < now()) return fail(res, 400, 'ERR_INSURANCE', 'Insurance must be valid (enter a future expiry date).');
    if (db.prepare('SELECT 1 FROM vehicles WHERE reg_number=?').get(reg)) return fail(res, 409, 'ERR_DUPLICATE', 'This vehicle is already registered.');
    const docs = {}; for (const k of ['rc', 'insurance', 'fitness', 'permit', 'dl']) if (b.docs && b.docs[k]) docs[k] = b.docs[k];
    const id = uid();
    db.prepare('INSERT INTO vehicles(id,lsp_id,reg_number,truck_type,max_weight_kg,max_volume_cbm,insurance_policy,insurance_expiry,docs_json,created) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, req.user.id, reg, b.truck_type, b.max_weight_kg, b.max_volume_cbm, String(b.insurance_policy || '').slice(0, 60), b.insurance_expiry, JSON.stringify(docs), now());
    for (const mid of Object.values(docs)) db.prepare('UPDATE trip_media SET vehicle_id=? WHERE id=? AND uploaded_by=?').run(id, mid, req.user.id);
    res.json({ id });
  });
  R.get('/vehicles', need('LSP'), (req, res) => res.json(db.prepare('SELECT * FROM vehicles WHERE lsp_id=? ORDER BY created DESC').all(req.user.id).map(v => ({ ...v, docs: J(v.docs_json) }))));

  R.post('/trips', need('LSP'), (req, res) => {
    const b = req.body, lsp = lspOf(req.user.id);
    if (lsp.inspection_status !== 'VERIFIED') return fail(res, 403, 'ERR_LSP_NOT_VERIFIED', 'Your account must pass inspection before you can publish trips.');
    if (lsp.accuracy_score < 50) return fail(res, 403, 'ERR_LISTING_SUSPENDED', 'Listings are suspended while your accuracy score is below 50.');
    const mode = b.mode || 'ROAD'; if (!['ROAD', 'SEA', 'RAIL', 'AIR'].includes(mode) || !MODES.includes(mode)) return fail(res, 400, 'ERR_MODE_NOT_AVAILABLE', 'Only road transport is available in Phase 1.');
    const v = db.prepare('SELECT * FROM vehicles WHERE id=? AND lsp_id=?').get(b.vehicle_id, req.user.id); if (!v) return fail(res, 400, 'ERR_VEHICLE', 'Choose one of your vehicles.');
    if (!b.origin_hub || !b.dest_hub) return fail(res, 400, 'ERR_ROUTE', 'Enter origin and destination.');
    const dep = ts(b.departure_at), cut = ts(b.cutoff_at);
    if (!dep || !cut || cut <= now() || cut > dep) return fail(res, 400, 'ERR_TIMES', 'Cutoff must be in the future and not after departure.');
    if (!num(b.total_kg) || !num(b.total_cbm) || !num(b.rate_per_kg)) return fail(res, 400, 'ERR_CAPACITY', 'Enter capacity (kg and CBM) and a rate per kg.');
    if (b.total_kg > v.max_weight_kg || b.total_cbm > v.max_volume_cbm) return fail(res, 400, 'ERR_CAPACITY_EXCEEDS_SPEC', `This vehicle can carry at most ${v.max_weight_kg} kg and ${v.max_volume_cbm} CBM.`);
    const hm = ['EXCLUDED', 'FLAT', 'PER_BOX'].includes(b.hamali_mode) ? b.hamali_mode : 'EXCLUDED', pt = b.pickup_type === 'DOOR_TO_HUB' ? 'DOOR_TO_HUB' : 'HUB_TO_HUB';
    const id = uid(), dp = String(b.driver_phone || '').trim();
    if (dp && !/^[6-9]\d{9}$/.test(dp)) return fail(res, 400, 'ERR_PHONE', 'Driver phone must be a valid 10-digit number.');
    db.prepare(`INSERT INTO trips(id,lsp_id,vehicle_id,mode,origin_hub,dest_hub,departure_at,cutoff_at,total_kg,free_kg,total_cbm,free_cbm,rate_per_kg,rate_per_cbm,min_weight_kg,hamali_mode,hamali_amount,pickup_type,pickup_surcharge,body_type,co_load_visible,driver_phone,created)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, req.user.id, v.id, mode, String(b.origin_hub).trim(), String(b.dest_hub).trim(), dep, cut, b.total_kg, b.total_kg, b.total_cbm, b.total_cbm, b.rate_per_kg, +b.rate_per_cbm || 0, +b.min_weight_kg || 0, hm, +b.hamali_amount || 0, pt, +b.pickup_surcharge || 0, b.body_type === 'OPEN' ? 'OPEN' : 'CLOSED', b.co_load_visible === 'TRADERS_AND_LSPS' ? 'TRADERS_AND_LSPS' : 'TRADERS_ONLY', dp || null, now());
    const stops = [...(Array.isArray(b.stops) ? b.stops : []).map(s => [String(s).trim(), 'PICKUP']), [String(b.dest_hub).trim(), 'DROP']].filter(s => s[0]);
    stops.unshift([String(b.origin_hub).trim(), 'ORIGIN']);
    stops.forEach((s, i) => db.prepare('INSERT INTO trip_stops(id,trip_id,seq,hub,kind,mode) VALUES(?,?,?,?,?,?)').run(uid(), id, i, s[0], s[1], mode));
    res.json({ id });
  });
  const tripRow = t => ({ ...t, vehicle: db.prepare('SELECT reg_number,truck_type FROM vehicles WHERE id=?').get(t.vehicle_id), stops: db.prepare('SELECT hub,kind FROM trip_stops WHERE trip_id=? ORDER BY seq').all(t.id) });
  R.get('/trips/mine', need('LSP'), (req, res) => res.json(db.prepare('SELECT * FROM trips WHERE lsp_id=? ORDER BY departure_at DESC').all(req.user.id).map(tripRow)));

  function releaseSpace(b) {
    db.prepare("UPDATE trips SET free_kg=MIN(total_kg,free_kg+?), free_cbm=MIN(total_cbm,free_cbm+?), version=version+1, status=CASE WHEN status='FULL' THEN 'OPEN' ELSE status END WHERE id=?").run(b.chargeable_kg || 0, b.cbm || 0, b.trip_id);
  }
  function cancelBooking(b, reason, refund = 0) {
    if (!L.canMove(b.status, 'CANCELLED')) return false;
    releaseSpace(b);
    db.prepare("UPDATE bookings SET status='CANCELLED', cancel_reason=?, refund_due=?, hold_expires=NULL, updated=? WHERE id=?").run(reason, refund, now(), b.id); return true;
  }
  R.patch('/trips/:id', need('LSP'), (req, res) => {
    const t = db.prepare('SELECT * FROM trips WHERE id=? AND lsp_id=?').get(req.params.id, req.user.id); if (!t) return fail(res, 404, 'ERR_NOT_FOUND', 'Trip not found.');
    if (['DEPARTED', 'CANCELLED'].includes(t.status)) return fail(res, 409, 'ERR_TRIP_CLOSED', 'This trip is already ' + t.status.toLowerCase() + '.');
    const a = req.body.action, bks = db.prepare('SELECT * FROM bookings WHERE trip_id=?').all(t.id);
    if (a === 'update_space') {
      const kg = +req.body.free_kg, cbm = +req.body.free_cbm; if (!(kg >= 0 && cbm >= 0 && kg <= t.total_kg && cbm <= t.total_cbm)) return fail(res, 400, 'ERR_CAPACITY', 'Free space must be between 0 and the trip total.');
      db.prepare("UPDATE trips SET free_kg=?, free_cbm=?, version=version+1, status=CASE WHEN ?>0 AND ?>0 THEN 'OPEN' ELSE 'FULL' END WHERE id=?").run(kg, cbm, kg, cbm, t.id);
    } else if (a === 'mark_full') db.prepare("UPDATE trips SET status='FULL', version=version+1 WHERE id=?").run(t.id);
    else if (a === 'mark_departed') {
      db.transaction(() => {
        db.prepare("UPDATE trips SET status='DEPARTED', departed_at=?, version=version+1 WHERE id=?").run(now(), t.id);
        for (const b of bks) { if (b.status === 'LOADED') db.prepare("UPDATE bookings SET status='IN_TRANSIT', updated=? WHERE id=?").run(now(), b.id); else if (['DRAFT', 'SLOT_LOCKED', 'EWAY_VERIFIED'].includes(b.status)) cancelBooking(b, 'TRIP_DEPARTED_WITHOUT_CARGO', b.token_paid ? 1 : 0); }
      })();
      for (const b of bks.filter(b => b.status === 'LOADED')) wa(db.prepare('SELECT phone FROM users WHERE id=?').get(b.trader_id).phone, 'Your cargo is now in transit.');
      recomputeAccuracy(req.user.id);
    } else if (a === 'cancel') {
      if (bks.some(b => ['LOADED', 'IN_TRANSIT', 'DELIVERED', 'SETTLED', 'DISPUTED'].includes(b.status))) return fail(res, 409, 'ERR_TRIP_IN_PROGRESS', 'This trip already has loaded cargo and cannot be cancelled here. Contact BoxBhar Ops.');
      db.transaction(() => {
        for (const b of bks) cancelBooking(b, 'TRIP_CANCELLED_BY_LSP', b.token_paid ? 1 : 0);
        db.prepare("UPDATE trips SET status='CANCELLED', version=version+1 WHERE id=?").run(t.id);
        db.prepare('UPDATE lsp_profiles SET cancels=cancels+1, accuracy_score=MAX(0,accuracy_score-5) WHERE user_id=?').run(req.user.id);
      })();
      recomputeAccuracy(req.user.id);
    } else if (a === 'assign_driver') {
      const p = String(req.body.phone || '').trim(); if (!/^[6-9]\d{9}$/.test(p)) return fail(res, 400, 'ERR_PHONE', 'Enter a valid 10-digit driver number.');
      db.prepare('UPDATE trips SET driver_phone=? WHERE id=?').run(p, t.id);
    } else return fail(res, 400, 'ERR_ACTION', 'Unknown action.');
    res.json({ ok: true, lsp: lspOf(req.user.id) });
  });

  // ---------- Module 3: space board, pricing, booking ----------
  R.get('/trips/search', need('TRADER', 'ADMIN'), (req, res) => {
    const q = req.query, w = ["t.status='OPEN'", 't.cutoff_at>?', "l.inspection_status='VERIFIED'", 'l.accuracy_score>=50', "t.mode='ROAD'"], p = [now()];
    if (q.origin) { w.push('t.origin_hub LIKE ?'); p.push('%' + q.origin + '%'); } if (q.dest) { w.push('t.dest_hub LIKE ?'); p.push('%' + q.dest + '%'); }
    if (q.from) { w.push('t.departure_at>=?'); p.push(ts(q.from)); } if (q.to) { w.push('t.departure_at<=?'); p.push(ts(q.to) + 86400e3); }
    if (q.body === 'CLOSED' || q.body === 'OPEN') { w.push('t.body_type=?'); p.push(q.body); }
    if (+q.kg > 0) { w.push('t.free_kg>=?'); p.push(+q.kg); } if (+q.cbm > 0) { w.push('t.free_cbm>=?'); p.push(+q.cbm); }
    if (+q.min_score > 0) { w.push('l.accuracy_score>=?'); p.push(+q.min_score); }
    const rows = db.prepare(`SELECT t.*, l.accuracy_score, l.company_name FROM trips t JOIN lsp_profiles l ON l.user_id=t.lsp_id WHERE ${w.join(' AND ')} ORDER BY (l.accuracy_score>85) DESC, t.departure_at LIMIT 50`).all(...p);
    res.json(rows.map(t => ({ ...tripRow(t), driver_phone: undefined, accuracy_score: t.accuracy_score, company_name: t.company_name, verified_accurate: t.accuracy_score > 85, verified_lsp: true,
      departs_in_ms: t.departure_at - now(), all_in_rate_per_kg: r2(t.rate_per_kg * (1 + L.GST_RATE)) })));
  });

  function readCargo(b, trip) {
    const boxes = (Array.isArray(b.boxes) ? b.boxes : []).slice(0, 50).map(x => ({ length_cm: +x.length_cm, width_cm: +x.width_cm, height_cm: +x.height_cm, qty: Math.floor(+x.qty) }));
    if (!boxes.length || boxes.some(x => !(x.length_cm > 0 && x.width_cm > 0 && x.height_cm > 0 && x.qty > 0 && x.length_cm < 2000 && x.width_cm < 2000 && x.height_cm < 2000))) return { err: 'Enter length, width, height (cm) and quantity for every box type.' };
    if (!num(+b.actual_kg)) return { err: 'Enter the actual gross weight in kg.' };
    const gm = b.gst_mode === 'RCM' ? 'RCM' : 'FORWARD';
    return { boxes, actual: +b.actual_kg, gm, quote: L.price({ boxes, actual_kg: +b.actual_kg, trip, gst_mode: gm }) };
  }
  R.post('/quote', need('TRADER'), (req, res) => {
    const t = db.prepare('SELECT * FROM trips WHERE id=?').get(req.body.trip_id); if (!t) return fail(res, 404, 'ERR_NOT_FOUND', 'Trip not found.');
    const c = readCargo(req.body, t); if (c.err) return fail(res, 400, 'ERR_CARGO', c.err); res.json(c.quote);
  });

  R.post('/bookings', need('TRADER'), (req, res) => {
    const u = req.user, b = req.body;
    if (u.kyc_status !== 'VERIFIED') return fail(res, 403, 'ERR_KYC_REQUIRED', 'Complete KYC verification before booking.');
    if (b.declaration !== true) return fail(res, 400, 'ERR_DECLARATION_REQUIRED', 'You must accept the cargo declaration.');
    const route = b.route_type === 'EXIM' ? 'EXIM' : 'DOMESTIC'; if (route === 'EXIM' && !u.iec) return fail(res, 400, 'ERR_IEC_REQUIRED', 'An IEC is required for export/import shipments. Add it in your profile.');
    const t = db.prepare('SELECT t.*, l.inspection_status, l.accuracy_score FROM trips t JOIN lsp_profiles l ON l.user_id=t.lsp_id WHERE t.id=?').get(b.trip_id);
    if (!t) return fail(res, 404, 'ERR_NOT_FOUND', 'Trip not found.');
    if (t.status !== 'OPEN' || t.cutoff_at <= now() || t.inspection_status !== 'VERIFIED' || t.accuracy_score < 50) return fail(res, 409, 'ERR_TRIP_UNAVAILABLE', 'This trip is no longer open for booking.');
    const c = readCargo(b, t); if (c.err) return fail(res, 400, 'ERR_CARGO', c.err);
    const val = +b.cargo_value; if (!(val > 0)) return fail(res, 400, 'ERR_CARGO', 'Enter the declared cargo value in rupees.');
    const cn = b.consignee || {}; if (!cn.name || !cn.address) return fail(res, 400, 'ERR_CONSIGNEE', 'Enter the consignee name and address.');
    const q = c.quote, id = uid();
    try {
      db.transaction(() => {                                    // atomic hold with optimistic version check: no overbooking
        const cur = db.prepare('SELECT version FROM trips WHERE id=?').get(t.id);
        const r = db.prepare("UPDATE trips SET free_kg=free_kg-?, free_cbm=free_cbm-?, version=version+1 WHERE id=? AND version=? AND status='OPEN' AND free_kg>=? AND free_cbm>=?").run(q.chargeable_kg, q.cbm, t.id, cur.version, q.chargeable_kg, q.cbm);
        if (r.changes !== 1) throw new Error('NO_CAPACITY');
        db.prepare(`INSERT INTO bookings(id,trip_id,trader_id,mode,status,declared_kg,volumetric_kg,chargeable_kg,cbm,actual_kg,box_count,boxes_json,cargo_value,route_type,gst_mode,base_freight,fees,gst,total_amount,orig_total,hold_expires,consignee_json,consignor_json,declaration,created,updated)
          VALUES(?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`).run(id, t.id, u.id, t.mode, c.actual, q.volumetric_kg, q.chargeable_kg, q.cbm, c.actual, q.box_count, JSON.stringify(c.boxes), val, route, c.gm, q.base_freight, q.fees, q.gst, q.total, q.total, now() + HOLD_MS,
          JSON.stringify({ name: String(cn.name).slice(0, 100), gstin: String(cn.gstin || '').slice(0, 15), address: String(cn.address).slice(0, 300), phone: String(cn.phone || '').slice(0, 15) }),
          JSON.stringify({ name: u.legal_name, gstin: u.gstin, address: String(b.pickup_address || u.hub || '').slice(0, 300) }), now(), now());
      })();
    } catch (e) { if (e.message === 'NO_CAPACITY') return fail(res, 409, 'ERR_NO_CAPACITY', 'Sorry, that space was just taken. Please search again.'); throw e; }
    res.json({ id, hold_expires: now() + HOLD_MS, quote: q });
  });

  function shape(b, u) {
    const p = party(u, b), t = p.trip, tr = db.prepare('SELECT name,legal_name,gstin,phone FROM users WHERE id=?').get(b.trader_id), lsp = lspOf(t.lsp_id);
    const o = { ...b, boxes: J(b.boxes_json), consignee: J(b.consignee_json), consignor: J(b.consignor_json), trip: tripRow(t), trader: p.lsp || p.admin ? (b.status === 'DRAFT' ? { legal_name: tr.legal_name } : tr) : undefined, lsp_name: lsp.company_name,
      payments: db.prepare('SELECT stage,amount,status,gateway_ref,created FROM payments WHERE booking_id=? ORDER BY created').all(b.id), media: db.prepare('SELECT id,type,created FROM trip_media WHERE booking_id=?').all(b.id),
      token_due: r2(b.total_amount * TOKEN), view: p.trader ? 'TRADER' : p.lsp ? 'LSP' : p.admin ? 'ADMIN' : 'DRIVER' };
    delete o.boxes_json; delete o.consignee_json; delete o.consignor_json; delete o.lr_json; delete o.trip.driver_phone;
    if (!p.trader) { delete o.pickup_otp; delete o.delivery_otp; }
    if (p.lsp) { delete o.total_amount; delete o.gst; delete o.balance_due; delete o.orig_total; o.lsp_base = r2(b.base_freight + b.fees); }
    return o;
  }
  function mine(req, b) { const p = party(req.user, b); return p.trader || p.lsp || p.admin; }
  R.get('/bookings', need('TRADER', 'LSP', 'ADMIN'), (req, res) => {
    const r = req.user.role, sql = r === 'TRADER' ? 'SELECT * FROM bookings WHERE trader_id=?' : r === 'LSP' ? "SELECT b.* FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE t.lsp_id=? AND b.status<>'DRAFT'" : 'SELECT * FROM bookings WHERE ?=?';
    const rows = db.prepare(sql + ' ORDER BY created DESC LIMIT 100').all(...(r === 'ADMIN' ? [1, 1] : [req.user.id]));
    res.json(rows.map(b => { const o = shape(b, req.user); return { id: o.id, status: o.status, view: o.view, created: o.created, route: o.trip.origin_hub + ' to ' + o.trip.dest_hub, chargeable_kg: o.chargeable_kg, total_amount: o.total_amount, lsp_base: o.lsp_base, hold_expires: o.hold_expires }; }));
  });
  const getB = (req, res) => { const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(req.params.id); if (!b) { fail(res, 404, 'ERR_NOT_FOUND', 'Booking not found.'); return null; } if (!mine(req, b)) { fail(res, 403, 'ERR_FORBIDDEN', 'Not your booking.'); return null; } return b; };
  R.get('/bookings/:id', need('TRADER', 'LSP', 'ADMIN'), (req, res) => { const b = getB(req, res); if (b) res.json(shape(b, req.user)); });

  // ---------- Module 4: two-stage payments ----------
  const lspBase = b => r2(b.base_freight + b.fees);
  R.post('/bookings/:id/pay', need('TRADER'), async (req, res) => {
    let b = getB(req, res); if (!b) return;
    const stage = req.body.stage;
    if (stage === 'TOKEN') {
      if (b.status !== 'DRAFT') return fail(res, 409, 'ERR_STATE', 'The token has already been paid or the booking is closed.');
      if (b.hold_expires < now()) { cancelBooking(b, 'HOLD_EXPIRED'); return fail(res, 410, 'ERR_HOLD_EXPIRED', 'Your 15-minute hold expired and the space was released. Please book again.'); }
      const amt = r2(b.total_amount * TOKEN), g = await A.collect({ amount: amt, booking_id: b.id, stage });
      if (!g.ok) return fail(res, 402, 'ERR_PAYMENT', 'Payment failed.');
      const done = db.transaction(() => { b = db.prepare('SELECT * FROM bookings WHERE id=?').get(b.id); if (b.status !== 'DRAFT') return false;
        db.prepare("INSERT INTO payments VALUES(?,?,?,?,?,?,?)").run(uid(), b.id, 'TOKEN', g.ref, amt, 'SUCCESS', now());
        db.prepare("UPDATE bookings SET status='SLOT_LOCKED', token_paid=1, hold_expires=NULL, updated=? WHERE id=?").run(now(), b.id); return true; })();
      if (!done) return fail(res, 409, 'ERR_STATE', 'This booking changed. Refresh and try again.');
      wa(db.prepare('SELECT phone FROM users WHERE id=?').get(party(req.user, b).trip.lsp_id).phone, 'New booking: space locked on your trip.');
      return res.json({ ok: true, status: 'SLOT_LOCKED', amount: amt });
    }
    if (stage === 'BALANCE') {
      if (b.status !== 'EWAY_VERIFIED' || !b.loading_submitted || b.balance_paid) return fail(res, 409, 'ERR_STATE', 'Balance is due only after the driver has recorded loading.');
      const amt = r2(b.balance_due), g = await A.collect({ amount: amt, booking_id: b.id, stage });
      if (!g.ok) return fail(res, 402, 'ERR_PAYMENT', 'Payment failed.');
      const base = lspBase(b), adv = r2(base * ADVANCE), po = await A.payout({ amount: adv, lsp_id: party(req.user, b).trip.lsp_id, stage: 'LSP_ADVANCE' });
      const lr = await compileLR(b);
      db.transaction(() => {
        db.prepare("INSERT INTO payments VALUES(?,?,?,?,?,?,?)").run(uid(), b.id, 'BALANCE', g.ref, amt, 'SUCCESS', now());
        db.prepare("INSERT INTO payments VALUES(?,?,?,?,?,?,?)").run(uid(), b.id, 'LSP_ADVANCE', po.ref || null, adv, po.ok ? 'SUCCESS' : 'FAILED', now());
        db.prepare("UPDATE bookings SET status='LOADED', balance_paid=1, lr_number=?, lr_json=?, updated=? WHERE id=?").run(lr.number, JSON.stringify(lr), now(), b.id);
      })();
      return res.json({ ok: true, status: 'LOADED', lr_number: lr.number });
    }
    fail(res, 400, 'ERR_STAGE', 'Unknown payment stage.');
  });
  R.post('/bookings/:id/cancel', need('TRADER'), (req, res) => {
    const b = getB(req, res); if (!b) return;
    if (!['DRAFT', 'SLOT_LOCKED', 'EWAY_VERIFIED'].includes(b.status)) return fail(res, 409, 'ERR_STATE', 'This booking can no longer be cancelled.');
    cancelBooking(b, 'CANCELLED_BY_TRADER', 0); res.json({ ok: true, note: b.token_paid ? 'The 25% slot token is non-refundable.' : undefined });
  });

  // ---------- Module 5: compliance + driver flow ----------
  R.post('/bookings/:id/eway', need('TRADER'), (req, res) => {
    const b = getB(req, res); if (!b) return;
    if (b.status !== 'SLOT_LOCKED') return fail(res, 409, 'ERR_STATE', 'Pay the slot token first.');
    const no = String(req.body.number || '').trim(), required = b.cargo_value > EWAY_LIMIT;
    if (required) {
      if (!/^\d{12}$/.test(no)) return fail(res, 400, 'ERR_EWAY', 'Enter the 12-digit e-Way bill number.');
      if (!db.prepare("SELECT 1 FROM trip_media WHERE id=? AND booking_id=? AND type='EWAY_DOC' AND uploaded_by=?").get(req.body.file_id, b.id, req.user.id)) return fail(res, 400, 'ERR_EWAY_DOC', 'Attach the e-Way bill PDF or image.');
    } else if (no && !/^\d{12}$/.test(no)) return fail(res, 400, 'ERR_EWAY', 'The e-Way bill number must be 12 digits.');
    const otp = () => String(crypto.randomInt(1000, 10000));
    db.prepare("UPDATE bookings SET status='EWAY_VERIFIED', eway_bill_no=?, pickup_otp=?, delivery_otp=?, updated=? WHERE id=?").run(no || null, otp(), otp(), now(), b.id);
    res.json({ ok: true, status: 'EWAY_VERIFIED', required });
  });

  const driverBooking = (req, res) => {
    const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(req.params.id); if (!b) { fail(res, 404, 'ERR_NOT_FOUND', 'Not found.'); return null; }
    if (!party(req.user, b).driver) { fail(res, 403, 'ERR_FORBIDDEN', 'This pickup is not assigned to you.'); return null; } return b;
  };
  R.get('/driver/bookings', need('DRIVER'), (req, res) => {
    const rows = db.prepare("SELECT b.* FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE t.driver_phone=? AND b.status IN ('EWAY_VERIFIED','LOADED','IN_TRANSIT','DISPUTED') ORDER BY t.departure_at").all(req.user.phone);
    res.json(rows.map(b => { const t = db.prepare('SELECT origin_hub,dest_hub,departure_at FROM trips WHERE id=?').get(b.trip_id); return { id: b.id, status: b.status, origin: t.origin_hub, dest: t.dest_hub, departure_at: t.departure_at, consignor: J(b.consignor_json), consignee: J(b.consignee_json), box_count: b.box_count, loading_submitted: !!b.loading_submitted }; }));
  });
  const ownMedia = (ids, type, b, uid_) => ids.every(id => db.prepare('SELECT 1 FROM trip_media WHERE id=? AND booking_id=? AND type=? AND uploaded_by=?').get(id, b.id, type, uid_));
  const otpOk = (b, field, code) => { if (b.otp_attempts >= 5) return 'locked'; if (String(code) === b[field]) return 'ok'; db.prepare('UPDATE bookings SET otp_attempts=otp_attempts+1 WHERE id=?').run(b.id); return 'bad'; };

  R.post('/driver/bookings/:id/load', need('DRIVER'), (req, res) => {
    const b = driverBooking(req, res); if (!b) return;
    if (b.status !== 'EWAY_VERIFIED' || b.loading_submitted) return fail(res, 409, 'ERR_STATE', 'This pickup is not ready for loading.');
    const o = otpOk(b, 'pickup_otp', req.body.otp); if (o === 'locked') return fail(res, 429, 'ERR_OTP_LOCKED', 'Too many wrong codes. Ask BoxBhar Ops.'); if (o === 'bad') return fail(res, 400, 'ERR_OTP', 'That pickup OTP is wrong.');
    const photos = Array.isArray(req.body.photos) ? req.body.photos : []; if (photos.length < 2 || photos.length > 4 || !ownMedia(photos, 'LOADING_PHOTO', b, req.user.id)) return fail(res, 400, 'ERR_PHOTOS', 'Upload 2 to 4 photos of the cargo in the vehicle.');
    const kg = +req.body.actual_kg; if (!(kg > 0)) return fail(res, 400, 'ERR_WEIGHT', 'Enter the actual weight in kg.');
    const t = db.prepare('SELECT * FROM trips WHERE id=?').get(b.trip_id), variance = r2((kg - b.declared_kg) / b.declared_kg * 100);
    let total = b.total_amount, base = b.base_freight, fees = b.fees, gst = b.gst, charge = b.chargeable_kg, status = 'EWAY_VERIFIED', balance = r2(b.orig_total * (1 - TOKEN));
    if (variance > 5) {                                          // recalculate invoice when physical weight exceeds declared by more than 5%
      const q = L.price({ boxes: J(b.boxes_json), actual_kg: kg, trip: t, gst_mode: b.gst_mode });
      total = q.total; base = q.base_freight; fees = q.fees; gst = q.gst; balance = r2(b.orig_total * (1 - TOKEN) + (q.total - b.orig_total));
      db.prepare('UPDATE trips SET free_kg=MAX(0,free_kg-?), version=version+1 WHERE id=?').run(Math.max(0, q.chargeable_kg - charge), t.id); charge = q.chargeable_kg;
    }
    if (variance > 20) status = 'DISPUTED';                       // large variance goes to the Admin Resolution Queue
    db.prepare('UPDATE bookings SET actual_kg=?, variance_pct=?, total_amount=?, base_freight=?, fees=?, gst=?, chargeable_kg=?, balance_due=?, loading_submitted=?, status=?, updated=? WHERE id=?')
      .run(kg, variance, total, base, fees, gst, charge, balance, status === 'DISPUTED' ? 0 : 1, status, now(), b.id);
    recomputeAccuracy(t.lsp_id);
    res.json({ ok: true, status, variance_pct: variance });
  });
  R.post('/driver/bookings/:id/deliver', need('DRIVER'), (req, res) => {
    const b = driverBooking(req, res); if (!b) return;
    if (b.status !== 'IN_TRANSIT') return fail(res, 409, 'ERR_STATE', 'This shipment is not in transit.');
    const o = otpOk(b, 'delivery_otp', req.body.otp); if (o === 'locked') return fail(res, 429, 'ERR_OTP_LOCKED', 'Too many wrong codes. Ask BoxBhar Ops.'); if (o === 'bad') return fail(res, 400, 'ERR_OTP', 'That delivery OTP is wrong.');
    if (!req.body.epod || !ownMedia([req.body.epod], 'EPOD_PHOTO', b, req.user.id)) return fail(res, 400, 'ERR_EPOD', 'Take a photo of the signed delivery receipt.');
    db.prepare("UPDATE bookings SET status='DELIVERED', delivered_at=?, settle_at=?, updated=? WHERE id=?").run(now(), now() + SETTLE_MS, now(), b.id);
    wa(db.prepare('SELECT phone FROM users WHERE id=?').get(b.trader_id).phone, 'Your cargo has been delivered.');
    res.json({ ok: true, status: 'DELIVERED' });
  });
  R.post('/bookings/:id/depart', need('LSP'), (req, res) => {
    const b = getB(req, res); if (!b) return; if (!party(req.user, b).lsp) return fail(res, 403, 'ERR_FORBIDDEN', 'Not your trip.');
    if (b.status !== 'LOADED') return fail(res, 409, 'ERR_STATE', 'Only loaded bookings can depart.');
    db.prepare("UPDATE bookings SET status='IN_TRANSIT', updated=? WHERE id=?").run(now(), b.id); res.json({ ok: true });
  });

  // e-LR: compiled once at LOADED, then immutable
  async function compileLR(b) {
    const t = db.prepare('SELECT * FROM trips WHERE id=?').get(b.trip_id), v = db.prepare('SELECT * FROM vehicles WHERE id=?').get(t.vehicle_id), lsp = lspOf(t.lsp_id);
    const n = db.prepare("SELECT COUNT(*) c FROM bookings WHERE lr_number IS NOT NULL").get().c + 1, number = `BB-LR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(n).padStart(4, '0')}`;
    const verifyUrl = `${env.PUBLIC_URL || 'http://localhost:' + (env.PORT || 3000)}/api/v1/lr-verify/${number}`;
    return { number, issued_at: now(), consignor: J(b.consignor_json), consignee: J(b.consignee_json), cargo_value: b.cargo_value, chargeable_kg: b.chargeable_kg, box_count: b.box_count, eway_bill_no: b.eway_bill_no,
      vehicle: v.reg_number, driver_mobile: t.driver_phone, carrier: lsp.company_name, insurance: { policy: v.insurance_policy, valid_until: v.insurance_expiry }, route: `${t.origin_hub} to ${t.dest_hub}`, qr: await QRCode.toDataURL(verifyUrl), verify_url: verifyUrl };
  }
  R.get('/bookings/:id/lr', (req, res) => { const b = getB(req, res); if (!b) return; if (!b.lr_json) return fail(res, 404, 'ERR_NO_LR', 'The lorry receipt is created when cargo is loaded.'); res.json(J(b.lr_json)); });

  // ---------- Module 6: booking-scoped chat ----------
  R.get('/bookings/:id/chat', (req, res) => {
    const b = getB(req, res); if (!b) return; const p = party(req.user, b); if (!p.trader && !p.lsp) return fail(res, 403, 'ERR_FORBIDDEN', 'Chat is only for the trader and the transporter.');
    res.json(db.prepare('SELECT id, sender_id, message_text text, kind, lat, lng, masked_flag masked, created FROM chat_messages WHERE booking_id=? ORDER BY created, rowid').all(b.id).map(m => ({ ...m, mine: m.sender_id === req.user.id, sender_id: undefined })));
  });
  R.post('/bookings/:id/chat', (req, res) => {
    const b = getB(req, res); if (!b) return; const p = party(req.user, b); if (!p.trader && !p.lsp) return fail(res, 403, 'ERR_FORBIDDEN', 'Chat is only for the trader and the transporter.');
    if (b.status === 'CANCELLED') return fail(res, 409, 'ERR_STATE', 'This booking is cancelled.');
    let text = String(req.body.text || '').trim().slice(0, 1000), kind = 'TEXT', lat = null, lng = null, masked = false;
    if (req.body.lat !== undefined) { lat = +req.body.lat; lng = +req.body.lng; if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return fail(res, 400, 'ERR_LOCATION', 'Invalid location.'); kind = 'LOCATION'; text = text || 'Location pin'; }
    if (!text) return fail(res, 400, 'ERR_EMPTY', 'Type a message first.');
    if (b.status === 'DRAFT') { const m = L.maskContacts(text); text = m.text; masked = m.masked; }   // contact details stay hidden until the slot is locked
    db.prepare('INSERT INTO chat_messages(id,booking_id,sender_id,message_text,kind,lat,lng,masked_flag,created) VALUES(?,?,?,?,?,?,?,?,?)').run(uid(), b.id, req.user.id, text, kind, lat, lng, masked ? 1 : 0, now());
    const other = p.trader ? db.prepare('SELECT phone FROM users WHERE id=?').get(party(req.user, b).trip.lsp_id) : db.prepare('SELECT phone FROM users WHERE id=?').get(b.trader_id);
    wa(other.phone, 'New message on your BoxBhar booking.');
    res.json({ ok: true, masked });
  });
  app.get('/api/v1/lr-verify/:number', (req, res) => { // public so anyone holding the QR can check it
    const b = db.prepare('SELECT lr_json, status FROM bookings WHERE lr_number=?').get(req.params.number); if (!b) return fail(res, 404, 'ERR_NOT_FOUND', 'No such lorry receipt.');
    const l = J(b.lr_json); res.json({ valid: true, number: l.number, issued_at: l.issued_at, vehicle: l.vehicle, route: l.route, carrier: l.carrier, status: b.status });
  });

  // ---------- Module 7: ops ----------
  R.get('/admin/lsps', need('ADMIN'), (req, res) => res.json(db.prepare('SELECT l.*, u.phone, (SELECT COUNT(*) FROM vehicles v WHERE v.lsp_id=l.user_id) vehicles FROM lsp_profiles l JOIN users u ON u.id=l.user_id WHERE (? IS NULL OR l.inspection_status=?) ORDER BY l.user_id DESC').all(req.query.status || null, req.query.status || null)));
  R.get('/admin/lsps/:id', need('ADMIN'), (req, res) => {
    const l = lspOf(+req.params.id); if (!l) return fail(res, 404, 'ERR_NOT_FOUND', 'Not found.');
    res.json({ ...l, vehicles: db.prepare('SELECT * FROM vehicles WHERE lsp_id=?').all(l.user_id).map(v => ({ ...v, docs: J(v.docs_json) })) });
  });
  R.post('/admin/lsps/:id/review', need('ADMIN'), async (req, res) => {
    const l = lspOf(+req.params.id); if (!l) return fail(res, 404, 'ERR_NOT_FOUND', 'Not found.');
    const a = req.body.action, reason = String(req.body.reason || '').trim().slice(0, 300), notes = String(req.body.notes || '').slice(0, 1000);
    if (a === 'approve') {
      const vs = db.prepare('SELECT * FROM vehicles WHERE lsp_id=?').all(l.user_id); if (!vs.length) return fail(res, 400, 'ERR_NO_VEHICLES', 'Add at least one vehicle before approval.');
      for (const v of vs) { const r = await A.verifyVehicle(v.reg_number); if (!r.ok) return fail(res, 400, 'ERR_VEHICLE', `${v.reg_number}: ${r.reason}`); }
      db.prepare("UPDATE lsp_profiles SET inspection_status='VERIFIED', review_reason=NULL, review_notes=?, bank_verified=1 WHERE user_id=?").run(notes, l.user_id);
    } else if (a === 'reject' || a === 'suspend') {
      if (!reason) return fail(res, 400, 'ERR_REASON', 'A reason is required.');
      db.prepare('UPDATE lsp_profiles SET inspection_status=?, review_reason=?, review_notes=? WHERE user_id=?').run(a === 'reject' ? 'REJECTED' : 'SUSPENDED', reason, notes, l.user_id);
      if (a === 'suspend') db.prepare("UPDATE trips SET status='FULL' WHERE lsp_id=? AND status='OPEN'").run(l.user_id);
    } else return fail(res, 400, 'ERR_ACTION', 'Unknown action.');
    res.json({ ok: true });
  });
  R.get('/admin/disputes', need('ADMIN'), (req, res) => res.json(db.prepare("SELECT * FROM bookings WHERE status='DISPUTED' ORDER BY updated").all().map(b => { const o = shape(b, req.user); return { id: o.id, route: o.trip.origin_hub + ' to ' + o.trip.dest_hub, declared_kg: o.declared_kg, actual_kg: o.actual_kg, variance_pct: o.variance_pct, orig_total: o.orig_total, vehicle_type: o.trip.vehicle.truck_type, detention_per_day: L.VEHICLE_SPECS[o.trip.vehicle.truck_type].detention, media: o.media }; })));
  R.post('/admin/disputes/:id/resolve', need('ADMIN'), (req, res) => {
    const b = db.prepare("SELECT * FROM bookings WHERE id=? AND status='DISPUTED'").get(req.params.id); if (!b) return fail(res, 404, 'ERR_NOT_FOUND', 'No open dispute with that id.');
    const t = db.prepare('SELECT * FROM trips WHERE id=?').get(b.trip_id), v = db.prepare('SELECT truck_type FROM vehicles WHERE id=?').get(t.vehicle_id);
    const a = req.body.action, adj = +req.body.adjustment || 0, days = Math.max(0, Math.floor(+req.body.detention_days || 0)), det = days * L.VEHICLE_SPECS[v.truck_type].detention;
    if (!['accept_actual', 'keep_declared'].includes(a)) return fail(res, 400, 'ERR_ACTION', 'Choose accept_actual or keep_declared.');
    let total = b.orig_total, base = b.base_freight, fees = b.fees, gst = b.gst, charge = b.chargeable_kg;
    if (a === 'accept_actual') { const q = L.price({ boxes: J(b.boxes_json), actual_kg: b.actual_kg, trip: t, gst_mode: b.gst_mode }); total = q.total; base = q.base_freight; fees = q.fees; gst = q.gst; charge = q.chargeable_kg; }
    else { base = b.orig_total / (1 + (b.gst_mode === 'RCM' ? 0 : L.GST_RATE)) - b.fees; gst = b.orig_total - base - b.fees; base = r2(base); gst = r2(gst); }
    const balance = r2(b.orig_total * (1 - TOKEN) + (total - b.orig_total) + adj + det);
    db.prepare("UPDATE bookings SET status='EWAY_VERIFIED', loading_submitted=1, total_amount=?, base_freight=?, fees=?, gst=?, chargeable_kg=?, balance_due=?, adjustments=?, detention_amount=?, dispute_note=?, updated=? WHERE id=?")
      .run(total, base, fees, gst, charge, Math.max(0, balance), adj, det, String(req.body.note || '').slice(0, 500), now(), b.id);
    res.json({ ok: true, balance_due: Math.max(0, balance), detention_amount: det });
  });
  R.get('/admin/overview', need('ADMIN'), (req, res) => {
    const by = {}; for (const r of db.prepare('SELECT status, COUNT(*) c FROM bookings GROUP BY status').all()) by[r.status] = r.c;
    const open = db.prepare("SELECT COALESCE(SUM(total_cbm),0) tc, COALESCE(SUM(free_cbm),0) fc, COALESCE(SUM(total_kg),0) tk, COALESCE(SUM(free_kg),0) fk FROM trips WHERE status IN ('OPEN','FULL','DEPARTED')").get();
    res.json({ bookings_by_status: by, gmv: r2(db.prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE stage IN ('TOKEN','BALANCE') AND status='SUCCESS'").get().s), pending_inspections: db.prepare("SELECT COUNT(*) c FROM lsp_profiles WHERE inspection_status='PENDING_INSPECTION'").get().c,
      open_disputes: by.DISPUTED || 0, fill_rate_pct: open.tk ? r2((1 - open.fk / open.tk) * 100) : 0, fill_rate_cbm_pct: open.tc ? r2((1 - open.fc / open.tc) * 100) : 0, integrations: A.mode });
  });
  R.post('/admin/accuracy/recompute', need('ADMIN'), (req, res) => { recomputeAccuracy(); res.json({ ok: true }); });
  R.get('/admin/payments', need('ADMIN'), (req, res) => res.json(db.prepare('SELECT * FROM payments ORDER BY created DESC LIMIT 200').all()));

  // ---------- background workers ----------
  function recomputeAccuracy(lspId) {
    const ids = lspId ? [lspId] : db.prepare('SELECT user_id FROM lsp_profiles').all().map(r => r.user_id);
    for (const id of ids) {
      const trips = db.prepare("SELECT status, departure_at, departed_at FROM trips WHERE lsp_id=? AND status IN ('DEPARTED','CANCELLED')").all(id);
      const departed = trips.filter(t => t.status === 'DEPARTED'), cancels = trips.filter(t => t.status === 'CANCELLED').length;
      const onTime = departed.filter(t => t.departed_at <= t.departure_at + PUNCT_GRACE_MS).length;
      const ratios = db.prepare("SELECT b.declared_kg d, b.actual_kg a FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE t.lsp_id=? AND b.loading_submitted=1 AND b.actual_kg>0 AND b.declared_kg>0").all(id).map(x => Math.min(x.a, x.d) / Math.max(x.a, x.d));
      db.prepare('UPDATE lsp_profiles SET accuracy_score=?, cancels=? WHERE user_id=?').run(L.accuracyScore({ ratios, departed: departed.length, onTime, cancels }), cancels, id);
    }
  }
  function releaseExpired() {
    for (const b of db.prepare("SELECT * FROM bookings WHERE status='DRAFT' AND hold_expires<?").all(now())) cancelBooking(b, 'HOLD_EXPIRED');
  }
  async function settleDue() {
    for (const b of db.prepare("SELECT * FROM bookings WHERE status='DELIVERED' AND settle_at<=?").all(now())) {
      const t = db.prepare('SELECT lsp_id FROM trips WHERE id=?').get(b.trip_id), base = lspBase(b), fee = r2(base * TAKE), amt = r2(base * (1 - ADVANCE) - fee + b.detention_amount);
      const po = await A.payout({ amount: amt, lsp_id: t.lsp_id, stage: 'LSP_FINAL' });
      if (!po.ok) continue;
      db.transaction(() => {
        const cur = db.prepare('SELECT status FROM bookings WHERE id=?').get(b.id); if (cur.status !== 'DELIVERED') return;
        db.prepare('INSERT INTO payments VALUES(?,?,?,?,?,?,?)').run(uid(), b.id, 'LSP_FINAL', po.ref, amt, 'SUCCESS', now());
        db.prepare("UPDATE bookings SET status='SETTLED', platform_fee=?, updated=? WHERE id=?").run(fee, now(), b.id);
      })();
    }
  }
  const timers = [setInterval(releaseExpired, 30e3), setInterval(() => settleDue().catch(console.error), 60e3), setInterval(() => recomputeAccuracy(), 600e3)];
  timers.forEach(t => t.unref());
  app.locals.mvp = { db, workers: { releaseExpired, settleDue, recomputeAccuracy } };
  app.use('/api/v1', R);
  app.use('/api/v1', (req, res) => fail(res, 404, 'ERR_NOT_FOUND', 'Not found.'));
};
