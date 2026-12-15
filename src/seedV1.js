'use strict';
// Seeds default v1 hubs, vehicle master rows, and corridor rate cards on first boot.

module.exports = async function seedV1(db) {
  const now = Math.floor(Date.now() / 1000);
  const hubCount = await db.get('SELECT COUNT(*) AS c FROM hubs');
  if (!hubCount || Number(hubCount.c) === 0) {
    const hubs = [
      ['hub_kop', 'Kolhapur Transport Nagar', 'Kolhapur', 16.7050, 74.2433, '06:00-22:00'],
      ['hub_pun', 'Pune Chakan Logistics Hub', 'Pune', 18.7606, 73.8636, '05:00-23:00'],
      ['hub_str', 'Satara NH48 Transfer Yard', 'Satara', 17.6805, 74.0183, '06:00-22:00'],
      ['hub_san', 'Sangli Miraj Godown', 'Sangli', 16.8524, 74.5815, '07:00-21:00'],
    ];
    for (const [id, name, city, lat, lng, hours] of hubs) {
      await db.run(
        'INSERT INTO hubs(id, name, city, lat, lng, hours, created) VALUES(?,?,?,?,?,?,?)',
        [id, name, city, lat, lng, hours, now]
      );
    }
  }

  const vmCount = await db.get('SELECT COUNT(*) AS c FROM vehicle_master');
  if (!vmCount || Number(vmCount.c) === 0) {
    const vehicles = [
      ['vm_ace', 'Tata Ace Gold', 'closed', 7.2, 4.8, 4.5, 155, 750],
      ['vm_bolero', 'Mahindra Bolero Pik-Up', 'open', 8.5, 5.2, 4.5, 198, 1500],
      ['vm_14ft', 'Eicher Pro 2049 (14ft)', 'closed', 14.0, 6.5, 6.5, 591, 3500],
      ['vm_17ft', 'Tata 1109g LPT (17ft)', 'closed', 17.0, 7.0, 7.0, 833, 5500],
      ['vm_20ft', 'Eicher Pro 2095XP (20ft)', 'container', 20.0, 7.5, 7.5, 1125, 7500],
      ['vm_reefer', 'BharatBenz 1217C Reefer', 'reefer', 19.0, 7.2, 7.0, 957, 6500],
    ];
    for (const [id, model, body_type, l, w, h, vol, payload] of vehicles) {
      await db.run(
        'INSERT INTO vehicle_master(id, model, body_type, length_ft, width_ft, height_ft, volume_cft, payload_kg, created) VALUES(?,?,?,?,?,?,?,?,?)',
        [id, model, body_type, l, w, h, vol, payload, now]
      );
    }
  }

  const rcCount = await db.get('SELECT COUNT(*) AS c FROM rate_cards');
  if (!rcCount || Number(rcCount.c) === 0) {
    const cards = [
      ['rc_kop_pun_fm', 'Kolhapur-Pune', 'first_mile', 'Tata Ace', 250, 18, 0.5, 300, 150, 15, 3500],
      ['rc_kop_pun_lh', 'Kolhapur-Pune', 'line_haul', '17ft Truck', 1200, 32, 1.8, 1500, 150, 15, 3500],
      ['rc_kop_pun_lm', 'Kolhapur-Pune', 'last_mile', 'Tata Ace', 250, 18, 0.5, 300, 150, 15, 3500],
    ];
    for (const [id, corridor, leg_type, vehicle_type, base, per_km, per_kg, min_c, hand, margin, bench] of cards) {
      await db.run(
        'INSERT INTO rate_cards(id, corridor, leg_type, vehicle_type, base_charge, per_km, per_kg, min_charge, handling_per_tonne, margin_pct, benchmark_price, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        [id, corridor, leg_type, vehicle_type, base, per_km, per_kg, min_c, hand, margin, bench, now]
      );
    }
  }
};
