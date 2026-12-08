'use strict';
// Spec section 4 tables. Money is stored in rupees rounded to 2 decimals (switch to integer paise before handling real money).
module.exports = function ensure(db) {
  const have = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  for (const [c, t] of [['role', 'TEXT'], ['name', 'TEXT'], ['legal_name', 'TEXT'], ['language', "TEXT DEFAULT 'en'"], ['kyc_status', 'TEXT'], ['kyc_reason', 'TEXT'], ['gstin', 'TEXT'], ['pan', 'TEXT'], ['iec', 'TEXT'], ['hub', 'TEXT']])
    if (!have.has(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`);
  db.exec(`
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
`);
};
