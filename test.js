// End-to-end check: node test.js  (starts the server on a temp DB, no SMS is sent)
process.env.DB_FILE = require('path').join(require('os').tmpdir(), 'bb-test-' + Date.now() + '.db');
process.env.NODE_ENV = 'development'; process.env.SMS_PROVIDER = 'console'; process.env.GROQ_API_KEY = ''; process.env.DATABASE_URL = '';
process.env.TEAM_PASSWORD = 'pw-test';
const assert = require('assert');
const app = require('./server');
const srv = app.listen(0, async () => {
  const base = 'http://localhost:' + srv.address().port;
  const j = async (p, o = {}) => { const r = await fetch(base + p, { method: o.body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(o.tok ? { Authorization: 'Bearer ' + o.tok } : {}) }, body: o.body && JSON.stringify(o.body) }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
  try {
    let r = await j('/api/otp/send', { body: { phone: '12345' } }); assert.equal(r.s, 400);
    r = await j('/api/otp/send', { body: { phone: '9876543210' } }); assert.equal(r.s, 200); const code = r.b.devCode; assert(/^\d{6}$/.test(code));
    r = await j('/api/otp/verify', { body: { phone: '9876543210', code: '000000' } }); assert.equal(r.s, 400);
    r = await j('/api/otp/verify', { body: { phone: '9876543210', code } }); assert.equal(r.s, 200); const tok = r.b.token;
    r = await j('/api/otp/verify', { body: { phone: '9876543210', code } }); assert.equal(r.s, 400, 'code must be single-use');
    r = await j('/api/chat/messages'); assert.equal(r.s, 401);
    r = await j('/api/chat/messages', { tok, body: { text: 'How do you verify transporters?' } }); assert.equal(r.s, 200);
    await j('/api/events', { body: { type: 'visit', visitor: 'abcdef123456' } }); await j('/api/events', { body: { type: 'slider', visitor: 'abcdef123456' } });
    r = await j('/api/team/chats'); assert.equal(r.s, 401);
    r = await j('/api/team/login', { body: { password: 'nope' } }); assert.equal(r.s, 401);
    r = await j('/api/team/login', { body: { password: 'pw-test' } }); const ttok = r.b.token; assert(ttok);
    r = await j('/api/team/chats', { tok: ttok }); assert.equal(r.b.length, 1); assert.equal(r.b[0].topic, 'Verification'); assert.equal(r.b[0].unread, true);
    const id = r.b[0].id;
    r = await j(`/api/team/chats/${id}/reply`, { tok: ttok, body: { text: 'Every transporter is inspected.' } }); assert.equal(r.s, 200);
    r = await j('/api/chat/messages', { tok }); assert.deepEqual(r.b.msgs.map(m => m.from), ['visitor', 'team']);
    r = await j('/api/team/chats', { tok: ttok }); assert.equal(r.b[0].status, 'answered'); assert(r.b[0].firstReplyAt);
    r = await j('/api/team/overview', { tok: ttok }); assert.equal(r.b.visits, 1); assert.equal(r.b.sliderUsers, 1); assert.equal(r.b.signups, 1); assert.equal(r.b.chats, 1);
    for (let i = 0; i < 5; i++) await j('/api/otp/send', { body: { phone: '9123456780' } });
    r = await j('/api/otp/send', { body: { phone: '9123456780' } }); assert.equal(r.s, 429, 'OTP send must be rate limited');
    console.log('All backend checks passed.');
  } catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
  srv.close();
});
