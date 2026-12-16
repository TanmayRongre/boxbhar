'use strict';
// Spec section 4 tables. Supports both SQLite (local/tests) and PostgreSQL (Supabase).
// Money is stored in rupees rounded to 2 decimals (switch to integer paise before handling real money).
module.exports = async function ensure(db) {
  if (db.isPg) {
    await db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  created BIGINT NOT NULL,
  role TEXT,
  name TEXT,
  legal_name TEXT,
  language TEXT DEFAULT 'en',
  kyc_status TEXT,
  kyc_reason TEXT,
  gstin TEXT,
  pan TEXT,
  iec TEXT,
  hub TEXT
);
CREATE TABLE IF NOT EXISTS otps(id SERIAL PRIMARY KEY, phone TEXT NOT NULL, hash TEXT NOT NULL, expires BIGINT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, ip TEXT, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS convs(id SERIAL PRIMARY KEY, user_id INTEGER UNIQUE NOT NULL, topic TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', unread INTEGER NOT NULL DEFAULT 1, started BIGINT NOT NULL, first_reply BIGINT, last_msg BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS msgs(id SERIAL PRIMARY KEY, conv_id INTEGER NOT NULL, sender TEXT NOT NULL, text TEXT NOT NULL, ts BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS events(id SERIAL PRIMARY KEY, type TEXT NOT NULL, visitor TEXT NOT NULL, day TEXT NOT NULL, ts BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_msgs ON msgs(conv_id, ts);
CREATE INDEX IF NOT EXISTS ix_events ON events(type, day);

CREATE TABLE IF NOT EXISTS lsp_profiles(user_id INTEGER PRIMARY KEY, company_name TEXT, pan TEXT, gstin TEXT, bank_account TEXT, upi_id TEXT,
  inspection_status TEXT NOT NULL DEFAULT 'PENDING_INSPECTION', review_reason TEXT, review_notes TEXT, accuracy_score DOUBLE PRECISION NOT NULL DEFAULT 100, bank_verified INTEGER NOT NULL DEFAULT 0, cancels INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS vehicles(id TEXT PRIMARY KEY, lsp_id INTEGER NOT NULL, reg_number TEXT UNIQUE NOT NULL, truck_type TEXT NOT NULL, max_weight_kg DOUBLE PRECISION NOT NULL, max_volume_cbm DOUBLE PRECISION NOT NULL,
  insurance_policy TEXT, insurance_expiry TEXT, docs_json TEXT, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, lsp_id INTEGER NOT NULL, vehicle_id TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'ROAD' CHECK(mode IN ('ROAD','SEA','RAIL','AIR')),
  origin_hub TEXT NOT NULL, dest_hub TEXT NOT NULL, departure_at BIGINT NOT NULL, cutoff_at BIGINT NOT NULL, total_kg DOUBLE PRECISION NOT NULL, free_kg DOUBLE PRECISION NOT NULL, total_cbm DOUBLE PRECISION NOT NULL, free_cbm DOUBLE PRECISION NOT NULL,
  rate_per_kg DOUBLE PRECISION NOT NULL, rate_per_cbm DOUBLE PRECISION NOT NULL DEFAULT 0, min_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0, hamali_mode TEXT NOT NULL DEFAULT 'EXCLUDED', hamali_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  pickup_type TEXT NOT NULL DEFAULT 'HUB_TO_HUB', pickup_surcharge DOUBLE PRECISION NOT NULL DEFAULT 0, body_type TEXT NOT NULL DEFAULT 'CLOSED', co_load_visible TEXT NOT NULL DEFAULT 'TRADERS_ONLY',
  driver_phone TEXT, status TEXT NOT NULL DEFAULT 'OPEN', version INTEGER NOT NULL DEFAULT 0, departed_at BIGINT, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS trip_stops(id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, seq INTEGER NOT NULL, hub TEXT NOT NULL, kind TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'ROAD');
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, trader_id INTEGER NOT NULL, mode TEXT NOT NULL DEFAULT 'ROAD' CHECK(mode IN ('ROAD','SEA','RAIL','AIR')),
  status TEXT NOT NULL DEFAULT 'DRAFT', declared_kg DOUBLE PRECISION, volumetric_kg DOUBLE PRECISION, chargeable_kg DOUBLE PRECISION, cbm DOUBLE PRECISION, actual_kg DOUBLE PRECISION, box_count INTEGER, boxes_json TEXT, cargo_value DOUBLE PRECISION,
  route_type TEXT, gst_mode TEXT, base_freight DOUBLE PRECISION, fees DOUBLE PRECISION, gst DOUBLE PRECISION, total_amount DOUBLE PRECISION, orig_total DOUBLE PRECISION, balance_due DOUBLE PRECISION, token_paid INTEGER NOT NULL DEFAULT 0, balance_paid INTEGER NOT NULL DEFAULT 0,
  eway_bill_no TEXT, lr_number TEXT, lr_json TEXT, pickup_otp TEXT, delivery_otp TEXT, otp_attempts INTEGER NOT NULL DEFAULT 0, hold_expires BIGINT, loading_submitted INTEGER NOT NULL DEFAULT 0,
  variance_pct DOUBLE PRECISION, adjustments DOUBLE PRECISION NOT NULL DEFAULT 0, detention_amount DOUBLE PRECISION NOT NULL DEFAULT 0, consignee_json TEXT, consignor_json TEXT, declaration INTEGER, cancel_reason TEXT,
  refund_due INTEGER NOT NULL DEFAULT 0, platform_fee DOUBLE PRECISION, delivered_at BIGINT, settle_at BIGINT, dispute_note TEXT, created BIGINT NOT NULL, updated BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, booking_id TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('TOKEN','BALANCE','LSP_ADVANCE','LSP_FINAL')), gateway_ref TEXT, amount DOUBLE PRECISION NOT NULL, status TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS trip_media(id TEXT PRIMARY KEY, booking_id TEXT, vehicle_id TEXT, type TEXT NOT NULL, file_path TEXT NOT NULL, mime TEXT, uploaded_by INTEGER NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS chat_messages(id TEXT PRIMARY KEY, booking_id TEXT NOT NULL, sender_id INTEGER NOT NULL, message_text TEXT, kind TEXT NOT NULL DEFAULT 'TEXT', lat DOUBLE PRECISION, lng DOUBLE PRECISION, masked_flag INTEGER NOT NULL DEFAULT 0, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_trips_search ON trips(status, origin_hub, dest_hub, cutoff_at);
CREATE INDEX IF NOT EXISTS ix_bookings_trip ON bookings(trip_id, status);
CREATE INDEX IF NOT EXISTS ix_chat ON chat_messages(booking_id, created);

CREATE TABLE IF NOT EXISTS hubs(id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, hours TEXT NOT NULL DEFAULT '06:00-22:00', created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS vehicle_master(id TEXT PRIMARY KEY, model TEXT NOT NULL, body_type TEXT NOT NULL, length_ft DOUBLE PRECISION NOT NULL, width_ft DOUBLE PRECISION NOT NULL, height_ft DOUBLE PRECISION NOT NULL, volume_cft DOUBLE PRECISION NOT NULL, payload_kg DOUBLE PRECISION NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS rate_cards(id TEXT PRIMARY KEY, corridor TEXT NOT NULL, leg_type TEXT NOT NULL, vehicle_type TEXT NOT NULL, base_charge DOUBLE PRECISION NOT NULL DEFAULT 0, per_km DOUBLE PRECISION NOT NULL DEFAULT 0, per_kg DOUBLE PRECISION NOT NULL DEFAULT 0, min_charge DOUBLE PRECISION NOT NULL DEFAULT 0, handling_per_tonne DOUBLE PRECISION NOT NULL DEFAULT 150, margin_pct DOUBLE PRECISION NOT NULL DEFAULT 15, benchmark_price DOUBLE PRECISION NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS v1_orders(id TEXT PRIMARY KEY, shipper_id INTEGER NOT NULL, corridor TEXT NOT NULL, pickup_address TEXT NOT NULL, pickup_lat DOUBLE PRECISION, pickup_lng DOUBLE PRECISION, pickup_pincode TEXT, pickup_contact_name TEXT, pickup_contact_phone TEXT, drop_address TEXT NOT NULL, drop_lat DOUBLE PRECISION, drop_lng DOUBLE PRECISION, drop_pincode TEXT, drop_contact_name TEXT, drop_contact_phone TEXT, goods_type TEXT NOT NULL, weight_kg DOUBLE PRECISION NOT NULL, volume_cft DOUBLE PRECISION NOT NULL, packages INTEGER NOT NULL DEFAULT 1, package_size TEXT, is_fragile INTEGER NOT NULL DEFAULT 0, declared_value DOUBLE PRECISION NOT NULL DEFAULT 0, eway_bill_no TEXT, prohibited_confirmed INTEGER NOT NULL DEFAULT 0, pickup_window TEXT, price DOUBLE PRECISION NOT NULL, eta_range TEXT, status TEXT NOT NULL DEFAULT 'BOOKED', payment_status TEXT NOT NULL DEFAULT 'PENDING', gateway_ref TEXT, invoice_no TEXT, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS legs(id TEXT PRIMARY KEY, order_id TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('first_mile','line_haul','last_mile')), seq INTEGER NOT NULL, partner_id INTEGER, vehicle_id TEXT, trip_id TEXT, from_label TEXT, from_lat DOUBLE PRECISION, from_lng DOUBLE PRECISION, to_label TEXT, to_lat DOUBLE PRECISION, to_lng DOUBLE PRECISION, planned_at BIGINT, started_at BIGINT, ended_at BIGINT, status TEXT NOT NULL DEFAULT 'UNASSIGNED', payout DOUBLE PRECISION NOT NULL DEFAULT 0, handover_otp TEXT, handover_photo_url TEXT, offer_expires_at BIGINT, exception_reason TEXT, created BIGINT NOT NULL);
ALTER TABLE legs ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT 'UNPAID';
CREATE TABLE IF NOT EXISTS order_events(id SERIAL PRIMARY KEY, order_id TEXT NOT NULL, leg_id TEXT, type TEXT NOT NULL, at BIGINT NOT NULL, lat DOUBLE PRECISION, lng DOUBLE PRECISION, photo_url TEXT, actor_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS payouts(id TEXT PRIMARY KEY, partner_id INTEGER NOT NULL, leg_ids TEXT NOT NULL, amount DOUBLE PRECISION NOT NULL, status TEXT NOT NULL DEFAULT 'DUE', upi_or_bank TEXT, paid_at BIGINT, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS ratings(id TEXT PRIMARY KEY, order_id TEXT NOT NULL, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL, score INTEGER NOT NULL, comment TEXT, created BIGINT NOT NULL);
`);
    // Idempotent column additions: CREATE TABLE IF NOT EXISTS never adds columns to an
    // existing table, so databases created by older builds are missing these.
    for (const col of [
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_notes TEXT',
      'ALTER TABLE legs ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT \'UNPAID\''
    ]) {
      try { await db.exec(col); } catch (e) { console.error('PG migration skipped:', e.message); }
    }
    return;
  }

  await db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS otps(id INTEGER PRIMARY KEY, phone TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, ip TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS convs(id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE NOT NULL, topic TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', unread INTEGER NOT NULL DEFAULT 1, started INTEGER NOT NULL, first_reply INTEGER, last_msg INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS msgs(id INTEGER PRIMARY KEY, conv_id INTEGER NOT NULL, sender TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, type TEXT NOT NULL, visitor TEXT NOT NULL, day TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_msgs ON msgs(conv_id, ts);
CREATE INDEX IF NOT EXISTS ix_events ON events(type, day);
`);
  const cols = await db.all('PRAGMA table_info(users)');
  const have = new Set(cols.map(c => c.name));
  for (const [c, t] of [['role', 'TEXT'], ['name', 'TEXT'], ['legal_name', 'TEXT'], ['language', "TEXT DEFAULT 'en'"], ['kyc_status', 'TEXT'], ['kyc_reason', 'TEXT'], ['gstin', 'TEXT'], ['pan', 'TEXT'], ['iec', 'TEXT'], ['hub', 'TEXT']])
    if (!have.has(c)) await db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`);
  await db.exec(`
CREATE TABLE IF NOT EXISTS lsp_profiles(user_id INTEGER PRIMARY KEY, company_name TEXT, pan TEXT, gstin TEXT, bank_account TEXT, upi_id TEXT,
  inspection_status TEXT NOT NULL DEFAULT 'PENDING_INSPECTION', review_reason TEXT, review_notes TEXT, accuracy_score REAL NOT NULL DEFAULT 100, bank_verified INTEGER NOT NULL DEFAULT 0, cancels INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS vehicles(id TEXT PRIMARY KEY, lsp_id INTEGER NOT NULL, reg_number TEXT UNIQUE NOT NULL, truck_type TEXT NOT NULL, max_weight_kg REAL NOT NULL, max_volume_cbm REAL NOT NULL,
  insurance_policy TEXT, insurance_expiry TEXT, docs_json TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY, lsp_id INTEGER NOT NULL, vehicle_id TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'ROAD' CHECK(mode IN ('ROAD','SEA','RAIL','AIR')),
  origin_hub TEXT NOT NULL, dest_hub TEXT NOT NULL, departure_at INTEGER NOT NULL, cutoff_at INTEGER NOT NULL, total_kg REAL NOT NULL, free_kg REAL NOT NULL, total_cbm REAL NOT NULL, free_cbm REAL NOT NULL,
  rate_per_kg REAL NOT NULL, rate_per_cbm REAL NOT NULL DEFAULT 0, min_weight_kg REAL NOT NULL DEFAULT 0, hamali_mode TEXT NOT NULL DEFAULT 'EXCLUDED', hamali_amount REAL NOT NULL DEFAULT 0,
  pickup_type TEXT NOT NULL DEFAULT 'HUB_TO_HUB', pickup_surcharge REAL NOT NULL DEFAULT 0, body_type TEXT NOT NULL DEFAULT 'CLOSED', co_load_visible TEXT NOT NULL DEFAULT 'TRADERS_ONLY',
  driver_phone TEXT, status TEXT NOT NULL DEFAULT 'OPEN', version INTEGER NOT NULL DEFAULT 0, departed_at INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trip_stops(id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, seq INTEGER NOT NULL, hub TEXT NOT NULL, kind TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'ROAD');
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, trader_id INTEGER NOT NULL, mode TEXT NOT NULL DEFAULT 'ROAD' CHECK(mode IN ('ROAD','SEA','RAIL','AIR')),
  status TEXT NOT NULL DEFAULT 'DRAFT', declared_kg REAL, volumetric_kg REAL, chargeable_kg REAL, cbm REAL, actual_kg REAL, box_count INTEGER, boxes_json TEXT, cargo_value REAL,
  route_type TEXT, gst_mode TEXT, base_freight REAL, fees REAL, gst REAL, total_amount REAL, orig_total REAL, balance_due REAL, token_paid INTEGER NOT NULL DEFAULT 0, balance_paid INTEGER NOT NULL DEFAULT 0,
  eway_bill_no TEXT, lr_number TEXT, lr_json TEXT, pickup_otp TEXT, delivery_otp TEXT, otp_attempts INTEGER NOT NULL DEFAULT 0, hold_expires INTEGER, loading_submitted INTEGER NOT NULL DEFAULT 0,
  variance_pct REAL, adjustments REAL NOT NULL DEFAULT 0, detention_amount REAL NOT NULL DEFAULT 0, consignee_json TEXT, consignor_json TEXT, declaration INTEGER, cancel_reason TEXT,
  refund_due INTEGER NOT NULL DEFAULT 0, platform_fee REAL, delivered_at INTEGER, settle_at INTEGER, dispute_note TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, booking_id TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('TOKEN','BALANCE','LSP_ADVANCE','LSP_FINAL')), gateway_ref TEXT, amount REAL NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trip_media(id TEXT PRIMARY KEY, booking_id TEXT, vehicle_id TEXT, type TEXT NOT NULL, file_path TEXT NOT NULL, mime TEXT, uploaded_by INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_messages(id TEXT PRIMARY KEY, booking_id TEXT NOT NULL, sender_id INTEGER NOT NULL, message_text TEXT, kind TEXT NOT NULL DEFAULT 'TEXT', lat REAL, lng REAL, masked_flag INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_trips_search ON trips(status, origin_hub, dest_hub, cutoff_at);
CREATE INDEX IF NOT EXISTS ix_bookings_trip ON bookings(trip_id, status);
CREATE INDEX IF NOT EXISTS ix_chat ON chat_messages(booking_id, created);

CREATE TABLE IF NOT EXISTS hubs(id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, hours TEXT NOT NULL DEFAULT '06:00-22:00', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS vehicle_master(id TEXT PRIMARY KEY, model TEXT NOT NULL, body_type TEXT NOT NULL, length_ft REAL NOT NULL, width_ft REAL NOT NULL, height_ft REAL NOT NULL, volume_cft REAL NOT NULL, payload_kg REAL NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rate_cards(id TEXT PRIMARY KEY, corridor TEXT NOT NULL, leg_type TEXT NOT NULL, vehicle_type TEXT NOT NULL, base_charge REAL NOT NULL DEFAULT 0, per_km REAL NOT NULL DEFAULT 0, per_kg REAL NOT NULL DEFAULT 0, min_charge REAL NOT NULL DEFAULT 0, handling_per_tonne REAL NOT NULL DEFAULT 150, margin_pct REAL NOT NULL DEFAULT 15, benchmark_price REAL NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS v1_orders(id TEXT PRIMARY KEY, shipper_id INTEGER NOT NULL, corridor TEXT NOT NULL, pickup_address TEXT NOT NULL, pickup_lat REAL, pickup_lng REAL, pickup_pincode TEXT, pickup_contact_name TEXT, pickup_contact_phone TEXT, drop_address TEXT NOT NULL, drop_lat REAL, drop_lng REAL, drop_pincode TEXT, drop_contact_name TEXT, drop_contact_phone TEXT, goods_type TEXT NOT NULL, weight_kg REAL NOT NULL, volume_cft REAL NOT NULL, packages INTEGER NOT NULL DEFAULT 1, package_size TEXT, is_fragile INTEGER NOT NULL DEFAULT 0, declared_value REAL NOT NULL DEFAULT 0, eway_bill_no TEXT, prohibited_confirmed INTEGER NOT NULL DEFAULT 0, pickup_window TEXT, price REAL NOT NULL, eta_range TEXT, status TEXT NOT NULL DEFAULT 'BOOKED', payment_status TEXT NOT NULL DEFAULT 'PENDING', gateway_ref TEXT, invoice_no TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS legs(id TEXT PRIMARY KEY, order_id TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('first_mile','line_haul','last_mile')), seq INTEGER NOT NULL, partner_id INTEGER, vehicle_id TEXT, trip_id TEXT, from_label TEXT, from_lat REAL, from_lng REAL, to_label TEXT, to_lat REAL, to_lng REAL, planned_at INTEGER, started_at INTEGER, ended_at INTEGER, status TEXT NOT NULL DEFAULT 'UNASSIGNED', payout REAL NOT NULL DEFAULT 0, handover_otp TEXT, handover_photo_url TEXT, offer_expires_at INTEGER, exception_reason TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_events(id INTEGER PRIMARY KEY, order_id TEXT NOT NULL, leg_id TEXT, type TEXT NOT NULL, at INTEGER NOT NULL, lat REAL, lng REAL, photo_url TEXT, actor_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS payouts(id TEXT PRIMARY KEY, partner_id INTEGER NOT NULL, leg_ids TEXT NOT NULL, amount REAL NOT NULL, status TEXT NOT NULL DEFAULT 'DUE', upi_or_bank TEXT, paid_at INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ratings(id TEXT PRIMARY KEY, order_id TEXT NOT NULL, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL, score INTEGER NOT NULL, comment TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_legs_order ON legs(order_id, seq);
CREATE INDEX IF NOT EXISTS ix_order_events_order ON order_events(order_id, at);
`);
  for (const col of [
    "ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'en'",
    "ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN kyc_notes TEXT"
    ,"ALTER TABLE legs ADD COLUMN payout_status TEXT NOT NULL DEFAULT 'UNPAID'"
  ]) {
    try { await db.exec(col); } catch (_) {}
  }
};
