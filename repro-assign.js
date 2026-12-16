// Reproduce the Ops assign 500 in-process so the server error handler prints the stack.
const app = require('./server');
const srv = app.listen(0, async () => {
  const base = 'http://localhost:' + srv.address().port;
  const j = async (m, p, tok, body) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
  try {
    const adminPhone = (require('fs').readFileSync('.env','utf8').match(/ADMIN_PHONES=(\d+)/)||[])[1] || '9175404334';
    const s = await j('POST', '/api/otp/send', null, { phone: adminPhone });
    const v = await j('POST', '/api/otp/verify', null, { phone: adminPhone, code: s.b.devCode });
    const tok = v.b.token; console.log('admin login', v.s);
    const board = await j('GET', '/api/v1/ops/board', tok);
    console.log('board', board.s, Array.isArray(board.b) ? board.b.length + ' orders' : JSON.stringify(board.b).slice(0,200));
    const order = (board.b || []).find(o => (o.legs || []).some(l => l.status === 'UNASSIGNED'));
    if (!order) { console.log('no order with UNASSIGNED leg'); return; }
    const leg = order.legs.find(l => l.status === 'UNASSIGNED');
    const partners = await j('GET', '/api/v1/ops/partners', tok);
    const partner = (partners.b || [])[0];
    console.log('assigning leg', leg.id, 'of', order.id, 'to partner', partner && partner.id);
    const r = await j('POST', `/api/v1/ops/orders/${order.id}/assign`, tok, { legId: leg.id, partnerId: partner && partner.id });
    console.log('assign result:', r.s, JSON.stringify(r.b).slice(0, 300));
  } finally { srv.close(); setTimeout(() => process.exit(0), 300); }
});
