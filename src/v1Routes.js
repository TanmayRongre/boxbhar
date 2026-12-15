'use strict';
const crypto = require('crypto');
const {
  haversineKm,
  checkGoodsCompatibility,
  calculateV1Quote,
  deriveOrderStatus,
} = require('./v1Logic');

const uid = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
const otp4 = () => String(Math.floor(1000 + Math.random() * 9000));

// WhatsApp + SMS notification helper (sandbox/dev logger, ready for Meta Cloud API / Gupshup)
function notifyWhatsApp(who, trigger, message) {
  console.log(`[WHATSAPP -> ${who}] (${trigger}): ${message}`);
}

module.exports = function mountV1Routes(app, db, { requireAuth, requireRole, ah }) {
  // ---------- Public / Shipper ----------
  app.post('/api/v1/quote', ah(async (req, res) => {
    const {
      fromPincode,
      toPincode,
      weightKg = 250,
      goodsType = 'packaged_food',
      corridor = 'Kolhapur-Pune',
    } = req.body || {};
    const cards = await db.all('SELECT * FROM rate_cards WHERE corridor = ?', [corridor]);
    const lh = cards.find(c => c.leg_type === 'line_haul') || {};
    const fm = cards.find(c => c.leg_type === 'first_mile') || {};
    const lm = cards.find(c => c.leg_type === 'last_mile') || {};
    const quote = calculateV1Quote({
      weightKg: Number(weightKg),
      cFm: fm.min_charge || 350,
      cTruck: (lh.base_charge || 1200) + (lh.per_km || 32) * 230,
      cLm: lm.min_charge || 350,
      handlingPerTonne: lh.handling_per_tonne || 150,
      marginPct: lh.margin_pct || 15,
      benchmarkPrice: lh.benchmark_price || 3500,
    });
    res.json({
      fromPincode,
      toPincode,
      goodsType,
      weightKg: Number(weightKg),
      corridor,
      ...quote,
    });
  }));

  app.post('/api/v1/orders', requireAuth, ah(async (req, res) => {
    const b = req.body || {};
    if (!b.pickupAddress || !b.dropAddress || !b.weightKg) {
      return res.status(400).json({ error: 'pickupAddress, dropAddress, and weightKg are required' });
    }
    if (!b.prohibitedConfirmed) {
      return res.status(400).json({ error: 'Please confirm the prohibited-items checklist' });
    }
    if (Number(b.declaredValue || 0) > 50000 && !b.ewayBillNo) {
      return res.status(400).json({ error: 'E-way bill number is required for consignments above Rs 50,000' });
    }
    const now = Math.floor(Date.now() / 1000);
    const id = uid('ORD');
    const corridor = b.corridor || 'Kolhapur-Pune';
    const quote = calculateV1Quote({ weightKg: Number(b.weightKg) });
    const price = Number(b.price) || quote.price;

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
    if (req.user.role === 'admin') {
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
      `SELECT l.*, o.goods_type, o.weight_kg, o.packages, o.pickup_address, o.drop_address
       FROM legs l JOIN v1_orders o ON l.order_id = o.id
       WHERE l.partner_id = ? OR (l.status = 'OFFERED' AND l.partner_id = ?)
       ORDER BY l.created DESC`,
      [req.user.id, req.user.id]
    );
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

    if (['HANDED_OVER', 'DELIVERED'].includes(step)) {
      if (!photoUrl) return res.status(400).json({ error: 'Handover/POD photo is required' });
      if (otp && leg.handover_otp && String(otp) !== String(leg.handover_otp)) {
        return res.status(400).json({ error: 'Invalid handover OTP' });
      }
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
    const partners = await db.all("SELECT id, phone, name, role, kyc_status, blocked FROM users WHERE role IN ('driver','partner','lsp') AND blocked = 0");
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
    const { id, base_charge, per_km, per_kg, min_charge, margin_pct, benchmark_price } = req.body || {};
    await db.run(
      'UPDATE rate_cards SET base_charge = ?, per_km = ?, per_kg = ?, min_charge = ?, margin_pct = ?, benchmark_price = ?, updated_at = ? WHERE id = ?',
      [Number(base_charge), Number(per_km), Number(per_kg), Number(min_charge), Number(margin_pct), Number(benchmark_price), Math.floor(Date.now() / 1000), id]
    );
    res.json({ ok: true });
  }));

  app.get('/api/v1/ops/partners', requireAuth, requireRole('admin'), ah(async (_, res) => {
    res.json(await db.all("SELECT id, phone, name, role, kyc_status, blocked, kyc_notes FROM users WHERE role IN ('driver','partner','lsp') ORDER BY id DESC"));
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
    const dueLegs = await db.all("SELECT * FROM legs WHERE status IN ('HANDED_OVER','DELIVERED') AND handover_photo_url IS NOT NULL AND partner_id IS NOT NULL");
    const byPartner = {};
    for (const l of dueLegs) {
      byPartner[l.partner_id] = byPartner[l.partner_id] || [];
      byPartner[l.partner_id].push(l);
    }
    const now = Math.floor(Date.now() / 1000);
    const created = [];
    for (const [partnerId, pLegs] of Object.entries(byPartner)) {
      const amount = pLegs.reduce((s, l) => s + Number(l.payout || 0), 0);
      const id = uid('PAY');
      await db.run(
        'INSERT INTO payouts(id, partner_id, leg_ids, amount, status, paid_at, created) VALUES(?,?,?,?,?,?,?)',
        [id, Number(partnerId), JSON.stringify(pLegs.map(l => l.id)), amount, 'PAID', now, now]
      );
      created.push({ id, partnerId: Number(partnerId), amount });
    }
    res.json({ ok: true, payoutsCreated: created });
  }));
};
