// End-to-end check of the MVP spec: node test-mvp.js  (temp database, mock integrations, no SMS or payments)
const os = require('os'), path = require('path'), assert = require('assert');
const tmp = path.join(os.tmpdir(), 'bb-mvp-' + Date.now());
Object.assign(process.env, { DB_FILE: tmp + '.db', DATABASE_URL: '', GROQ_API_KEY: '', UPLOAD_DIR: tmp + '-up', NODE_ENV: 'development', SMS_PROVIDER: 'console', QUIET: '1', ADMIN_PHONES: '9000000001', SETTLE_MINUTES: '0', TEAM_PASSWORD: 'pw-test' });
const L = require('./src/logic'); const app = require('./server');
let n = 0; const ok = m => console.log('  ok', ++n, m);
const srv = app.listen(0, async () => {
  const base = 'http://localhost:' + srv.address().port;
  const call = async (method, p, tok, body) => { const r = await fetch(base + '/api/v1' + p, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
  const login = async phone => { const s = await (await fetch(base + '/api/otp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) })).json();
    return (await (await fetch(base + '/api/otp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, code: s.devCode }) })).json()).token; };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64').toString('base64');
  const upload = async (tok, type, booking_id) => (await call('POST', '/media', tok, { type, mime: 'image/png', data: png, booking_id })).b.id;
  const exp = (r, s, code) => { assert.equal(r.s, s, `expected ${s} got ${r.s}: ${JSON.stringify(r.b)}`); if (code) assert.equal(r.b.code, code); return r.b; };
  try {
    // ---- pure rules ----
    assert(L.isGstin(L.makeGstin('27', 'ABCDE1234F'))); assert(!L.isGstin('27ABCDE1234F1ZX')); ok('GSTIN checksum');
    const q0 = L.price({ boxes: [{ length_cm: 50, width_cm: 40, height_cm: 30, qty: 10 }], actual_kg: 80, trip: { min_weight_kg: 100, rate_per_kg: 12, rate_per_cbm: 2000, pickup_type: 'DOOR_TO_HUB', pickup_surcharge: 800, hamali_mode: 'FLAT', hamali_amount: 500 } });
    assert.equal(q0.chargeable_kg, 100); assert.equal(q0.basis, 'CBM'); assert.equal(q0.total, 2950); ok('volumetric pricing (volume-dominated): 2950');
    assert.equal(L.maskContacts('call 98765 43210 or a@b.com or x@okhdfcbank or +91 98765 43210').text, 'call [CONTACT_HIDDEN] or [CONTACT_HIDDEN] or [CONTACT_HIDDEN] or [CONTACT_HIDDEN]');
    assert.equal(L.maskContacts('need 120 boxes by 12 Dec').masked, false); ok('contact masking');
    // ---- people ----
    const admin = await login('9000000001'), t1 = await login('9222222221'), t2 = await login('9222222222'), lsp = await login('9333333331'), drv = await login('9111111111');
    assert.equal((await call('GET', '/me', admin)).b.role, 'ADMIN'); ok('admin role from ADMIN_PHONES');
    const pan = 'ABCDE1234F', gst = L.makeGstin('27', pan);
    exp(await call('POST', '/register', t1, { role: 'TRADER', name: 'Asha', legal_name: 'Asha Exports', gstin: gst, pan, iec: 'AB12345678', hub: 'Pune MIDC' }), 200);
    assert.equal((await call('GET', '/me', t1)).b.kyc_status, 'VERIFIED'); ok('trader auto-verified');
    exp(await call('POST', '/register', t2, { role: 'TRADER', name: 'Bad', legal_name: 'MISMATCH Co', gstin: gst, pan, hub: 'Nashik' }), 200);
    assert.equal((await call('GET', '/me', t2)).b.kyc_status, 'ACTION_REQUIRED'); ok('mismatched tax record flagged ACTION_REQUIRED');
    exp(await call('POST', '/register', lsp, { role: 'LSP', name: 'Ravi', legal_name: 'Ravi Roadlines', gstin: L.makeGstin('27', 'PQRST5678K'), pan: 'PQRST5678K', hub: 'Pune', bank_account: '1234567890' }), 200);
    assert.equal((await call('GET', '/me', lsp)).b.lsp.inspection_status, 'PENDING_INSPECTION'); ok('LSP starts PENDING_INSPECTION');
    exp(await call('POST', '/vehicles', lsp, { reg_number: 'MH12AB1234', truck_type: 'EICHER_17FT', max_weight_kg: 99999, max_volume_cbm: 20, insurance_expiry: '2030-01-01' }), 400, 'ERR_CAPACITY_EXCEEDS_SPEC'); ok('vehicle over spec rejected');
    const doc = await upload(lsp, 'RC_DOC');
    const veh = exp(await call('POST', '/vehicles', lsp, { reg_number: 'MH12AB1234', truck_type: 'EICHER_17FT', max_weight_kg: 6000, max_volume_cbm: 20, insurance_expiry: '2030-01-01', insurance_policy: 'POL-1', docs: { rc: doc } }), 200).id;
    const day = 86400e3, tripBody = (o = {}) => ({ vehicle_id: veh, origin_hub: 'Pune MIDC', dest_hub: 'JNPT', stops: ['Chakan'], departure_at: Date.now() + 2 * day, cutoff_at: Date.now() + day, total_kg: 5000, total_cbm: 20, rate_per_kg: 12, rate_per_cbm: 2000, min_weight_kg: 100, hamali_mode: 'FLAT', hamali_amount: 500, pickup_type: 'DOOR_TO_HUB', pickup_surcharge: 800, driver_phone: '9111111111', ...o });
    exp(await call('POST', '/trips', lsp, tripBody()), 403, 'ERR_LSP_NOT_VERIFIED'); ok('ERR_LSP_NOT_VERIFIED before approval');
    exp(await call('POST', '/admin/lsps/' + (await call('GET', '/me', lsp)).b.id + '/review', admin, { action: 'approve' }), 200);
    exp(await call('POST', '/trips', lsp, tripBody({ total_kg: 99999 })), 400, 'ERR_CAPACITY_EXCEEDS_SPEC');
    exp(await call('POST', '/trips', lsp, tripBody({ mode: 'SEA' })), 400, 'ERR_MODE_NOT_AVAILABLE'); ok('road-only in Phase 1');
    const trip = exp(await call('POST', '/trips', lsp, tripBody()), 200).id;
    const found = exp(await call('GET', '/trips/search?origin=pune&dest=jnpt&kg=100', t1), 200); assert(found.some(t => t.id === trip)); ok('space board search');
    const cargo = { trip_id: trip, boxes: [{ length_cm: 30, width_cm: 30, height_cm: 30, qty: 10 }], actual_kg: 200, cargo_value: 80000, route_type: 'EXIM', consignee: { name: 'Buyer Ltd', address: 'Mumbai' }, declaration: true };
    exp(await call('POST', '/bookings', t2, cargo), 403, 'ERR_KYC_REQUIRED'); ok('unverified trader cannot book');
    exp(await call('POST', '/bookings', t1, { ...cargo, declaration: false }), 400, 'ERR_DECLARATION_REQUIRED'); ok('declaration mandatory');
    // ---- no overbooking ----
    const small = exp(await call('POST', '/trips', lsp, tripBody({ total_kg: 150, total_cbm: 1, min_weight_kg: 0 })), 200).id;
    const sc = { ...cargo, trip_id: small, actual_kg: 100, boxes: [{ length_cm: 10, width_cm: 10, height_cm: 10, qty: 1 }] };
    const race = await Promise.all([call('POST', '/bookings', t1, sc), call('POST', '/bookings', t1, sc)]);
    assert.deepEqual(race.map(r => r.s).sort(), [200, 409]); ok('two simultaneous bookings: exactly one wins');
    const lost = race.find(r => r.s === 409); assert.equal(lost.b.code, 'ERR_NO_CAPACITY');
    // ---- hold expiry releases space ----
    const held = race.find(r => r.s === 200).b.id, M = app.locals.mvp;
    assert.equal(M.db.prepare('SELECT free_kg FROM trips WHERE id=?').get(small).free_kg, 50);
    M.db.prepare('UPDATE bookings SET hold_expires=? WHERE id=?').run(Date.now() - 1, held); await M.workers.releaseExpired();
    assert.equal(M.db.prepare('SELECT free_kg FROM trips WHERE id=?').get(small).free_kg, 150); assert.equal((await call('GET', '/bookings/' + held, t1)).b.status, 'CANCELLED'); ok('expired 15-minute hold released');
    // ---- main lifecycle ----
    const bk = exp(await call('POST', '/bookings', t1, cargo), 200).id;
    const chat = async (tok, text) => exp(await call('POST', `/bookings/${bk}/chat`, tok, { text }), 200);
    assert.equal((await chat(t1, 'call me 98765 43210 or a@b.com')).masked, true);
    assert.equal((await call('GET', `/bookings/${bk}/chat`, t1)).b[0].text, 'call me [CONTACT_HIDDEN] or [CONTACT_HIDDEN]'); ok('contacts masked before SLOT_LOCKED');
    exp(await call('POST', `/bookings/${bk}/eway`, t1, { number: '123456789012' }), 409, 'ERR_STATE');
    exp(await call('POST', `/bookings/${bk}/pay`, t1, { stage: 'BALANCE' }), 409, 'ERR_STATE');
    const pay1 = exp(await call('POST', `/bookings/${bk}/pay`, t1, { stage: 'TOKEN' }), 200); assert.equal(pay1.status, 'SLOT_LOCKED'); ok('25% token locks the slot');
    const b0 = (await call('GET', `/bookings/${bk}`, t1)).b; assert.equal(b0.total_amount, 4366); assert.equal(pay1.amount, 1091.5); ok('invoice 4366, token 1091.50');
    assert.equal((await chat(t1, 'my number 9876543210')).masked, false); ok('contacts visible after lock');
    exp(await call('POST', `/bookings/${bk}/eway`, t1, { number: '12' }), 400, 'ERR_EWAY');
    exp(await call('POST', `/bookings/${bk}/eway`, t1, { number: '123456789012' }), 400, 'ERR_EWAY_DOC'); ok('e-Way bill gate (value > 50,000)');
    exp(await call('POST', `/bookings/${bk}/eway`, t1, { number: '123456789012', file_id: await upload(t1, 'EWAY_DOC', bk) }), 200);
    const b1 = (await call('GET', `/bookings/${bk}`, t1)).b; assert.equal(b1.status, 'EWAY_VERIFIED'); assert(/^\d{4}$/.test(b1.pickup_otp));
    assert.equal((await call('GET', `/bookings/${bk}`, lsp)).b.pickup_otp, undefined); ok('pickup OTP only visible to the trader');
    assert.equal((await call('GET', '/me', drv)).b.role, 'DRIVER'); ok('driver role from trip assignment');
    const photos = [await upload(drv, 'LOADING_PHOTO', bk), await upload(drv, 'LOADING_PHOTO', bk)];
    exp(await call('POST', `/driver/bookings/${bk}/load`, drv, { otp: '0000' === b1.pickup_otp ? '1111' : '0000', actual_kg: 230, photos }), 400, 'ERR_OTP');
    exp(await call('POST', `/driver/bookings/${bk}/load`, drv, { otp: b1.pickup_otp, actual_kg: 230, photos: photos.slice(0, 1) }), 400, 'ERR_PHOTOS');
    exp(await call('POST', `/driver/bookings/${bk}/load`, t1, { otp: b1.pickup_otp, actual_kg: 230, photos }), 403, 'ERR_FORBIDDEN');
    const ld = exp(await call('POST', `/driver/bookings/${bk}/load`, drv, { otp: b1.pickup_otp, actual_kg: 230, photos }), 200); assert.equal(ld.variance_pct, 15); assert.equal(ld.status, 'EWAY_VERIFIED'); ok('driver loading: 15% variance recalculated');
    const b2 = (await call('GET', `/bookings/${bk}`, t1)).b; assert.equal(b2.total_amount, 4790.8); assert.equal(b2.balance_due, 3699.3); ok('balance = 75% + variance delta = 3699.30');
    const pay2 = exp(await call('POST', `/bookings/${bk}/pay`, t1, { stage: 'BALANCE' }), 200); assert.equal(pay2.status, 'LOADED'); assert(/^BB-LR-\d{8}-\d{4}$/.test(pay2.lr_number)); ok('balance paid -> LOADED, e-LR issued');
    const lr = exp(await call('GET', `/bookings/${bk}/lr`, t1), 200); assert(lr.qr.startsWith('data:image/png')); assert.equal(lr.vehicle, 'MH12AB1234');
    exp(await (async () => { const r = await fetch(base + '/api/v1/lr-verify/' + pay2.lr_number); return { s: r.status, b: await r.json() }; })(), 200); ok('public LR verification');
    const adv = (await call('GET', `/bookings/${bk}`, t1)).b.payments.find(p => p.stage === 'LSP_ADVANCE'); assert.equal(adv.amount, 3248); ok('80% advance payout = 3248');
    exp(await call('POST', `/bookings/${bk}/depart`, lsp), 200);
    const del = { otp: b1.delivery_otp, epod: await upload(drv, 'EPOD_PHOTO', bk) };
    exp(await call('POST', `/driver/bookings/${bk}/deliver`, drv, { ...del, otp: b1.delivery_otp === '0000' ? '1111' : '0000' }), 400, 'ERR_OTP');
    exp(await call('POST', `/driver/bookings/${bk}/deliver`, drv, del), 200);
    await M.workers.settleDue();
    const fin = (await call('GET', `/bookings/${bk}`, t1)).b; assert.equal(fin.status, 'SETTLED'); assert.equal(fin.payments.find(p => p.stage === 'LSP_FINAL').amount, 609); assert.equal(fin.platform_fee, 203); ok('settled: final 20% minus 5% take = 609, platform fee 203');
    // ---- dispute path ----
    const bk2 = exp(await call('POST', '/bookings', t1, cargo), 200).id; await call('POST', `/bookings/${bk2}/pay`, t1, { stage: 'TOKEN' });
    exp(await call('POST', `/bookings/${bk2}/eway`, t1, { number: '123456789012', file_id: await upload(t1, 'EWAY_DOC', bk2) }), 200);
    const o2 = (await call('GET', `/bookings/${bk2}`, t1)).b.pickup_otp, ph2 = [await upload(drv, 'LOADING_PHOTO', bk2), await upload(drv, 'LOADING_PHOTO', bk2)];
    assert.equal(exp(await call('POST', `/driver/bookings/${bk2}/load`, drv, { otp: o2, actual_kg: 300, photos: ph2 }), 200).status, 'DISPUTED'); ok('variance over 20% escalates to DISPUTED');
    assert.equal(exp(await call('GET', '/admin/disputes', admin), 200).length, 1);
    const rs = exp(await call('POST', `/admin/disputes/${bk2}/resolve`, admin, { action: 'accept_actual', detention_days: 1 }), 200); assert.equal(rs.detention_amount, 1500); ok('admin resolves dispute with detention charge');
    assert.equal((await call('GET', `/bookings/${bk2}`, t1)).b.status, 'EWAY_VERIFIED');
    // ---- cancellation penalty + accuracy ----
    const before = (await call('GET', '/me', lsp)).b.lsp.accuracy_score;
    const c1 = exp(await call('POST', '/trips', lsp, tripBody({ driver_phone: '' })), 200).id; await call('POST', '/bookings', t1, { ...cargo, trip_id: c1 });
    exp(await call('PATCH', '/trips/' + c1, lsp, { action: 'cancel' }), 200);
    const after = (await call('GET', '/me', lsp)).b.lsp; assert(after.accuracy_score < before && after.cancels === 1); ok(`trip cancel lowers accuracy score (${before} -> ${after.accuracy_score})`);
    exp(await call('POST', `/bookings/${bk2}/cancel`, t2), 403);
    const ov = exp(await call('GET', '/admin/overview', admin), 200); assert(ov.gmv > 0); ok('ops overview');
    // ---- vehicle lookup + AI photo space estimator ----
    exp(await call('GET', '/vehicles/lookup?reg=BADREG', lsp), 400, 'ERR_VEHICLE');
    const lk = exp(await call('GET', '/vehicles/lookup?reg=MH12AB1234', lsp), 200);
    assert(lk.reg_number === 'MH12AB1234' && lk.truck_type && lk.max_weight_kg > 0 && lk.make_model); ok('vehicle registration lookup auto-fills specs');
    const fakeImg = Buffer.from('fake-jpeg-payload-for-offline-test').toString('base64');
    const aiTruck = exp(await call('POST', '/ai/analyze-space', lsp, { mode: 'truck_space', mime: 'image/jpeg', data: fakeImg, vehicle_type: 'EICHER_14FT' }), 200);
    assert(aiTruck.estimated_free_cbm > 0 && aiTruck.estimated_free_kg > 0 && aiTruck.suggested_cargo); ok('AI empty truck space estimator');
    const aiCargo = exp(await call('POST', '/ai/analyze-space', t1, { mode: 'cargo', mime: 'image/jpeg', data: fakeImg, free_cbm: 10, free_kg: 1000 }), 200);
    assert(aiCargo.estimated_boxes > 0 && aiCargo.estimated_cbm > 0 && typeof aiCargo.remaining_cbm === 'number'); ok('AI cargo estimator & remaining space');
    console.log(`\nAll ${n} MVP checks passed.`);
  } catch (e) { console.error('\nFAILED:', e.message); process.exitCode = 1; }
  srv.close(); setTimeout(() => process.exit(process.exitCode || 0), 100);
});
