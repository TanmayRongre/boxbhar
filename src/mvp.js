'use strict';
const express = require('express'), crypto = require('crypto'), fs = require('fs'), path = require('path'), QRCode = require('qrcode');
const L = require('./logic'), A = require('./adapters');

module.exports = function mount(app, { db, auth, softAuth, env, ah }) {
  const R = express.Router(), r2 = L.r2, now = () => Date.now(), uid = () => crypto.randomUUID();
  const UP = env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
  const SB_URL = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const SB_KEY = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const SB_BUCKET = (env.SUPABASE_BUCKET || 'boxbhar-media').trim();
  const useSbStorage = Boolean(SB_URL && SB_KEY);
  if (!useSbStorage) fs.mkdirSync(UP, { recursive: true });

  const fnMin = db.isPg ? 'LEAST' : 'MIN';
  const fnMax = db.isPg ? 'GREATEST' : 'MAX';
  const ADMINS = (env.ADMIN_PHONES || '').split(',').map(s => s.trim()).filter(Boolean);
  const MODES = (env.PHASE1_MODES || 'ROAD').split(',');
  const HOLD_MS = (env.HOLD_MINUTES === undefined ? 15 : +env.HOLD_MINUTES) * 60e3;
  const SETTLE_MS = (env.SETTLE_MINUTES === undefined ? 60 : +env.SETTLE_MINUTES) * 60e3;
  const PUNCT_GRACE_MS = 60 * 60e3, TOKEN = 0.25, ADVANCE = 0.8, TAKE = 0.05, EWAY_LIMIT = 50000;
  const fail = (res, s, code, msg) => res.status(s).json({ error: msg, code });
  const wa = (phone, t) => phone && A.whatsapp(phone, t).catch(() => { });
  const J = s => { try { return JSON.parse(s); } catch (_) { return null; } };
  const ts = v => typeof v === 'number' ? v : Date.parse(v);
  const num = (v, min = 0) => typeof v === 'number' && isFinite(v) && v > min;

  // ---------- auth + roles ----------
  // Loads the user for any request that carries a token, but only *enforces* login on the legacy
  // MVP routes below. v1 routes live in src/v1Routes.js and decide their own auth, so this
  // middleware must not 401 them (that used to shadow the public v1 quote and tracking endpoints).
  const loadUser = ah(async (req, res, next) => {
    if (!req.userId) return next();
    const u = await db.get('SELECT * FROM users WHERE id=?', [req.userId]);
    if (!u) return next();
    if (!u.role && ADMINS.includes(u.phone)) { await db.run("UPDATE users SET role='ADMIN' WHERE id=?", [u.id]); u.role = 'ADMIN'; }
    if (!u.role && await db.get('SELECT 1 FROM trips WHERE driver_phone=?', [u.phone])) { await db.run("UPDATE users SET role='DRIVER' WHERE id=?", [u.id]); u.role = 'DRIVER'; }
    req.user = u; next();
  });
  // Paths handled by v1Routes.js: skip legacy login enforcement so they are not shadowed.
  const V1_OWNED = [
    /^\/?$/, /^\/quote\/?$/, /^\/track\/[^/]+\/?$/, /^\/orders(\/|$)/, /^\/ratings\/?$/,
    /^\/partner(\/|$)/, /^\/ops(\/|$)/, /^\/hubs\/?$/, /^\/vehicle-master\/?$/, /^\/onboarding\/?$/
  ];
  R.use((req, res, next) => (V1_OWNED.some(re => re.test(req.path)) ? softAuth(req, res, next) : auth(req, res, next)), loadUser);
  // Case-insensitive role check: the DB stores 'TRADER'/'LSP'/'ADMIN'/'DRIVER' while v1 code uses lowercase.
  const need = (...roles) => (req, res, next) => {
    const role = String(req.user?.role || '').toLowerCase();
    if (!role) return fail(res, 401, 'ERR_AUTH', 'Please log in again.');
    return roles.some(r => r.toLowerCase() === role) ? next() : fail(res, 403, 'ERR_FORBIDDEN', 'This is not available for your role.');
  };
  const lspOf = id => db.get('SELECT * FROM lsp_profiles WHERE user_id=?', [id]);

  R.get('/me', ah(async (req, res) => {
    const u = req.user;
    res.json({ id: u.id, phone: u.phone, role: u.role, name: u.name, legal_name: u.legal_name, kyc_status: u.kyc_status, kyc_reason: u.kyc_reason, gstin: u.gstin, pan: u.pan, iec: u.iec, hub: u.hub, language: u.language, lsp: u.role === 'LSP' ? await lspOf(u.id) : null, integrations: A.mode });
  }));
  R.get('/vehicle-specs', (req, res) => res.json(L.VEHICLE_SPECS));

  // ---------- AI Photo Space Estimator (Groq Vision + offline fallback) ----------
  function heuristicSpaceEstimate({ mode, vehicle_type, free_cbm, free_kg }) {
    const spec = L.VEHICLE_SPECS[vehicle_type] || L.VEHICLE_SPECS.EICHER_14FT;
    if (mode === 'truck_space') {
      const pct = 45, cbm = r2(spec.cbm * pct / 100), kg = Math.round(spec.kg * pct / 100);
      const approxBoxes = Math.max(4, Math.round(cbm * 4));
      return {
        mode, estimated_free_pct: pct, estimated_free_cbm: cbm, estimated_free_kg: kg,
        suggested_cargo: `Approx. ${approxBoxes} standard cartons (45×40×35 cm) or ${Math.max(1, Math.floor(cbm / 1.8))} pallets`,
        fits_summary: `Estimated ~${pct}% (~${cbm} CBM / ${kg} kg) usable space open on ${spec.label}. Confirm before saving.`,
        confidence: 'medium', source: 'demo_estimate'
      };
    }
    const boxes = 12, avg = { length_cm: 50, width_cm: 40, height_cm: 35 };
    const cbm = r2((avg.length_cm * avg.width_cm * avg.height_cm / 1e6) * boxes), kg = 180;
    const out = {
      mode, cargo_type: 'Stacked export cartons', estimated_boxes: boxes, avg_box_cm: avg,
      estimated_cbm: cbm, estimated_kg: kg,
      fits_summary: `Estimated ~${boxes} boxes (~${cbm} CBM, ~${kg} kg). Review and adjust if needed.`,
      confidence: 'medium', source: 'demo_estimate'
    };
    if (typeof free_cbm === 'number' && isFinite(free_cbm) && typeof free_kg === 'number' && isFinite(free_kg)) {
      out.remaining_cbm = r2(Math.max(0, free_cbm - cbm));
      out.remaining_kg = r2(Math.max(0, free_kg - kg));
      out.fits = cbm <= free_cbm && kg <= free_kg;
    }
    return out;
  }

  async function analyzeSpaceWithGroq(opts) {
    const { mode, mime, data, vehicle_type, body_type, total_cbm, total_kg, free_cbm, free_kg } = opts;
    if (!env.GROQ_API_KEY) return heuristicSpaceEstimate(opts);
    const spec = L.VEHICLE_SPECS[vehicle_type] || L.VEHICLE_SPECS.EICHER_14FT;
    const maxCbm = total_cbm > 0 ? total_cbm : spec.cbm;
    const maxKg = total_kg > 0 ? total_kg : spec.kg;
    const truckCtx = `${spec.label} (${body_type || 'CLOSED'} body, max capacity ${maxKg} kg / ${maxCbm} CBM${free_cbm != null ? `, currently ${free_cbm} CBM & ${free_kg} kg free` : ''})`;
    const prompt = mode === 'truck_space'
      ? `You are a road-freight cargo space estimator. Inspect this photo of a ${truckCtx} interior. Keep estimated_free_cbm strictly within 0 to ${maxCbm} and estimated_free_kg strictly within 0 to ${maxKg}. Return ONLY valid JSON with keys: estimated_free_pct (integer 0-100), estimated_free_cbm (number), estimated_free_kg (number), suggested_cargo (short string of what boxes/pallets fit), fits_summary (1 concise sentence), confidence ("low"|"medium"|"high").`
      : `You are a road-freight cargo estimator for a ${truckCtx}. Inspect this photo of cargo/boxes/cart. Estimate realistic Indian commercial carton/pallet dimensions (each side 5-400 cm) and total weight (1-${maxKg} kg). Return ONLY valid JSON with keys: cargo_type (short string), estimated_boxes (integer 1-2000), avg_box_cm (object with length_cm, width_cm, height_cm integers), estimated_cbm (number), estimated_kg (number), fits_summary (1 concise sentence), confidence ("low"|"medium"|"high").`;
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.GROQ_API_KEY },
        body: JSON.stringify({
          model: env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b',
          temperature: 0.2,
          max_tokens: 350,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${mime};base64,${data}` } }
            ]
          }]
        })
      });
      if (!r.ok) return heuristicSpaceEstimate(opts);
      const j = await r.json();
      const rawText = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      if (!parsed || typeof parsed !== 'object') return heuristicSpaceEstimate(opts);
      if (mode === 'truck_space') {
        const pct = Math.max(0, Math.min(100, Math.round(+parsed.estimated_free_pct || 40)));
        const cbm = r2(Math.max(0.1, Math.min(maxCbm, +parsed.estimated_free_cbm || (maxCbm * pct / 100))));
        const kg = Math.max(10, Math.min(maxKg, Math.round(+parsed.estimated_free_kg || (maxKg * pct / 100))));
        return {
          mode, estimated_free_pct: pct, estimated_free_cbm: cbm, estimated_free_kg: kg,
          suggested_cargo: String(parsed.suggested_cargo || 'Standard export cartons').slice(0, 140),
          fits_summary: String(parsed.fits_summary || `Estimated ~${pct}% (~${cbm} CBM) free space.`).slice(0, 220),
          confidence: ['low', 'medium', 'high'].includes(parsed.confidence) ? parsed.confidence : 'medium',
          source: 'groq_vision'
        };
      }
      const boxes = Math.max(1, Math.min(2000, Math.round(+parsed.estimated_boxes || 10)));
      const ab = parsed.avg_box_cm || {};
      const clampDim = (v, d) => Math.max(5, Math.min(400, Math.round(+v || d)));
      const avg = { length_cm: clampDim(ab.length_cm, 45), width_cm: clampDim(ab.width_cm, 35), height_cm: clampDim(ab.height_cm, 30) };
      const boxCbm = (avg.length_cm * avg.width_cm * avg.height_cm / 1e6) * boxes;
      const cbm = r2(Math.max(0.05, Math.min(maxCbm * 1.5, +parsed.estimated_cbm || boxCbm)));
      const kg = r2(Math.max(1, Math.min(maxKg * 1.5, +parsed.estimated_kg || boxes * 15)));
      const out = {
        mode, cargo_type: String(parsed.cargo_type || 'Commercial cargo').slice(0, 100),
        estimated_boxes: boxes, avg_box_cm: avg, estimated_cbm: cbm, estimated_kg: kg,
        fits_summary: String(parsed.fits_summary || `Estimated ~${boxes} boxes (~${cbm} CBM, ~${kg} kg).`).slice(0, 220),
        confidence: ['low', 'medium', 'high'].includes(parsed.confidence) ? parsed.confidence : 'medium',
        source: 'groq_vision'
      };
      if (typeof free_cbm === 'number' && isFinite(free_cbm) && typeof free_kg === 'number' && isFinite(free_kg)) {
        out.remaining_cbm = r2(Math.max(0, free_cbm - cbm));
        out.remaining_kg = r2(Math.max(0, free_kg - kg));
        out.fits = cbm <= free_cbm && kg <= free_kg;
      }
      return out;
    } catch (_) {
      return heuristicSpaceEstimate(opts);
    }
  }

  R.post('/ai/analyze-space', ah(async (req, res) => {
    const b = req.body || {};
    if (!['truck_space', 'cargo'].includes(b.mode)) return fail(res, 400, 'ERR_MODE', 'Mode must be truck_space or cargo.');
    const mime = String(b.mime || 'image/jpeg');
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(mime)) return fail(res, 400, 'ERR_IMAGE', 'Upload a JPEG, PNG, or WebP image.');
    const data = String(b.data || '').replace(/^data:image\/[a-z]+;base64,/i, '');
    if (!data || data.length < 16) return fail(res, 400, 'ERR_IMAGE', 'Image data is required.');
    const result = await analyzeSpaceWithGroq({
      mode: b.mode, mime, data,
      vehicle_type: b.vehicle_type,
      body_type: b.body_type,
      total_cbm: b.total_cbm != null ? +b.total_cbm : undefined,
      total_kg: b.total_kg != null ? +b.total_kg : undefined,
      free_cbm: b.free_cbm != null ? +b.free_cbm : undefined,
      free_kg: b.free_kg != null ? +b.free_kg : undefined
    });
    res.json(result);
  }));

  // ---------- Module 1: onboarding ----------
  async function kycCheck(b) {
    const t = await A.verifyTax(b); if (!t.ok) return { status: 'ACTION_REQUIRED', reason: t.reason };
    if (b.iec) { const i = await A.verifyIec(b.iec); if (!i.ok) return { status: 'ACTION_REQUIRED', reason: i.reason }; }
    return { status: 'VERIFIED', reason: null };
  }
  const clean = b => ({
    gstin: String(b.gstin || '').trim().toUpperCase(), pan: String(b.pan || '').trim().toUpperCase(), iec: String(b.iec || '').trim().toUpperCase() || null,
    legal_name: String(b.legal_name || '').trim().slice(0, 120), name: String(b.name || '').trim().slice(0, 80), hub: String(b.hub || '').trim().slice(0, 80)
  });

  R.post('/register', ah(async (req, res) => {
    if (req.user.role) return fail(res, 409, 'ERR_ALREADY_REGISTERED', 'You are already registered.');
    const role = req.body.role, c = clean(req.body);
    if (!['TRADER', 'LSP'].includes(role)) return fail(res, 400, 'ERR_BAD_ROLE', 'Choose Trader or Transporter.');
    if (!c.name || !c.legal_name || !c.hub) return fail(res, 400, 'ERR_MISSING', 'Name, legal entity name and operating hub are required.');
    const lang = ['en', 'hi', 'mr'].includes(req.body.language) ? req.body.language : 'en';
    if (role === 'TRADER') {
      const k = await kycCheck(c);
      await db.run('UPDATE users SET role=?,name=?,legal_name=?,gstin=?,pan=?,iec=?,hub=?,language=?,kyc_status=?,kyc_reason=? WHERE id=?', [role, c.name, c.legal_name, c.gstin, c.pan, c.iec, c.hub, lang, k.status, k.reason, req.user.id]);
    } else {
      if (!L.isGstin(c.gstin) || !L.isPan(c.pan)) return fail(res, 400, 'ERR_TAX_ID', 'Enter a valid GSTIN and PAN.');
      const bank = String(req.body.bank_account || '').trim(), upi = String(req.body.upi_id || '').trim();
      if (!bank && !upi) return fail(res, 400, 'ERR_MISSING', 'Add a bank account or UPI ID for payouts.');
      await db.run('UPDATE users SET role=?,name=?,legal_name=?,gstin=?,pan=?,hub=?,language=? WHERE id=?', [role, c.name, c.legal_name, c.gstin, c.pan, c.hub, lang, req.user.id]);
      await db.run('INSERT INTO lsp_profiles(user_id,company_name,pan,gstin,bank_account,upi_id) VALUES(?,?,?,?,?,?)', [req.user.id, c.legal_name, c.pan, c.gstin, bank, upi]);
    }
    res.json({ ok: true });
  }));
  R.put('/trader/kyc', need('TRADER'), ah(async (req, res) => {
    const c = clean({ ...req.user, ...req.body }), k = await kycCheck(c);
    await db.run('UPDATE users SET legal_name=?,gstin=?,pan=?,iec=?,kyc_status=?,kyc_reason=? WHERE id=?', [c.legal_name, c.gstin, c.pan, c.iec, k.status, k.reason, req.user.id]);
    res.json({ kyc_status: k.status, kyc_reason: k.reason });
  }));

  // ---------- uploads (local disk or Supabase Storage) ----------
  const MEDIA = ['RC_DOC', 'INSURANCE_DOC', 'FITNESS_DOC', 'PERMIT_DOC', 'DL_DOC', 'EWAY_DOC', 'INVOICE', 'LOADING_PHOTO', 'EPOD_PHOTO', 'HANDOVER_PHOTO'];
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
  async function party(u, b) {
    const t = await db.get('SELECT * FROM trips WHERE id=?', [b.trip_id]);
    return { trip: t, trader: u.id === b.trader_id, lsp: u.id === t.lsp_id, driver: u.role === 'DRIVER' && t.driver_phone === u.phone, admin: u.role === 'ADMIN' };
  }
  async function saveMediaFile(file, buf, mime) {
    if (useSbStorage) {
      const r = await fetch(`${SB_URL}/storage/v1/object/${encodeURIComponent(SB_BUCKET)}/${file}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + SB_KEY, apikey: SB_KEY, 'Content-Type': mime, 'x-upsert': 'true' },
        body: buf
      });
      if (!r.ok) throw new Error('Supabase Storage upload failed: ' + r.status);
      return;
    }
    fs.writeFileSync(path.join(UP, file), buf);
  }
  R.post('/media', ah(async (req, res) => {
    const { type, mime, data, booking_id } = req.body;
    if (!MEDIA.includes(type) || !EXT[mime] || typeof data !== 'string') return fail(res, 400, 'ERR_MEDIA', 'Unsupported file.');
    const buf = Buffer.from(data, 'base64'); if (!buf.length || buf.length > 10 * 1024 * 1024) return fail(res, 400, 'ERR_MEDIA_SIZE', 'Files must be under 10 MB.');
    if (booking_id) {
      const b = await db.get('SELECT * FROM bookings WHERE id=?', [booking_id]);
      if (!b) return fail(res, 404, 'ERR_NOT_FOUND', 'Booking not found.');
      const p = await party(req.user, b);
      if (!(p.trader || p.lsp || p.driver)) return fail(res, 403, 'ERR_FORBIDDEN', 'Not your booking.');
    }
    const id = uid(), file = id + '.' + EXT[mime];
    await saveMediaFile(file, buf, mime);
    await db.run('INSERT INTO trip_media(id,booking_id,type,file_path,mime,uploaded_by,created) VALUES(?,?,?,?,?,?,?)', [id, booking_id || null, type, file, mime, req.user.id, now()]);
    res.json({ id, type });
  }));
  R.get('/media/:id', ah(async (req, res) => {
    const m = await db.get('SELECT * FROM trip_media WHERE id=?', [req.params.id]); if (!m) return fail(res, 404, 'ERR_NOT_FOUND', 'Not found.');
    let ok = req.user.role === 'ADMIN' || m.uploaded_by === req.user.id;
    if (!ok && m.booking_id) { const b = await db.get('SELECT * FROM bookings WHERE id=?', [m.booking_id]); const p = b && await party(req.user, b); ok = p && (p.trader || p.lsp || p.driver); }
    if (!ok) return fail(res, 403, 'ERR_FORBIDDEN', 'Not allowed.');
    if (useSbStorage) {
      const r = await fetch(`${SB_URL}/storage/v1/object/${encodeURIComponent(SB_BUCKET)}/${m.file_path}`, {
        headers: { Authorization: 'Bearer ' + SB_KEY, apikey: SB_KEY }
      });
      if (!r.ok) return fail(res, 404, 'ERR_NOT_FOUND', 'File not found.');
      return res.type(m.mime).send(Buffer.from(await r.arrayBuffer()));
    }
    res.type(m.mime).sendFile(path.join(UP, m.file_path));
  }));

  // ---------- Module 2: fleet and trips (LSP) ----------
  R.get('/vehicles/lookup', need('LSP', 'ADMIN'), ah(async (req, res) => {
    const r = await A.lookupVehicle(req.query.reg);
    if (!r.ok) return fail(res, 400, 'ERR_VEHICLE', r.reason);
    res.json(r.vehicle);
  }));
  R.post('/vehicles', need('LSP'), ah(async (req, res) => {
    const b = req.body, reg = String(b.reg_number || '').toUpperCase().replace(/\s/g, ''), spec = L.VEHICLE_SPECS[b.truck_type];
    if (!spec) return fail(res, 400, 'ERR_TRUCK_TYPE', 'Choose a vehicle type.');
    if (!num(b.max_weight_kg) || !num(b.max_volume_cbm)) return fail(res, 400, 'ERR_CAPACITY', 'Enter usable weight and volume.');
    if (b.max_weight_kg > spec.kg || b.max_volume_cbm > spec.cbm) return fail(res, 400, 'ERR_CAPACITY_EXCEEDS_SPEC', `A ${spec.label} can carry at most ${spec.kg} kg and ${spec.cbm} CBM.`);
    const v = await A.verifyVehicle(reg); if (!v.ok) return fail(res, 400, 'ERR_VEHICLE', v.reason);
    if (!b.insurance_expiry || Date.parse(b.insurance_expiry) < now()) return fail(res, 400, 'ERR_INSURANCE', 'Insurance must be valid (enter a future expiry date).');
    if (await db.get('SELECT 1 FROM vehicles WHERE reg_number=?', [reg])) return fail(res, 409, 'ERR_DUPLICATE', 'This vehicle is already registered.');
    const docs = {}; for (const k of ['rc', 'insurance', 'fitness', 'permit', 'dl']) if (b.docs && b.docs[k]) docs[k] = b.docs[k];
    const id = uid();
    await db.run('INSERT INTO vehicles(id,lsp_id,reg_number,truck_type,max_weight_kg,max_volume_cbm,insurance_policy,insurance_expiry,docs_json,created) VALUES(?,?,?,?,?,?,?,?,?,?)', [id, req.user.id, reg, b.truck_type, b.max_weight_kg, b.max_volume_cbm, String(b.insurance_policy || '').slice(0, 60), b.insurance_expiry, JSON.stringify(docs), now()]);
    for (const mid of Object.values(docs)) await db.run('UPDATE trip_media SET vehicle_id=? WHERE id=? AND uploaded_by=?', [id, mid, req.user.id]);
    res.json({ id });
  }));
  R.get('/vehicles', need('LSP'), ah(async (req, res) => {
    const rows = await db.all('SELECT * FROM vehicles WHERE lsp_id=? ORDER BY created DESC', [req.user.id]);
    res.json(rows.map(v => ({ ...v, docs: J(v.docs_json) })));
  }));

  R.post('/trips', need('LSP'), ah(async (req, res) => {
    const b = req.body, lsp = await lspOf(req.user.id);
    if (lsp.inspection_status !== 'VERIFIED') return fail(res, 403, 'ERR_LSP_NOT_VERIFIED', 'Your account must pass inspection before you can publish trips.');
    if (lsp.accuracy_score < 50) return fail(res, 403, 'ERR_LISTING_SUSPENDED', 'Listings are suspended while your accuracy score is below 50.');
    const mode = b.mode || 'ROAD'; if (!['ROAD', 'SEA', 'RAIL', 'AIR'].includes(mode) || !MODES.includes(mode)) return fail(res, 400, 'ERR_MODE_NOT_AVAILABLE', 'Only road transport is available in Phase 1.');
    const v = await db.get('SELECT * FROM vehicles WHERE id=? AND lsp_id=?', [b.vehicle_id, req.user.id]); if (!v) return fail(res, 400, 'ERR_VEHICLE', 'Choose one of your vehicles.');
    if (!b.origin_hub || !b.dest_hub) return fail(res, 400, 'ERR_ROUTE', 'Enter origin and destination.');
    const dep = ts(b.departure_at), cut = ts(b.cutoff_at);
    if (!dep || !cut || cut <= now() || cut > dep) return fail(res, 400, 'ERR_TIMES', 'Cutoff must be in the future and not after departure.');
    if (!num(b.total_kg) || !num(b.total_cbm) || !num(b.rate_per_kg)) return fail(res, 400, 'ERR_CAPACITY', 'Enter capacity (kg and CBM) and a rate per kg.');
    if (b.total_kg > v.max_weight_kg || b.total_cbm > v.max_volume_cbm) return fail(res, 400, 'ERR_CAPACITY_EXCEEDS_SPEC', `This vehicle can carry at most ${v.max_weight_kg} kg and ${v.max_volume_cbm} CBM.`);
    const hm = ['EXCLUDED', 'FLAT', 'PER_BOX'].includes(b.hamali_mode) ? b.hamali_mode : 'EXCLUDED', pt = b.pickup_type === 'DOOR_TO_HUB' ? 'DOOR_TO_HUB' : 'HUB_TO_HUB';
    const id = uid(), dp = String(b.driver_phone || '').trim();
    if (dp && !/^[6-9]\d{9}$/.test(dp)) return fail(res, 400, 'ERR_PHONE', 'Driver phone must be a valid 10-digit number.');
    await db.run(`INSERT INTO trips(id,lsp_id,vehicle_id,mode,origin_hub,dest_hub,departure_at,cutoff_at,total_kg,free_kg,total_cbm,free_cbm,rate_per_kg,rate_per_cbm,min_weight_kg,hamali_mode,hamali_amount,pickup_type,pickup_surcharge,body_type,co_load_visible,driver_phone,created)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id, req.user.id, v.id, mode, String(b.origin_hub).trim(), String(b.dest_hub).trim(), dep, cut, b.total_kg, b.total_kg, b.total_cbm, b.total_cbm, b.rate_per_kg, +b.rate_per_cbm || 0, +b.min_weight_kg || 0, hm, +b.hamali_amount || 0, pt, +b.pickup_surcharge || 0, b.body_type === 'OPEN' ? 'OPEN' : 'CLOSED', b.co_load_visible === 'TRADERS_AND_LSPS' ? 'TRADERS_AND_LSPS' : 'TRADERS_ONLY', dp || null, now()]);
    const stops = [...(Array.isArray(b.stops) ? b.stops : []).map(s => [String(s).trim(), 'PICKUP']), [String(b.dest_hub).trim(), 'DROP']].filter(s => s[0]);
    stops.unshift([String(b.origin_hub).trim(), 'ORIGIN']);
    for (let i = 0; i < stops.length; i++) await db.run('INSERT INTO trip_stops(id,trip_id,seq,hub,kind,mode) VALUES(?,?,?,?,?,?)', [uid(), id, i, stops[i][0], stops[i][1], mode]);
    res.json({ id });
  }));
  const tripRow = async t => ({
    ...t,
    vehicle: await db.get('SELECT reg_number,truck_type FROM vehicles WHERE id=?', [t.vehicle_id]),
    stops: await db.all('SELECT hub,kind FROM trip_stops WHERE trip_id=? ORDER BY seq', [t.id])
  });
  R.get('/trips/mine', need('LSP'), ah(async (req, res) => {
    const rows = await db.all('SELECT * FROM trips WHERE lsp_id=? ORDER BY departure_at DESC', [req.user.id]);
    res.json(await Promise.all(rows.map(tripRow)));
  }));

  async function releaseSpace(b, q = db) {
    await q.run(`UPDATE trips SET free_kg=${fnMin}(total_kg,free_kg+?), free_cbm=${fnMin}(total_cbm,free_cbm+?), version=version+1, status=CASE WHEN status='FULL' THEN 'OPEN' ELSE status END WHERE id=?`, [b.chargeable_kg || 0, b.cbm || 0, b.trip_id]);
  }
  async function cancelBooking(b, reason, refund = 0, q = db) {
    if (!L.canMove(b.status, 'CANCELLED')) return false;
    await releaseSpace(b, q);
    await q.run("UPDATE bookings SET status='CANCELLED', cancel_reason=?, refund_due=?, hold_expires=NULL, updated=? WHERE id=?", [reason, refund, now(), b.id]);
    return true;
  }
  R.patch('/trips/:id', need('LSP'), ah(async (req, res) => {
    const t = await db.get('SELECT * FROM trips WHERE id=? AND lsp_id=?', [req.params.id, req.user.id]); if (!t) return fail(res, 404, 'ERR_NOT_FOUND', 'Trip not found.');
    if (['DEPARTED', 'CANCELLED'].includes(t.status)) return fail(res, 409, 'ERR_TRIP_CLOSED', 'This trip is already ' + t.status.toLowerCase() + '.');
    const a = req.body.action, bks = await db.all('SELECT * FROM bookings WHERE trip_id=?', [t.id]);
    if (a === 'update_space') {
      const kg = +req.body.free_kg, cbm = +req.body.free_cbm; if (!(kg >= 0 && cbm >= 0 && kg <= t.total_kg && cbm <= t.total_cbm)) return fail(res, 400, 'ERR_CAPACITY', 'Free space must be between 0 and the trip total.');
      await db.run("UPDATE trips SET free_kg=?, free_cbm=?, version=version+1, status=CASE WHEN ?>0 AND ?>0 THEN 'OPEN' ELSE 'FULL' END WHERE id=?", [kg, cbm, kg, cbm, t.id]);
    } else if (a === 'mark_full') await db.run("UPDATE trips SET status='FULL', version=version+1 WHERE id=?", [t.id]);
    else if (a === 'mark_departed') {
      await db.tx(async q => {
        await q.run("UPDATE trips SET status='DEPARTED', departed_at=?, version=version+1 WHERE id=?", [now(), t.id]);
        for (const b of bks) { if (b.status === 'LOADED') await q.run("UPDATE bookings SET status='IN_TRANSIT', updated=? WHERE id=?", [now(), b.id]); else if (['DRAFT', 'SLOT_LOCKED', 'EWAY_VERIFIED'].includes(b.status)) await cancelBooking(b, 'TRIP_DEPARTED_WITHOUT_CARGO', b.token_paid ? 1 : 0, q); }
      });
      for (const b of bks.filter(b => b.status === 'LOADED')) wa((await db.get('SELECT phone FROM users WHERE id=?', [b.trader_id])).phone, 'Your cargo is now in transit.');
      await recomputeAccuracy(req.user.id);
    } else if (a === 'cancel') {
      if (bks.some(b => ['LOADED', 'IN_TRANSIT', 'DELIVERED', 'SETTLED', 'DISPUTED'].includes(b.status))) return fail(res, 409, 'ERR_TRIP_IN_PROGRESS', 'This trip already has loaded cargo and cannot be cancelled here. Contact BoxBhar Ops.');
      await db.tx(async q => {
        for (const b of bks) await cancelBooking(b, 'TRIP_CANCELLED_BY_LSP', b.token_paid ? 1 : 0, q);
        await q.run("UPDATE trips SET status='CANCELLED', version=version+1 WHERE id=?", [t.id]);
        await q.run(`UPDATE lsp_profiles SET cancels=cancels+1, accuracy_score=${fnMax}(0,accuracy_score-5) WHERE user_id=?`, [req.user.id]);
      });
      await recomputeAccuracy(req.user.id);
    } else if (a === 'assign_driver') {
      const p = String(req.body.phone || '').trim(); if (!/^[6-9]\d{9}$/.test(p)) return fail(res, 400, 'ERR_PHONE', 'Enter a valid 10-digit driver number.');
      await db.run('UPDATE trips SET driver_phone=? WHERE id=?', [p, t.id]);
    } else return fail(res, 400, 'ERR_ACTION', 'Unknown action.');
    res.json({ ok: true, lsp: await lspOf(req.user.id) });
  }));

  // ---------- Module 3: space board, pricing, booking ----------
  R.get('/trips/search', need('TRADER', 'ADMIN'), ah(async (req, res) => {
    const q = req.query, w = ["t.status='OPEN'", 't.cutoff_at>?', "l.inspection_status='VERIFIED'", 'l.accuracy_score>=50', "t.mode='ROAD'"], p = [now()];
    const like = db.isPg ? 'ILIKE' : 'LIKE';
    if (q.origin) { w.push(`t.origin_hub ${like} ?`); p.push('%' + q.origin + '%'); } if (q.dest) { w.push(`t.dest_hub ${like} ?`); p.push('%' + q.dest + '%'); }
    if (q.from) { w.push('t.departure_at>=?'); p.push(ts(q.from)); } if (q.to) { w.push('t.departure_at<=?'); p.push(ts(q.to) + 86400e3); }
    if (q.body === 'CLOSED' || q.body === 'OPEN') { w.push('t.body_type=?'); p.push(q.body); }
    if (+q.kg > 0) { w.push('t.free_kg>=?'); p.push(+q.kg); } if (+q.cbm > 0) { w.push('t.free_cbm>=?'); p.push(+q.cbm); }
    if (+q.min_score > 0) { w.push('l.accuracy_score>=?'); p.push(+q.min_score); }
    const rows = await db.all(`SELECT t.*, l.accuracy_score, l.company_name FROM trips t JOIN lsp_profiles l ON l.user_id=t.lsp_id WHERE ${w.join(' AND ')} ORDER BY (l.accuracy_score>85) DESC, t.departure_at LIMIT 50`, p);
    res.json(await Promise.all(rows.map(async t => ({
      ...await tripRow(t), driver_phone: undefined, accuracy_score: t.accuracy_score, company_name: t.company_name, verified_accurate: t.accuracy_score > 85, verified_lsp: true,
      departs_in_ms: t.departure_at - now(), all_in_rate_per_kg: r2(t.rate_per_kg * (1 + L.GST_RATE))
    }))));
  }));

  function readCargo(b, trip) {
    const boxes = (Array.isArray(b.boxes) ? b.boxes : []).slice(0, 50).map(x => ({ length_cm: +x.length_cm, width_cm: +x.width_cm, height_cm: +x.height_cm, qty: Math.floor(+x.qty) }));
    if (!boxes.length || boxes.some(x => !(x.length_cm > 0 && x.width_cm > 0 && x.height_cm > 0 && x.qty > 0 && x.length_cm < 2000 && x.width_cm < 2000 && x.height_cm < 2000))) return { err: 'Enter length, width, height (cm) and quantity for every box type.' };
    if (!num(+b.actual_kg)) return { err: 'Enter the actual gross weight in kg.' };
    const gm = b.gst_mode === 'RCM' ? 'RCM' : 'FORWARD';
    return { boxes, actual: +b.actual_kg, gm, quote: L.price({ boxes, actual_kg: +b.actual_kg, trip, gst_mode: gm }) };
  }
  // Legacy booking quote. /quote itself belongs to the v1 public estimator (src/v1Routes.js).
  R.post('/quote/booking', need('TRADER'), ah(async (req, res) => {
    const t = await db.get('SELECT * FROM trips WHERE id=?', [req.body.trip_id]); if (!t) return fail(res, 404, 'ERR_NOT_FOUND', 'Trip not found.');
    const c = readCargo(req.body, t); if (c.err) return fail(res, 400, 'ERR_CARGO', c.err); res.json(c.quote);
  }));

  R.post('/bookings', need('TRADER'), ah(async (req, res) => {
    const u = req.user, b = req.body;
    if (u.kyc_status !== 'VERIFIED') return fail(res, 403, 'ERR_KYC_REQUIRED', 'Complete KYC verification before booking.');
    if (b.declaration !== true) return fail(res, 400, 'ERR_DECLARATION_REQUIRED', 'You must accept the cargo declaration.');
    const route = b.route_type === 'EXIM' ? 'EXIM' : 'DOMESTIC'; if (route === 'EXIM' && !u.iec) return fail(res, 400, 'ERR_IEC_REQUIRED', 'An IEC is required for export/import shipments. Add it in your profile.');
    const t = await db.get('SELECT t.*, l.inspection_status, l.accuracy_score FROM trips t JOIN lsp_profiles l ON l.user_id=t.lsp_id WHERE t.id=?', [b.trip_id]);
    if (!t) return fail(res, 404, 'ERR_NOT_FOUND', 'Trip not found.');
    if (t.status !== 'OPEN' || t.cutoff_at <= now() || t.inspection_status !== 'VERIFIED' || t.accuracy_score < 50) return fail(res, 409, 'ERR_TRIP_UNAVAILABLE', 'This trip is no longer open for booking.');
    const c = readCargo(b, t); if (c.err) return fail(res, 400, 'ERR_CARGO', c.err);
    const val = +b.cargo_value; if (!(val > 0)) return fail(res, 400, 'ERR_CARGO', 'Enter the declared cargo value in rupees.');
    const cn = b.consignee || {}; if (!cn.name || !cn.address) return fail(res, 400, 'ERR_CONSIGNEE', 'Enter the consignee name and address.');
    const q = c.quote, id = uid();
    try {
      await db.tx(async tx => {
        const cur = await tx.get('SELECT version FROM trips WHERE id=?', [t.id]);
        const r = await tx.run("UPDATE trips SET free_kg=free_kg-?, free_cbm=free_cbm-?, version=version+1 WHERE id=? AND version=? AND status='OPEN' AND free_kg>=? AND free_cbm>=?", [q.chargeable_kg, q.cbm, t.id, cur.version, q.chargeable_kg, q.cbm]);
        if (r.changes !== 1) throw new Error('NO_CAPACITY');
        await tx.run(`INSERT INTO bookings(id,trip_id,trader_id,mode,status,declared_kg,volumetric_kg,chargeable_kg,cbm,actual_kg,box_count,boxes_json,cargo_value,route_type,gst_mode,base_freight,fees,gst,total_amount,orig_total,hold_expires,consignee_json,consignor_json,declaration,created,updated)
          VALUES(?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`, [id, t.id, u.id, t.mode, c.actual, q.volumetric_kg, q.chargeable_kg, q.cbm, c.actual, q.box_count, JSON.stringify(c.boxes), val, route, c.gm, q.base_freight, q.fees, q.gst, q.total, q.total, now() + HOLD_MS,
          JSON.stringify({ name: String(cn.name).slice(0, 100), gstin: String(cn.gstin || '').slice(0, 15), address: String(cn.address).slice(0, 300), phone: String(cn.phone || '').slice(0, 15) }),
          JSON.stringify({ name: u.legal_name, gstin: u.gstin, address: String(b.pickup_address || u.hub || '').slice(0, 300) }), now(), now()]);
      });
    } catch (e) { if (e.message === 'NO_CAPACITY') return fail(res, 409, 'ERR_NO_CAPACITY', 'Sorry, that space was just taken. Please search again.'); throw e; }
    res.json({ id, hold_expires: now() + HOLD_MS, quote: q });
  }));

  async function shape(b, u) {
    const p = await party(u, b), t = p.trip, tr = await db.get('SELECT name,legal_name,gstin,phone FROM users WHERE id=?', [b.trader_id]), lsp = await lspOf(t.lsp_id);
    const o = {
      ...b, boxes: J(b.boxes_json), consignee: J(b.consignee_json), consignor: J(b.consignor_json), trip: await tripRow(t), trader: p.lsp || p.admin ? (b.status === 'DRAFT' ? { legal_name: tr.legal_name } : tr) : undefined, lsp_name: lsp.company_name,
      payments: await db.all('SELECT stage,amount,status,gateway_ref,created FROM payments WHERE booking_id=? ORDER BY created', [b.id]), media: await db.all('SELECT id,type,created FROM trip_media WHERE booking_id=?', [b.id]),
      token_due: r2(b.total_amount * TOKEN), view: p.trader ? 'TRADER' : p.lsp ? 'LSP' : p.admin ? 'ADMIN' : 'DRIVER'
    };
    delete o.boxes_json; delete o.consignee_json; delete o.consignor_json; delete o.lr_json; delete o.trip.driver_phone;
    if (!p.trader) { delete o.pickup_otp; delete o.delivery_otp; }
    if (p.lsp) { delete o.total_amount; delete o.gst; delete o.balance_due; delete o.orig_total; o.lsp_base = r2(b.base_freight + b.fees); }
    return o;
  }
  async function mine(req, b) { const p = await party(req.user, b); return p.trader || p.lsp || p.admin; }
  R.get('/bookings', need('TRADER', 'LSP', 'ADMIN'), ah(async (req, res) => {
    const r = req.user.role;
    const rows = r === 'TRADER' ? await db.all('SELECT * FROM bookings WHERE trader_id=? ORDER BY created DESC LIMIT 100', [req.user.id])
      : r === 'LSP' ? await db.all("SELECT b.* FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE t.lsp_id=? AND b.status<>'DRAFT' ORDER BY b.created DESC LIMIT 100", [req.user.id])
        : await db.all('SELECT * FROM bookings ORDER BY created DESC LIMIT 100');
    res.json(await Promise.all(rows.map(async b => { const o = await shape(b, req.user); return { id: o.id, status: o.status, view: o.view, created: o.created, route: o.trip.origin_hub + ' to ' + o.trip.dest_hub, chargeable_kg: o.chargeable_kg, total_amount: o.total_amount, lsp_base: o.lsp_base, hold_expires: o.hold_expires }; })));
  }));
  const getB = async (req, res) => { const b = await db.get('SELECT * FROM bookings WHERE id=?', [req.params.id]); if (!b) { fail(res, 404, 'ERR_NOT_FOUND', 'Booking not found.'); return null; } if (!await mine(req, b)) { fail(res, 403, 'ERR_FORBIDDEN', 'Not your booking.'); return null; } return b; };
  R.get('/bookings/:id', need('TRADER', 'LSP', 'ADMIN'), ah(async (req, res) => { const b = await getB(req, res); if (b) res.json(await shape(b, req.user)); }));

  // ---------- Module 4: two-stage payments ----------
  const lspBase = b => r2(b.base_freight + b.fees);
  R.post('/bookings/:id/pay', need('TRADER'), ah(async (req, res) => {
    let b = await getB(req, res); if (!b) return;
    const stage = req.body.stage;
    if (stage === 'TOKEN') {
      if (b.status !== 'DRAFT') return fail(res, 409, 'ERR_STATE', 'The token has already been paid or the booking is closed.');
      if (b.hold_expires < now()) { await cancelBooking(b, 'HOLD_EXPIRED'); return fail(res, 410, 'ERR_HOLD_EXPIRED', 'Your 15-minute hold expired and the space was released. Please book again.'); }
      const amt = r2(b.total_amount * TOKEN), g = await A.collect({ amount: amt, booking_id: b.id, stage });
      if (!g.ok) return fail(res, 402, 'ERR_PAYMENT', 'Payment failed.');
      const done = await db.tx(async tx => {
        b = await tx.get('SELECT * FROM bookings WHERE id=?', [b.id]); if (b.status !== 'DRAFT') return false;
        await tx.run('INSERT INTO payments VALUES(?,?,?,?,?,?,?)', [uid(), b.id, 'TOKEN', g.ref, amt, 'SUCCESS', now()]);
        await tx.run("UPDATE bookings SET status='SLOT_LOCKED', token_paid=1, hold_expires=NULL, updated=? WHERE id=?", [now(), b.id]); return true;
      });
      if (!done) return fail(res, 409, 'ERR_STATE', 'This booking changed. Refresh and try again.');
      const p = await party(req.user, b);
      wa((await db.get('SELECT phone FROM users WHERE id=?', [p.trip.lsp_id])).phone, 'New booking: space locked on your trip.');
      return res.json({ ok: true, status: 'SLOT_LOCKED', amount: amt });
    }
    if (stage === 'BALANCE') {
      if (b.status !== 'EWAY_VERIFIED' || !b.loading_submitted || b.balance_paid) return fail(res, 409, 'ERR_STATE', 'Balance is due only after the driver has recorded loading.');
      const amt = r2(b.balance_due), g = await A.collect({ amount: amt, booking_id: b.id, stage });
      if (!g.ok) return fail(res, 402, 'ERR_PAYMENT', 'Payment failed.');
      const base = lspBase(b), adv = r2(base * ADVANCE), p = await party(req.user, b), po = await A.payout({ amount: adv, lsp_id: p.trip.lsp_id, stage: 'LSP_ADVANCE' });
      const lr = await compileLR(b);
      await db.tx(async tx => {
        await tx.run('INSERT INTO payments VALUES(?,?,?,?,?,?,?)', [uid(), b.id, 'BALANCE', g.ref, amt, 'SUCCESS', now()]);
        await tx.run('INSERT INTO payments VALUES(?,?,?,?,?,?,?)', [uid(), b.id, 'LSP_ADVANCE', po.ref || null, adv, po.ok ? 'SUCCESS' : 'FAILED', now()]);
        await tx.run("UPDATE bookings SET status='LOADED', balance_paid=1, lr_number=?, lr_json=?, updated=? WHERE id=?", [lr.number, JSON.stringify(lr), now(), b.id]);
      });
      return res.json({ ok: true, status: 'LOADED', lr_number: lr.number });
    }
    fail(res, 400, 'ERR_STAGE', 'Unknown payment stage.');
  }));
  R.post('/bookings/:id/cancel', need('TRADER'), ah(async (req, res) => {
    const b = await getB(req, res); if (!b) return;
    if (!['DRAFT', 'SLOT_LOCKED', 'EWAY_VERIFIED'].includes(b.status)) return fail(res, 409, 'ERR_STATE', 'This booking can no longer be cancelled.');
    await cancelBooking(b, 'CANCELLED_BY_TRADER', 0); res.json({ ok: true, note: b.token_paid ? 'The 25% slot token is non-refundable.' : undefined });
  }));

  // ---------- Module 5: compliance + driver flow ----------
  R.post('/bookings/:id/eway', need('TRADER'), ah(async (req, res) => {
    const b = await getB(req, res); if (!b) return;
    if (b.status !== 'SLOT_LOCKED') return fail(res, 409, 'ERR_STATE', 'Pay the slot token first.');
    const no = String(req.body.number || '').trim(), required = b.cargo_value > EWAY_LIMIT;
    if (required) {
      if (!/^\d{12}$/.test(no)) return fail(res, 400, 'ERR_EWAY', 'Enter the 12-digit e-Way bill number.');
      if (!await db.get("SELECT 1 FROM trip_media WHERE id=? AND booking_id=? AND type='EWAY_DOC' AND uploaded_by=?", [req.body.file_id, b.id, req.user.id])) return fail(res, 400, 'ERR_EWAY_DOC', 'Attach the e-Way bill PDF or image.');
    } else if (no && !/^\d{12}$/.test(no)) return fail(res, 400, 'ERR_EWAY', 'The e-Way bill number must be 12 digits.');
    const otp = () => String(crypto.randomInt(1000, 10000));
    await db.run("UPDATE bookings SET status='EWAY_VERIFIED', eway_bill_no=?, pickup_otp=?, delivery_otp=?, updated=? WHERE id=?", [no || null, otp(), otp(), now(), b.id]);
    res.json({ ok: true, status: 'EWAY_VERIFIED', required });
  }));

  const driverBooking = async (req, res) => {
    const b = await db.get('SELECT * FROM bookings WHERE id=?', [req.params.id]); if (!b) { fail(res, 404, 'ERR_NOT_FOUND', 'Not found.'); return null; }
    if (!(await party(req.user, b)).driver) { fail(res, 403, 'ERR_FORBIDDEN', 'This pickup is not assigned to you.'); return null; } return b;
  };
  R.get('/driver/bookings', need('DRIVER'), ah(async (req, res) => {
    const rows = await db.all("SELECT b.* FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE t.driver_phone=? AND b.status IN ('EWAY_VERIFIED','LOADED','IN_TRANSIT','DISPUTED') ORDER BY t.departure_at", [req.user.phone]);
    res.json(await Promise.all(rows.map(async b => { const t = await db.get('SELECT origin_hub,dest_hub,departure_at FROM trips WHERE id=?', [b.trip_id]); return { id: b.id, status: b.status, origin: t.origin_hub, dest: t.dest_hub, departure_at: t.departure_at, consignor: J(b.consignor_json), consignee: J(b.consignee_json), box_count: b.box_count, loading_submitted: !!b.loading_submitted }; })));
  }));
  const ownMedia = async (ids, type, b, uid_) => {
    for (const id of ids) if (!await db.get('SELECT 1 FROM trip_media WHERE id=? AND booking_id=? AND type=? AND uploaded_by=?', [id, b.id, type, uid_])) return false;
    return true;
  };
  const otpOk = async (b, field, code) => { if (b.otp_attempts >= 5) return 'locked'; if (String(code) === b[field]) return 'ok'; await db.run('UPDATE bookings SET otp_attempts=otp_attempts+1 WHERE id=?', [b.id]); return 'bad'; };

  R.post('/driver/bookings/:id/load', need('DRIVER'), ah(async (req, res) => {
    const b = await driverBooking(req, res); if (!b) return;
    if (b.status !== 'EWAY_VERIFIED' || b.loading_submitted) return fail(res, 409, 'ERR_STATE', 'This pickup is not ready for loading.');
    const o = await otpOk(b, 'pickup_otp', req.body.otp); if (o === 'locked') return fail(res, 429, 'ERR_OTP_LOCKED', 'Too many wrong codes. Ask BoxBhar Ops.'); if (o === 'bad') return fail(res, 400, 'ERR_OTP', 'That pickup OTP is wrong.');
    const photos = Array.isArray(req.body.photos) ? req.body.photos : []; if (photos.length < 2 || photos.length > 4 || !await ownMedia(photos, 'LOADING_PHOTO', b, req.user.id)) return fail(res, 400, 'ERR_PHOTOS', 'Upload 2 to 4 photos of the cargo in the vehicle.');
    const kg = +req.body.actual_kg; if (!(kg > 0)) return fail(res, 400, 'ERR_WEIGHT', 'Enter the actual weight in kg.');
    const t = await db.get('SELECT * FROM trips WHERE id=?', [b.trip_id]), variance = r2((kg - b.declared_kg) / b.declared_kg * 100);
    let total = b.total_amount, base = b.base_freight, fees = b.fees, gst = b.gst, charge = b.chargeable_kg, status = 'EWAY_VERIFIED', balance = r2(b.orig_total * (1 - TOKEN));
    if (variance > 5) {
      const q = L.price({ boxes: J(b.boxes_json), actual_kg: kg, trip: t, gst_mode: b.gst_mode });
      total = q.total; base = q.base_freight; fees = q.fees; gst = q.gst; balance = r2(b.orig_total * (1 - TOKEN) + (q.total - b.orig_total));
      await db.run(`UPDATE trips SET free_kg=${fnMax}(0,free_kg-?), version=version+1 WHERE id=?`, [Math.max(0, q.chargeable_kg - charge), t.id]); charge = q.chargeable_kg;
    }
    if (variance > 20) status = 'DISPUTED';
    await db.run('UPDATE bookings SET actual_kg=?, variance_pct=?, total_amount=?, base_freight=?, fees=?, gst=?, chargeable_kg=?, balance_due=?, loading_submitted=?, status=?, updated=? WHERE id=?',
      [kg, variance, total, base, fees, gst, charge, balance, status === 'DISPUTED' ? 0 : 1, status, now(), b.id]);
    await recomputeAccuracy(t.lsp_id);
    res.json({ ok: true, status, variance_pct: variance });
  }));
  R.post('/driver/bookings/:id/deliver', need('DRIVER'), ah(async (req, res) => {
    const b = await driverBooking(req, res); if (!b) return;
    if (b.status !== 'IN_TRANSIT') return fail(res, 409, 'ERR_STATE', 'This shipment is not in transit.');
    const o = await otpOk(b, 'delivery_otp', req.body.otp); if (o === 'locked') return fail(res, 429, 'ERR_OTP_LOCKED', 'Too many wrong codes. Ask BoxBhar Ops.'); if (o === 'bad') return fail(res, 400, 'ERR_OTP', 'That delivery OTP is wrong.');
    if (!req.body.epod || !await ownMedia([req.body.epod], 'EPOD_PHOTO', b, req.user.id)) return fail(res, 400, 'ERR_EPOD', 'Take a photo of the signed delivery receipt.');
    await db.run("UPDATE bookings SET status='DELIVERED', delivered_at=?, settle_at=?, updated=? WHERE id=?", [now(), now() + SETTLE_MS, now(), b.id]);
    wa((await db.get('SELECT phone FROM users WHERE id=?', [b.trader_id])).phone, 'Your cargo has been delivered.');
    res.json({ ok: true, status: 'DELIVERED' });
  }));
  R.post('/bookings/:id/depart', need('LSP'), ah(async (req, res) => {
    const b = await getB(req, res); if (!b) return; if (!(await party(req.user, b)).lsp) return fail(res, 403, 'ERR_FORBIDDEN', 'Not your trip.');
    if (b.status !== 'LOADED') return fail(res, 409, 'ERR_STATE', 'Only loaded bookings can depart.');
    await db.run("UPDATE bookings SET status='IN_TRANSIT', updated=? WHERE id=?", [now(), b.id]); res.json({ ok: true });
  }));

  async function compileLR(b) {
    const t = await db.get('SELECT * FROM trips WHERE id=?', [b.trip_id]), v = await db.get('SELECT * FROM vehicles WHERE id=?', [t.vehicle_id]), lsp = await lspOf(t.lsp_id);
    const n = Number((await db.get('SELECT COUNT(*) c FROM bookings WHERE lr_number IS NOT NULL')).c) + 1, number = `BB-LR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(n).padStart(4, '0')}`;
    const verifyUrl = `${env.PUBLIC_URL || 'http://localhost:' + (env.PORT || 3000)}/api/v1/lr-verify/${number}`;
    return {
      number, issued_at: now(), consignor: J(b.consignor_json), consignee: J(b.consignee_json), cargo_value: b.cargo_value, chargeable_kg: b.chargeable_kg, box_count: b.box_count, eway_bill_no: b.eway_bill_no,
      vehicle: v.reg_number, driver_mobile: t.driver_phone, carrier: lsp.company_name, insurance: { policy: v.insurance_policy, valid_until: v.insurance_expiry }, route: `${t.origin_hub} to ${t.dest_hub}`, qr: await QRCode.toDataURL(verifyUrl), verify_url: verifyUrl
    };
  }
  R.get('/bookings/:id/lr', ah(async (req, res) => { const b = await getB(req, res); if (!b) return; if (!b.lr_json) return fail(res, 404, 'ERR_NO_LR', 'The lorry receipt is created when cargo is loaded.'); res.json(J(b.lr_json)); }));

  // ---------- Module 6: booking-scoped chat ----------
  R.get('/bookings/:id/chat', ah(async (req, res) => {
    const b = await getB(req, res); if (!b) return; const p = await party(req.user, b); if (!p.trader && !p.lsp) return fail(res, 403, 'ERR_FORBIDDEN', 'Chat is only for the trader and the transporter.');
    const rows = await db.all('SELECT id, sender_id, message_text text, kind, lat, lng, masked_flag masked, created FROM chat_messages WHERE booking_id=? ORDER BY created, id', [b.id]);
    res.json(rows.map(m => ({ ...m, mine: m.sender_id === req.user.id, sender_id: undefined })));
  }));
  R.post('/bookings/:id/chat', ah(async (req, res) => {
    const b = await getB(req, res); if (!b) return; const p = await party(req.user, b); if (!p.trader && !p.lsp) return fail(res, 403, 'ERR_FORBIDDEN', 'Chat is only for the trader and the transporter.');
    if (b.status === 'CANCELLED') return fail(res, 409, 'ERR_STATE', 'This booking is cancelled.');
    let text = String(req.body.text || '').trim().slice(0, 1000), kind = 'TEXT', lat = null, lng = null, masked = false;
    if (req.body.lat !== undefined) { lat = +req.body.lat; lng = +req.body.lng; if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return fail(res, 400, 'ERR_LOCATION', 'Invalid location.'); kind = 'LOCATION'; text = text || 'Location pin'; }
    if (!text) return fail(res, 400, 'ERR_EMPTY', 'Type a message first.');
    if (b.status === 'DRAFT') { const m = L.maskContacts(text); text = m.text; masked = m.masked; }
    await db.run('INSERT INTO chat_messages(id,booking_id,sender_id,message_text,kind,lat,lng,masked_flag,created) VALUES(?,?,?,?,?,?,?,?,?)', [uid(), b.id, req.user.id, text, kind, lat, lng, masked ? 1 : 0, now()]);
    const other = p.trader ? await db.get('SELECT phone FROM users WHERE id=?', [p.trip.lsp_id]) : await db.get('SELECT phone FROM users WHERE id=?', [b.trader_id]);
    wa(other.phone, 'New message on your BoxBhar booking.');
    res.json({ ok: true, masked });
  }));
  app.get('/api/v1/lr-verify/:number', ah(async (req, res) => {
    const b = await db.get('SELECT lr_json, status FROM bookings WHERE lr_number=?', [req.params.number]); if (!b) return fail(res, 404, 'ERR_NOT_FOUND', 'No such lorry receipt.');
    const l = J(b.lr_json); res.json({ valid: true, number: l.number, issued_at: l.issued_at, vehicle: l.vehicle, route: l.route, carrier: l.carrier, status: b.status });
  }));

  // ---------- Module 7: ops ----------
  R.get('/admin/lsps', need('ADMIN'), ah(async (req, res) => {
    const st = req.query.status || null;
    const rows = st
      ? await db.all('SELECT l.*, u.phone, (SELECT COUNT(*) FROM vehicles v WHERE v.lsp_id=l.user_id) vehicles FROM lsp_profiles l JOIN users u ON u.id=l.user_id WHERE l.inspection_status=? ORDER BY l.user_id DESC', [st])
      : await db.all('SELECT l.*, u.phone, (SELECT COUNT(*) FROM vehicles v WHERE v.lsp_id=l.user_id) vehicles FROM lsp_profiles l JOIN users u ON u.id=l.user_id ORDER BY l.user_id DESC');
    res.json(rows.map(r => ({ ...r, vehicles: Number(r.vehicles) })));
  }));
  R.get('/admin/lsps/:id', need('ADMIN'), ah(async (req, res) => {
    const l = await lspOf(+req.params.id); if (!l) return fail(res, 404, 'ERR_NOT_FOUND', 'Not found.');
    const vs = await db.all('SELECT * FROM vehicles WHERE lsp_id=?', [l.user_id]);
    res.json({ ...l, vehicles: vs.map(v => ({ ...v, docs: J(v.docs_json) })) });
  }));
  R.post('/admin/lsps/:id/review', need('ADMIN'), ah(async (req, res) => {
    const l = await lspOf(+req.params.id); if (!l) return fail(res, 404, 'ERR_NOT_FOUND', 'Not found.');
    const a = req.body.action, reason = String(req.body.reason || '').trim().slice(0, 300), notes = String(req.body.notes || '').slice(0, 1000);
    if (a === 'approve') {
      const vs = await db.all('SELECT * FROM vehicles WHERE lsp_id=?', [l.user_id]); if (!vs.length) return fail(res, 400, 'ERR_NO_VEHICLES', 'Add at least one vehicle before approval.');
      for (const v of vs) { const r = await A.verifyVehicle(v.reg_number); if (!r.ok) return fail(res, 400, 'ERR_VEHICLE', `${v.reg_number}: ${r.reason}`); }
      await db.run("UPDATE lsp_profiles SET inspection_status='VERIFIED', review_reason=NULL, review_notes=?, bank_verified=1 WHERE user_id=?", [notes, l.user_id]);
    } else if (a === 'reject' || a === 'suspend') {
      if (!reason) return fail(res, 400, 'ERR_REASON', 'A reason is required.');
      await db.run('UPDATE lsp_profiles SET inspection_status=?, review_reason=?, review_notes=? WHERE user_id=?', [a === 'reject' ? 'REJECTED' : 'SUSPENDED', reason, notes, l.user_id]);
      if (a === 'suspend') await db.run("UPDATE trips SET status='FULL' WHERE lsp_id=? AND status='OPEN'", [l.user_id]);
    } else return fail(res, 400, 'ERR_ACTION', 'Unknown action.');
    res.json({ ok: true });
  }));
  R.get('/admin/disputes', need('ADMIN'), ah(async (req, res) => {
    const rows = await db.all("SELECT * FROM bookings WHERE status='DISPUTED' ORDER BY updated");
    res.json(await Promise.all(rows.map(async b => { const o = await shape(b, req.user); return { id: o.id, route: o.trip.origin_hub + ' to ' + o.trip.dest_hub, declared_kg: o.declared_kg, actual_kg: o.actual_kg, variance_pct: o.variance_pct, orig_total: o.orig_total, vehicle_type: o.trip.vehicle.truck_type, detention_per_day: L.VEHICLE_SPECS[o.trip.vehicle.truck_type].detention, media: o.media }; })));
  }));
  R.post('/admin/disputes/:id/resolve', need('ADMIN'), ah(async (req, res) => {
    const b = await db.get("SELECT * FROM bookings WHERE id=? AND status='DISPUTED'", [req.params.id]); if (!b) return fail(res, 404, 'ERR_NOT_FOUND', 'No open dispute with that id.');
    const t = await db.get('SELECT * FROM trips WHERE id=?', [b.trip_id]), v = await db.get('SELECT truck_type FROM vehicles WHERE id=?', [t.vehicle_id]);
    const a = req.body.action, adj = +req.body.adjustment || 0, days = Math.max(0, Math.floor(+req.body.detention_days || 0)), det = days * L.VEHICLE_SPECS[v.truck_type].detention;
    if (!['accept_actual', 'keep_declared'].includes(a)) return fail(res, 400, 'ERR_ACTION', 'Choose accept_actual or keep_declared.');
    let total = b.orig_total, base = b.base_freight, fees = b.fees, gst = b.gst, charge = b.chargeable_kg;
    if (a === 'accept_actual') { const q = L.price({ boxes: J(b.boxes_json), actual_kg: b.actual_kg, trip: t, gst_mode: b.gst_mode }); total = q.total; base = q.base_freight; fees = q.fees; gst = q.gst; charge = q.chargeable_kg; }
    else { base = b.orig_total / (1 + (b.gst_mode === 'RCM' ? 0 : L.GST_RATE)) - b.fees; gst = b.orig_total - base - b.fees; base = r2(base); gst = r2(gst); }
    const balance = r2(b.orig_total * (1 - TOKEN) + (total - b.orig_total) + adj + det);
    await db.run("UPDATE bookings SET status='EWAY_VERIFIED', loading_submitted=1, total_amount=?, base_freight=?, fees=?, gst=?, chargeable_kg=?, balance_due=?, adjustments=?, detention_amount=?, dispute_note=?, updated=? WHERE id=?",
      [total, base, fees, gst, charge, Math.max(0, balance), adj, det, String(req.body.note || '').slice(0, 500), now(), b.id]);
    res.json({ ok: true, balance_due: Math.max(0, balance), detention_amount: det });
  }));
  R.get('/admin/overview', need('ADMIN'), ah(async (req, res) => {
    const by = {}; for (const r of await db.all('SELECT status, COUNT(*) c FROM bookings GROUP BY status')) by[r.status] = Number(r.c);
    const open = await db.get("SELECT COALESCE(SUM(total_cbm),0) tc, COALESCE(SUM(free_cbm),0) fc, COALESCE(SUM(total_kg),0) tk, COALESCE(SUM(free_kg),0) fk FROM trips WHERE status IN ('OPEN','FULL','DEPARTED')");
    const gmv = r2((await db.get("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE stage IN ('TOKEN','BALANCE') AND status='SUCCESS'")).s);
    const pending = Number((await db.get("SELECT COUNT(*) c FROM lsp_profiles WHERE inspection_status='PENDING_INSPECTION'")).c);
    res.json({
      bookings_by_status: by, gmv, pending_inspections: pending,
      open_disputes: by.DISPUTED || 0, fill_rate_pct: open.tk ? r2((1 - open.fk / open.tk) * 100) : 0, fill_rate_cbm_pct: open.tc ? r2((1 - open.fc / open.tc) * 100) : 0, integrations: A.mode
    });
  }));
  R.post('/admin/accuracy/recompute', need('ADMIN'), ah(async (req, res) => { await recomputeAccuracy(); res.json({ ok: true }); }));
  R.get('/admin/payments', need('ADMIN'), ah(async (req, res) => res.json(await db.all('SELECT * FROM payments ORDER BY created DESC LIMIT 200'))));

  // ---------- background workers ----------
  async function recomputeAccuracy(lspId) {
    const ids = lspId ? [lspId] : (await db.all('SELECT user_id FROM lsp_profiles')).map(r => r.user_id);
    for (const id of ids) {
      const trips = await db.all("SELECT status, departure_at, departed_at FROM trips WHERE lsp_id=? AND status IN ('DEPARTED','CANCELLED')", [id]);
      const departed = trips.filter(t => t.status === 'DEPARTED'), cancels = trips.filter(t => t.status === 'CANCELLED').length;
      const onTime = departed.filter(t => t.departed_at <= t.departure_at + PUNCT_GRACE_MS).length;
      const ratios = (await db.all("SELECT b.declared_kg d, b.actual_kg a FROM bookings b JOIN trips t ON t.id=b.trip_id WHERE t.lsp_id=? AND b.loading_submitted=1 AND b.actual_kg>0 AND b.declared_kg>0", [id])).map(x => Math.min(x.a, x.d) / Math.max(x.a, x.d));
      await db.run('UPDATE lsp_profiles SET accuracy_score=?, cancels=? WHERE user_id=?', [L.accuracyScore({ ratios, departed: departed.length, onTime, cancels }), cancels, id]);
    }
  }
  async function releaseExpired() {
    for (const b of await db.all("SELECT * FROM bookings WHERE status='DRAFT' AND hold_expires<?", [now()])) await cancelBooking(b, 'HOLD_EXPIRED');
  }
  async function settleDue() {
    for (const b of await db.all("SELECT * FROM bookings WHERE status='DELIVERED' AND settle_at<=?", [now()])) {
      const t = await db.get('SELECT lsp_id FROM trips WHERE id=?', [b.trip_id]), base = lspBase(b), fee = r2(base * TAKE), amt = r2(base * (1 - ADVANCE) - fee + b.detention_amount);
      const po = await A.payout({ amount: amt, lsp_id: t.lsp_id, stage: 'LSP_FINAL' });
      if (!po.ok) continue;
      await db.tx(async tx => {
        const cur = await tx.get('SELECT status FROM bookings WHERE id=?', [b.id]); if (cur.status !== 'DELIVERED') return;
        await tx.run('INSERT INTO payments VALUES(?,?,?,?,?,?,?)', [uid(), b.id, 'LSP_FINAL', po.ref, amt, 'SUCCESS', now()]);
        await tx.run("UPDATE bookings SET status='SETTLED', platform_fee=?, updated=? WHERE id=?", [fee, now(), b.id]);
      });
    }
  }
  const timers = [setInterval(() => releaseExpired().catch(console.error), 30e3), setInterval(() => settleDue().catch(console.error), 60e3), setInterval(() => recomputeAccuracy().catch(console.error), 600e3)];
  timers.forEach(t => t.unref());
  app.locals.mvp = { db: db.raw || db, workers: { releaseExpired, settleDue, recomputeAccuracy } };
  app.use('/api/v1', R);
};
