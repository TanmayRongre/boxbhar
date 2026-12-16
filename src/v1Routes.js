'use strict';
const crypto = require('crypto');
const L = require('./logic');
const A = require('./adapters');
const {
  checkGoodsCompatibility,
  calculateV1Quote,
  deriveOrderStatus,
} = require('./v1Logic');
const { haversineKm } = require('./v1Logic');

const uid = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
const otp4 = () => String(Math.floor(1000 + Math.random() * 9000));

// WhatsApp + SMS notification helper (sandbox/dev logger, ready for Meta Cloud API / Gupshup)
function notifyWhatsApp(who, trigger, message) {
  console.log(`[WHATSAPP -> ${who}] (${trigger}): ${message}`);
}

module.exports = function mountV1Routes(app, db, { requireAuth, requireRole, ah }) {
  // ---------- Onboarding (single endpoint for every role) ----------
  // Accepts v1 roles (shipper/trader, driver, partner, lsp/transporter) and the legacy
  // TRADER/LSP payload from the old Marketplace form. The DB keeps its legacy role values
  // (TRADER/LSP/DRIVER) so the MVP modules keep working; 'admin' is never self-assignable.
  app.post('/api/v1/onboarding', requireAuth, ah(async (req, res) => {
    const u = req.user, b = req.body || {};
    const raw = String(b.role || '').trim().toLowerCase();
    const role = ['shipper', 'trader'].includes(raw) ? 'TRADER'
      : ['transporter', 'lsp'].includes(raw) ? 'LSP'
      : ['driver', 'partner'].includes(raw) ? 'DRIVER' : null;
    if (!role) return res.status(400).json({ error: 'Choose a valid role.', code: 'ERR_BAD_ROLE' });
    if (u.role) return res.status(409).json({ error: 'You are already registered.', code: 'ERR_ALREADY_REGISTERED' });
    const name = String(b.name || '').trim().slice(0, 80);
    const legal = String(b.legal_name || '').trim().slice(0, 120);
    const hub = String(b.hub || '').trim().slice(0, 80);
    const lang = ['en', 'hi', 'mr'].includes(b.language) ? b.language : 'en';

    if (role === 'DRIVER') {
      await db.run('UPDATE users SET role=?, name=?, language=? WHERE id=?', [role, name || null, lang, u.id]);
      return res.json({ ok: true, role: 'driver' });
    }

    const gstin = String(b.gstin || '').trim().toUpperCase(), pan = String(b.pan || '').trim().toUpperCase();
    const iec = String(b.iec || '').trim().toUpperCase() || null;
    if (!name || !legal || !hub) return res.status(400).json({ error: 'Name, legal entity name and operating hub are required.', code: 'ERR_MISSING' });
    if (!L.isGstin(gstin) || !L.isPan(pan)) return res.status(400).json({ error: 'Enter a valid GSTIN and PAN.', code: 'ERR_TAX_ID' });

    if (role === 'TRADER') {
      const t = await A.verifyTax({ gstin, pan, legal_name: legal });
      let status = 'VERIFIED', reason = null;
      if (!t.ok) { status = 'ACTION_REQUIRED'; reason = t.reason; }
      else if (iec) { const i = await A.verifyIec(iec); if (!i.ok) { status = 'ACTION_REQUIRED'; reason = i.reason; } }
      await db.run('UPDATE users SET role=?,name=?,legal_name=?,gstin=?,pan=?,iec=?,hub=?,language=?,kyc_status=?,kyc_reason=? WHERE id=?',
        [role, name, legal, gstin, pan, iec, hub, lang, status, reason, u.id]);
      return res.json({ ok: true, role: 'trader', kyc_status: status, kyc_reason: reason });
    }

    const bank = String(b.bank_account || '').trim(), upi = String(b.upi_id || '').trim();
    if (!bank && !upi) return res.status(400).json({ error: 'Add a bank account or UPI ID for payouts.', code: 'ERR_MISSING' });
    await db.run('UPDATE users SET role=?,name=?,legal_name=?,gstin=?,pan=?,hub=?,language=? WHERE id=?', [role, name, legal, gstin, pan, hub, lang, u.id]);
    const prof = await db.get('SELECT 1 FROM lsp_profiles WHERE user_id=?', [u.id]);
    if (prof) await db.run('UPDATE lsp_profiles SET company_name=?, pan=?, gstin=?, bank_account=?, upi_id=? WHERE user_id=?', [legal, pan, gstin, bank, upi, u.id]);
    else await db.run('INSERT INTO lsp_profiles(user_id,company_name,pan,gstin,bank_account,upi_id) VALUES(?,?,?,?,?,?)', [u.id, legal, pan, gstin, bank, upi]);
    return res.json({ ok: true, role: 'lsp', inspection_status: 'PENDING_INSPECTION' });
  }));

  // ---------- Public / Shipper ----------
  // snake_case is the canonical payload; camelCase is still accepted for older clients.
  const pick = (b, snake, camel, fallback) => (b[snake] !== undefined ? b[snake] : b[camel] !== undefined ? b[camel] : fallback);

  // Server-side pricing: always computed from the rate cards, never trusted from the client.
  async function priceFor(weightKg, corridor = 'Kolhapur-Pune') {
    const cards = await db.all('SELECT * FROM rate_cards WHERE corridor = ?', [corridor]);
    const lh = cards.find(c => c.leg_type === 'line_haul') || {};
    const fm = cards.find(c => c.leg_type === 'first_mile') || {};
    const lm = cards.find(c => c.leg_type === 'last_mile') || {};
    return calculateV1Quote({
      weightKg: Number(weightKg),
      cFm: fm.min_charge || 350,
      cTruck: (lh.base_charge || 1200) + (lh.per_km || 32) * 230,
      cLm: lm.min_charge || 350,
      handlingPerTonne: lh.handling_per_tonne || 150,
      marginPct: lh.margin_pct || 15,
      benchmarkPrice: lh.benchmark_price || 3500,
    });
  }

  app.post('/api/v1/quote', ah(async (req, res) => {
    const b = req.body || {};
    const fromPincode = pick(b, 'from_pincode', 'fromPincode');
    const toPincode = pick(b, 'to_pincode', 'toPincode');
    const weightKg = pick(b, 'weight_kg', 'weightKg', 250);
    const goodsType = pick(b, 'goods_type', 'goodsType', 'packaged_food');
    const corridor = pick(b, 'corridor', 'corridor', 'Kolhapur-Pune');
    const cards = await db.all('SELECT * FROM rate_cards WHERE corridor = ?', [corridor]);
    const quote = await priceFor(weightKg, corridor);
    res.json({
      // snake_case canonical fields
      from_pincode: fromPincode,
      to_pincode: toPincode,
      goods_type: goodsType,
      weight_kg: Number(weightKg),
      corridor,
      // camelCase kept for backwards compatibility
      fromPincode,
      toPincode,
      goodsType,
      weightKg: Number(weightKg),
      ...quote,
    });
  }));

  app.post('/api/v1/orders', requireAuth, ah(async (req, res) => {
    const raw = req.body || {};
    // Accept snake_case (canonical) with camelCase aliases (old clients).
    const b = {
      pickupAddress: pick(raw, 'pickup_address', 'pickupAddress'),
      dropAddress: pick(raw, 'drop_address', 'dropAddress'),
      weightKg: pick(raw, 'weight_kg', 'weightKg'),
      declaredValue: pick(raw, 'declared_value', 'declaredValue', 0),
      ewayBillNo: pick(raw, 'eway_bill_no', 'ewayBillNo'),
      prohibitedConfirmed: pick(raw, 'prohibited_confirmed', 'prohibitedConfirmed', false),
      corridor: pick(raw, 'corridor', 'corridor', 'Kolhapur-Pune'),
      pickupPincode: pick(raw, 'pickup_pincode', 'pickupPincode', '416001'),
      dropPincode: pick(raw, 'drop_pincode', 'dropPincode', '411001'),
      pickupContactName: pick(raw, 'pickup_contact_name', 'pickupContactName', ''),
      pickupContactPhone: pick(raw, 'pickup_contact_phone', 'pickupContactPhone', ''),
      dropContactName: pick(raw, 'drop_contact_name', 'dropContactName', ''),
      dropContactPhone: pick(raw, 'drop_contact_phone', 'dropContactPhone', ''),
      goodsType: pick(raw, 'goods_type', 'goodsType', 'packaged_food'),
      volumeCft: pick(raw, 'volume_cft', 'volumeCft', 25),
      packages: pick(raw, 'packages', 'packages', 1),
      packageSize: pick(raw, 'package_size', 'packageSize', 'medium_box'),
      isFragile: pick(raw, 'is_fragile', 'isFragile', false),
      pickupWindow: pick(raw, 'pickup_window', 'pickupWindow', 'Today 10:00-14:00'),
      pickupLat: pick(raw, 'pickup_lat', 'pickupLat'), pickupLng: pick(raw, 'pickup_lng', 'pickupLng'),
      dropLat: pick(raw, 'drop_lat', 'dropLat'), dropLng: pick(raw, 'drop_lng', 'dropLng'),
    };
    if (!b.pickupAddress || !b.dropAddress || !b.weightKg) {
      return res.status(400).json({ error: 'pickup_address, drop_address and weight_kg are required' });
    }
    if (!b.prohibitedConfirmed) {
      return res.status(400).json({ error: 'Please confirm the prohibited-items checklist' });
    }
    if (Number(b.declaredValue || 0) > 50000 && !b.ewayBillNo) {
      return res.status(400).json({ error: 'E-way bill number is required for consignments above Rs 50,000' });
    }
    const now = Math.floor(Date.now() / 1000);
    const id = uid('ORD');
    const corridor = b.corridor;
    // Never trust a client-submitted price: recompute from the rate card.
    const quote = await priceFor(b.weightKg, corridor);
    const price = quote.price;

    await db.run(
      `INSERT INTO v1_orders(id, shipper_id, corridor, pickup_address, pickup_lat, pickup_lng, pickup_pincode,
        pickup_contact_name, pickup_contact_phone, drop_address, drop_lat, drop_lng, drop_pincode,
        drop_contact_name, drop_contact_phone, goods_type, weight_kg, volume_cft, packages, package_size,
        is_fragile, declared_value, eway_bill_no, prohibited_confirmed, pickup_window, price, eta_range,
        status, payment_status, created)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id, req.user.id, corridor, b.pickupAddress, b.pickupLat || 16.705, b.pickupLng || 74.243, b.pickupPincode || '416001',
        b.pickupContactName || '', b.pickupContactPhone || '', b.dropAddress, b.dropLat || 18.760, b.dropLng || 73.863, b.dropPincode || '411001',
        b.dropContactName || '', b.dropContactPhone || '', b.goodsType || 'packaged_food', Number(b.weightKg),
        Number(b.volumeCft || 25), Number(b.packages || 1), b.packageSize || 'medium_box', b.isFragile ? 1 : 0,
        Number(b.declaredValue || 0), b.ewayBillNo || null, 1, b.pickupWindow || 'Today 10:00-14:00',
        price, quote.etaRange, 'BOOKED', 'PENDING', now
      ]
    );

    // Create 3 legs: first_mile, line_haul, last_mile
    const hubs = await db.all('SELECT * FROM hubs');
    const originHub = hubs[0] || { name: 'Kolhapur Hub', lat: 16.705, lng: 74.2433 };
    const destHub = hubs[1] || { name: 'Pune Hub', lat: 18.7606, lng: 73.8636 };

    const legDefs = [
      ['first_mile', 1, b.pickupAddress, originHub.name, Math.round(price * 0.15)],
      ['line_haul', 2, originHub.name, destHub.name, Math.round(price * 0.55)],
      ['last_mile', 3, destHub.name, b.dropAddress, Math.round(price * 0.15)],
    ];
    for (const [type, seq, fromLabel, toLabel, payout] of legDefs) {
      await db.run(
        `INSERT INTO legs(id, order_id, type, seq, from_label, to_label, status, payout, handover_otp, created)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
        [uid('LEG'), id, type, seq, fromLabel, toLabel, 'UNASSIGNED', payout, otp4(), now]
      );
    }

    await db.run(
      'INSERT INTO order_events(order_id, type, at, actor_id, notes) VALUES(?,?,?,?,?)',
      [id, 'BOOKED', now, req.user.id, 'Order created with 3 legs']
    );

    res.status(201).json({ id, price, etaRange: quote.etaRange, status: 'BOOKED' });
  }));

  app.post('/api/v1/orders/:id/pay', requireAuth, ah(async (req, res) => {
    const order = await db.get('SELECT * FROM v1_orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const now = Math.floor(Date.now() / 1000);
    const gatewayRef = `pay_${crypto.randomBytes(6).toString('hex')}`;
    const invoiceNo = `INV-${new Date().getFullYear()}-${String(now).slice(-5)}`;
    await db.run(
      'UPDATE v1_orders SET payment_status = ?, gateway_ref = ?, invoice_no = ? WHERE id = ?',
      ['PAID', gatewayRef, invoiceNo, order.id]
    );
    await db.run(
      'INSERT INTO order_events(order_id, type, at, actor_id, notes) VALUES(?,?,?,?,?)',
      [order.id, 'PAYMENT_DONE', now, req.user.id, `Paid via ${req.body?.method || 'UPI'} (${gatewayRef})`]
    );
    notifyWhatsApp('Shipper', 'Payment done', `Booking confirmed! Order ${order.id}. Track: /track/${order.id}`);
    res.json({ ok: true, paymentStatus: 'PAID', gatewayRef, invoiceNo });
  }));

  app.get('/api/v1/orders', requireAuth, ah(async (req, res) => {
    const q = (req.query.q || '').trim();
    let rows;
    if (String(req.user.role || '').toLowerCase() === 'admin') {
      rows = await db.all('SELECT * FROM v1_orders ORDER BY created DESC LIMIT 100');
    } else {
      rows = await db.all('SELECT * FROM v1_orders WHERE shipper_id = ? ORDER BY created DESC', [req.user.id]);
    }
    if (q) rows = rows.filter(r => r.id.toLowerCase().includes(q.toLowerCase()));
    res.json(rows);
  }));

  async function buildOrderDetail(orderId) {
    const order = await db.get('SELECT * FROM v1_orders WHERE id = ?', [orderId]);
    if (!order) return null;
    const legs = await db.all('SELECT * FROM legs WHERE order_id = ? ORDER BY seq ASC', [orderId]);
    const events = await db.all('SELECT * FROM order_events WHERE order_id = ? ORDER BY at ASC', [orderId]);
    return { ...order, legs, events };
  }

  app.get('/api/v1/orders/:id', requireAuth, ah(async (req, res) => {
    const detail = await buildOrderDetail(req.params.id);
    if (!detail) return res.status(404).json({ error: 'Order not found' });
    res.json(detail);
  }));

  app.get('/api/v1/track/:id', ah(async (req, res) => {
    const detail = await buildOrderDetail(req.params.id);
    if (!detail) return res.status(404).json({ error: 'Order not found' });
    // Public tracking view: mask phone numbers
    res.json({
      id: detail.id,
      corridor: detail.corridor,
      status: detail.status,
      eta_range: detail.eta_range,
      goods_type: detail.goods_type,
      weight_kg: detail.weight_kg,
      pickup_address: detail.pickup_address,
      drop_address: detail.drop_address,
      invoice_no: detail.invoice_no,
      legs: detail.legs.map(l => ({
        id: l.id,
        type: l.type,
        status: l.status,
        from_label: l.from_label,
        to_label: l.to_label,
        handover_photo_url: l.handover_photo_url,
      })),
      events: detail.events,
    });
  }));

  app.post('/api/v1/ratings', requireAuth, ah(async (req, res) => {
    const { orderId, toUser, score, comment } = req.body || {};
    const now = Math.floor(Date.now() / 1000);
    await db.run(
      'INSERT INTO ratings(id, order_id, from_user, to_user, score, comment, created) VALUES(?,?,?,?,?,?,?)',
      [uid('RAT'), orderId, req.user.id, toUser || 0, Number(score || 5), comment || '', now]
    );
    res.json({ ok: true });
  }));

  // ---------- Partner App (Drivers & Local Partners) ----------
  app.post('/api/v1/partner/language', requireAuth, ah(async (req, res) => {
    const lang = ['en', 'hi', 'mr'].includes(req.body?.language) ? req.body.language : 'en';
    await db.run('UPDATE users SET language = ? WHERE id = ?', [lang, req.user.id]);
    res.json({ ok: true, language: lang });
  }));

  app.get('/api/v1/vehicle-master', ah(async (_, res) => {
    res.json(await db.all('SELECT * FROM vehicle_master ORDER BY payload_kg ASC'));
  }));

  app.get('/api/v1/partner/jobs', requireAuth, ah(async (req, res) => {
    const legs = await db.all(
      `SELECT l.id, l.order_id, l.type, l.seq, l.status, l.payout, l.from_label, l.to_label,
              l.handover_photo_url, l.offer_expires_at, l.exception_reason, l.created,
              o.goods_type, o.weight_kg, o.packages, o.pickup_address, o.drop_address
       FROM legs l JOIN v1_orders o ON l.order_id = o.id
       WHERE l.partner_id = ?
       ORDER BY l.created DESC`,
      [req.user.id]
    );
    // handover_otp is deliberately NOT selected: the driver must receive it from the other party.
    res.json(legs);
  }));

  app.post('/api/v1/partner/legs/:id/respond', requireAuth, ah(async (req, res) => {
    const { accept } = req.body || {};
    const leg = await db.get('SELECT * FROM legs WHERE id = ?', [req.params.id]);
    if (!leg) return res.status(404).json({ error: 'Leg not found' });
    const now = Math.floor(Date.now() / 1000);
    const newStatus = accept ? 'ACCEPTED' : 'UNASSIGNED';
    await db.run(
      'UPDATE legs SET status = ?, partner_id = ? WHERE id = ?',
      [newStatus, accept ? req.user.id : null, leg.id]
    );
    const legs = await db.all('SELECT * FROM legs WHERE order_id = ?', [leg.order_id]);
    await db.run('UPDATE v1_orders SET status = ? WHERE id = ?', [deriveOrderStatus(legs), leg.order_id]);
    await db.run(
      'INSERT INTO order_events(order_id, leg_id, type, at, actor_id, notes) VALUES(?,?,?,?,?,?)',
      [leg.order_id, leg.id, accept ? 'LEG_ACCEPTED' : 'LEG_DECLINED', now, req.user.id, '']
    );
    res.json({ ok: true, status: newStatus });
  }));

  app.post('/api/v1/partner/legs/:id/step', requireAuth, ah(async (req, res) => {
    const { step, otp, photoUrl, notes } = req.body || {};
    const leg = await db.get('SELECT * FROM legs WHERE id = ?', [req.params.id]);
    if (!leg) return res.status(404).json({ error: 'Leg not found' });
    if (leg.partner_id !== req.user.id) return res.status(403).json({ error: 'This leg is not assigned to you.' });

    if (['HANDED_OVER', 'DELIVERED'].includes(step)) {
      if (!photoUrl) return res.status(400).json({ error: 'Handover/POD photo is required' });
      // The OTP is mandatory: it proves the cargo changed hands with the consignee's consent.
      if (!otp) return res.status(400).json({ error: 'Handover OTP is required', code: 'ERR_OTP_REQUIRED' });
      if (!leg.handover_otp || String(otp) !== String(leg.handover_otp)) return res.status(400).json({ error: 'Invalid handover OTP', code: 'ERR_OTP' });
    }

    const now = Math.floor(Date.now() / 1000);
    await db.run(
      'UPDATE legs SET status = ?, handover_photo_url = COALESCE(?, handover_photo_url), started_at = COALESCE(started_at, ?), ended_at = ? WHERE id = ?',
      [step, photoUrl || null, now, ['HANDED_OVER', 'DELIVERED'].includes(step) ? now : null, leg.id]
    );

    const legs = await db.all('SELECT * FROM legs WHERE order_id = ?', [leg.order_id]);
    const derived = deriveOrderStatus(legs);
    await db.run('UPDATE v1_orders SET status = ? WHERE id = ?', [derived, leg.order_id]);

    await db.run(
      'INSERT INTO order_events(order_id, leg_id, type, at, photo_url, actor_id, notes) VALUES(?,?,?,?,?,?,?)',
      [leg.order_id, leg.id, step, now, photoUrl || null, req.user.id, notes || '']
    );

    if (step === 'DELIVERED') {
      notifyWhatsApp('Shipper', 'Delivered', `Order ${leg.order_id} delivered! POD & invoice ready.`);
    }
    res.json({ ok: true, legStatus: step, orderStatus: derived });
  }));

  app.post('/api/v1/partner/legs/:id/gps', requireAuth, ah(async (req, res) => {
    const { lat, lng } = req.body || {};
    const leg = await db.get('SELECT * FROM legs WHERE id = ?', [req.params.id]);
    if (!leg) return res.status(404).json({ error: 'Leg not found' });
    const now = Math.floor(Date.now() / 1000);
    await db.run(
      'INSERT INTO order_events(order_id, leg_id, type, at, lat, lng, actor_id) VALUES(?,?,?,?,?,?,?)',
      [leg.order_id, leg.id, 'GPS_PING', now, Number(lat), Number(lng), req.user.id]
    );
    res.json({ ok: true });
  }));

  app.post('/api/v1/partner/legs/:id/exception', requireAuth, ah(async (req, res) => {
    const { reason } = req.body || {};
    const leg = await db.get('SELECT * FROM legs WHERE id = ?', [req.params.id]);
    if (!leg) return res.status(404).json({ error: 'Leg not found' });
    const now = Math.floor(Date.now() / 1000);
    await db.run('UPDATE legs SET status = ?, exception_reason = ? WHERE id = ?', ['EXCEPTION', reason || 'Delay', leg.id]);
    await db.run('UPDATE v1_orders SET status = ? WHERE id = ?', ['EXCEPTION', leg.order_id]);
    await db.run(
      'INSERT INTO order_events(order_id, leg_id, type, at, actor_id, notes) VALUES(?,?,?,?,?,?)',
      [leg.order_id, leg.id, 'EXCEPTION', now, req.user.id, reason || 'Delay']
    );
    notifyWhatsApp('Ops', 'Exception', `Order ${leg.order_id} leg ${leg.type} raised exception: ${reason}`);
    res.json({ ok: true });
  }));

  app.get('/api/v1/partner/earnings', requireAuth, ah(async (req, res) => {
    const legs = await db.all(
      'SELECT id, order_id, type, status, payout, ended_at FROM legs WHERE partner_id = ? ORDER BY created DESC',
      [req.user.id]
    );
    const payouts = await db.all('SELECT * FROM payouts WHERE partner_id = ? ORDER BY created DESC', [req.user.id]);
    res.json({ legs, payouts });
  }));

  // ---------- Ops Dashboard ----------
  app.get('/api/v1/ops/board', requireAuth, requireRole('admin'), ah(async (_, res) => {
    const orders = await db.all('SELECT * FROM v1_orders ORDER BY created DESC LIMIT 200');
    const legs = await db.all('SELECT * FROM legs');
    const byOrder = {};
    for (const l of legs) {
      byOrder[l.order_id] = byOrder[l.order_id] || [];
      byOrder[l.order_id].push(l);
    }
    res.json(orders.map(o => ({ ...o, legs: byOrder[o.id] || [] })));
  }));

  app.get('/api/v1/ops/match/:orderId', requireAuth, requireRole('admin'), ah(async (req, res) => {
    const order = await db.get('SELECT * FROM v1_orders WHERE id = ?', [req.params.orderId]);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const partners = await db.all("SELECT id, phone, name, role, kyc_status, blocked FROM users WHERE LOWER(role) IN ('driver','partner','lsp') AND blocked = 0");
    const candidates = partners.map(p => {
      const compat = checkGoodsCompatibility(order.goods_type, order.goods_type);
      return {
        partnerId: p.id,
        name: p.name || p.phone,
        phone: p.phone,
        role: p.role,
        kycStatus: p.kyc_status || 'VERIFIED',
        detourKm: Math.round(haversineKm(order.pickup_lat, order.pickup_lng, 16.705, 74.243) * 10) / 10,
        compatibility: compat,
      };
    });
    res.json({ order, candidates });
  }));

  app.post('/api/v1/ops/orders/:orderId/assign', requireAuth, requireRole('admin'), ah(async (req, res) => {
    const { legId, partnerId } = req.body || {};
    const now = Math.floor(Date.now() / 1000);
    await db.run(
      'UPDATE legs SET partner_id = ?, status = ?, offer_expires_at = ? WHERE id = ? AND order_id = ?',
      [Number(partnerId), 'OFFERED', now + 1800, legId, req.params.orderId]
    );
    const legs = await db.all('SELECT * FROM legs WHERE order_id = ?', [req.params.orderId]);
    await db.run('UPDATE v1_orders SET status = ? WHERE id = ?', [deriveOrderStatus(legs), req.params.orderId]);
    await db.run(
      'INSERT INTO order_events(order_id, leg_id, type, at, actor_id, notes) VALUES(?,?,?,?,?,?)',
      [req.params.orderId, legId, 'LEG_ASSIGNED', now, req.user.id, `Assigned to partner ${partnerId}`]
    );
    notifyWhatsApp('Partner', 'New job offer', `New job for order ${req.params.orderId}. Open Partner App to accept.`);
    res.json({ ok: true });
  }));

  app.post('/api/v1/ops/legs/:id/reassign', requireAuth, requireRole('admin'), ah(async (req, res) => {
    const { partnerId } = req.body || {};
    const leg = await db.get('SELECT * FROM legs WHERE id = ?', [req.params.id]);
    if (!leg) return res.status(404).json({ error: 'Leg not found' });
    const now = Math.floor(Date.now() / 1000);
    await db.run(
      'UPDATE legs SET partner_id = ?, status = ?, exception_reason = NULL WHERE id = ?',
      [Number(partnerId), 'OFFERED', leg.id]
    );
    const legs = await db.all('SELECT * FROM legs WHERE order_id = ?', [leg.order_id]);
    await db.run('UPDATE v1_orders SET status = ? WHERE id = ?', [deriveOrderStatus(legs), leg.order_id]);
    await db.run(
      'INSERT INTO order_events(order_id, leg_id, type, at, actor_id, notes) VALUES(?,?,?,?,?,?)',
      [leg.order_id, leg.id, 'LEG_REASSIGNED', now, req.user.id, `Reassigned to partner ${partnerId}`]
    );
    res.json({ ok: true });
  }));

  app.get('/api/v1/ops/hubs', requireAuth, requireRole('admin'), ah(async (_, res) => {
    res.json(await db.all('SELECT * FROM hubs ORDER BY city ASC'));
  }));

  app.post('/api/v1/ops/hubs', requireAuth, requireRole('admin'), ah(async (req, res) => {
    const { name, city, lat, lng, hours } = req.body || {};
    const id = uid('hub');
    await db.run(
      'INSERT INTO hubs(id, name, city, lat, lng, hours, created) VALUES(?,?,?,?,?,?,?)',
      [id, name, city, Number(lat || 16.7), Number(lng || 74.2), hours || '06:00-22:00', Math.floor(Date.now() / 1000)]
    );
    res.status(201).json({ id });
  }));

  app.get('/api/v1/ops/rate-cards', requireAuth, requireRole('admin'), ah(async (_, res) => {
    res.json(await db.all('SELECT * FROM rate_cards ORDER BY corridor, leg_type'));
  }));

  app.post('/api/v1/ops/rate-cards', requireAuth, requireRole('admin'), ah(async (req, res) => {
    const b = req.body || {};
    const num = v => (v === undefined || v === null || v === '' ? 0 : Number(v));
    if (num(b.base_charge) < 0 || num(b.per_km) < 0 || num(b.per_kg) < 0 || num(b.min_charge) < 0 || num(b.benchmark_price) < 0)
      return res.status(400).json({ error: 'Rate card values cannot be negative.' });
    const now = Math.floor(Date.now() / 1000);
    // No id => create a new card for a corridor/leg pair.
    if (!b.id) {
      const corridor = String(b.corridor || '').trim(), leg = String(b.leg_type || '').trim(), vehicle = String(b.vehicle_type || '').trim();
      if (!corridor || !['first_mile', 'line_haul', 'last_mile'].includes(leg) || !vehicle)
        return res.status(400).json({ error: 'corridor, leg_type and vehicle_type are required.' });
      const id = uid('rc');
      await db.run(
        `INSERT INTO rate_cards(id, corridor, leg_type, vehicle_type, base_charge, per_km, per_kg, min_charge,
          handling_per_tonne, margin_pct, benchmark_price, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, corridor, leg, vehicle, num(b.base_charge), num(b.per_km), num(b.per_kg), num(b.min_charge),
          num(b.handling_per_tonne) || 150, num(b.margin_pct) || 15, num(b.benchmark_price), now]
      );
      return res.status(201).json({ ok: true, id });
    }
    await db.run(
      'UPDATE rate_cards SET base_charge = ?, per_km = ?, per_kg = ?, min_charge = ?, margin_pct = ?, benchmark_price = ?, updated_at = ? WHERE id = ?',
      [num(b.base_charge), num(b.per_km), num(b.per_kg), num(b.min_charge), num(b.margin_pct), num(b.benchmark_price), now, String(b.id)]
    );
    res.json({ ok: true, id: b.id });
  }));

  app.get('/api/v1/ops/partners', requireAuth, requireRole('admin'), ah(async (_, res) => {
    res.json(await db.all("SELECT id, phone, name, role, kyc_status, blocked, kyc_notes FROM users WHERE LOWER(role) IN ('driver','partner','lsp') ORDER BY id DESC"));
  }));

  app.post('/api/v1/ops/partners/:id/kyc', requireAuth, requireRole('admin'), ah(async (req, res) => {
    const { kycStatus, blocked, notes } = req.body || {};
    await db.run(
      'UPDATE users SET kyc_status = COALESCE(?, kyc_status), blocked = COALESCE(?, blocked), kyc_notes = COALESCE(?, kyc_notes) WHERE id = ?',
      [kycStatus || null, blocked !== undefined ? (blocked ? 1 : 0) : null, notes || null, req.params.id]
    );
    res.json({ ok: true });
  }));

  app.get('/api/v1/ops/finance', requireAuth, requireRole('admin'), ah(async (_, res) => {
    const orders = await db.all("SELECT id, price, payment_status, invoice_no, created FROM v1_orders WHERE payment_status = 'PAID'");
    const dueLegs = await db.all("SELECT * FROM legs WHERE status IN ('HANDED_OVER','DELIVERED') AND handover_photo_url IS NOT NULL");
    const payouts = await db.all('SELECT * FROM payouts ORDER BY created DESC');
    res.json({ orders, dueLegs, payouts });
  }));

  app.post('/api/v1/ops/payouts/run', requireAuth, requireRole('admin'), ah(async (_, res) => {
    const now = Math.floor(Date.now() / 1000);
    // Idempotent: claim unpaid legs inside a transaction and mark them PROCESSING before
    // creating payouts, so running this twice can never pay the same leg twice.
    const { created, skipped } = await db.tx(async (tx) => {
      const dueLegs = await tx.all("SELECT * FROM legs WHERE status IN ('HANDED_OVER','DELIVERED') AND handover_photo_url IS NOT NULL AND partner_id IS NOT NULL AND payout_status = 'UNPAID'");
      const already = await tx.get("SELECT COUNT(*) c FROM legs WHERE status IN ('HANDED_OVER','DELIVERED') AND partner_id IS NOT NULL AND payout_status <> 'UNPAID'");
      const byPartner = {};
      for (const l of dueLegs) {
        byPartner[l.partner_id] = byPartner[l.partner_id] || [];
        byPartner[l.partner_id].push(l);
      }
      const out = [];
      for (const [partnerId, pLegs] of Object.entries(byPartner)) {
        const claimed = [];
        for (const l of pLegs) {
          const r = await tx.run("UPDATE legs SET payout_status = 'PROCESSING' WHERE id = ? AND payout_status = 'UNPAID'", [l.id]);
          if (r.changes === 1) claimed.push(l);
        }
        if (!claimed.length) continue;
        const amount = claimed.reduce((s, l) => s + Number(l.payout || 0), 0);
        const id = uid('PAY');
        await tx.run(
          'INSERT INTO payouts(id, partner_id, leg_ids, amount, status, paid_at, created) VALUES(?,?,?,?,?,?,?)',
          [id, Number(partnerId), JSON.stringify(claimed.map(l => l.id)), amount, 'PAID', now, now]
        );
        for (const l of claimed) await tx.run("UPDATE legs SET payout_status = 'PAID' WHERE id = ?", [l.id]);
        out.push({ id, partnerId: Number(partnerId), amount });
      }
      return { created: out, skipped: Number(already.c) };
    });
    res.json({ ok: true, payoutsCreated: created, skippedLegs: skipped });
  }));
};
