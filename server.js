'use strict';
// BoxBhar backend: OTP login, visitor chat, event tracking, team console API.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const createDb = require('./src/db');
const ensure = require('./src/schema');

// Minimal .env loader (no extra dependency)
try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
} catch (_) {}

const env = process.env;
const PROD = env.NODE_ENV === 'production';
const OTP_PEPPER = env.OTP_PEPPER || 'dev-pepper';
const TEAM_SECRET = env.TEAM_SECRET || 'dev-secret';
const TEAM_PASSWORD = env.TEAM_PASSWORD || 'team123';
const SMS_PROVIDER = env.SMS_PROVIDER || 'console';
if (PROD && [OTP_PEPPER, TEAM_SECRET, TEAM_PASSWORD].some(v => v.startsWith('change-me') || v.startsWith('dev-') || v === 'team123')) {
  console.error('Refusing to start: set OTP_PEPPER, TEAM_SECRET and TEAM_PASSWORD to real secrets.'); process.exit(1);
}

const db = createDb(env, path.join(__dirname, 'boxbhar.db'));
const seedV1 = require('./src/seedV1');
const mountV1Routes = require('./src/v1Routes');
const ready = ensure(db).then(() => seedV1(db)).catch(e => { console.error('DB init failed:', e); process.exit(1); });

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Date.now();
const day = (t = now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10); // IST day
const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(ah(async (req, res, next) => { await ready; next(); }));
app.use('/api/v1/media', express.json({ limit: '14mb' }));
app.use('/api/v1', express.json({ limit: '200kb' }));
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  next();
});

// Tiny in-memory per-IP limiter for open endpoints
const hits = new Map();
const limit = (name, max, windowMs) => (req, res, next) => {
  const k = name + ':' + req.ip, t = now();
  const arr = (hits.get(k) || []).filter(x => t - x < windowMs);
  if (arr.length >= max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  arr.push(t); hits.set(k, arr); next();
};
setInterval(() => { const t = now(); for (const [k, a] of hits) if (!a.some(x => t - x < 3600e3)) hits.delete(k); }, 600e3).unref();

// ---------- OTP ----------
async function sendSms(phone, code) {
  if (SMS_PROVIDER === 'msg91') {
    const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(env.MSG91_TEMPLATE_ID)}&mobile=91${phone}&authkey=${encodeURIComponent(env.MSG91_AUTHKEY)}&otp=${code}`;
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('SMS provider error ' + r.status);
    return;
  }
  console.log(`[DEV OTP] +91${phone}: ${code}`);
}
const validPhone = p => typeof p === 'string' && /^[6-9]\d{9}$/.test(p);

app.post('/api/otp/send', limit('otp', 10, 3600e3), ah(async (req, res) => {
  const phone = (req.body.phone || '').trim();
  if (!validPhone(phone)) return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
  const recent = (await db.get('SELECT COUNT(*) c FROM otps WHERE phone=? AND created>?', [phone, now() - 600e3])).c;
  if (Number(recent) >= 3) return res.status(429).json({ error: 'Too many codes requested. Try again in 10 minutes.' });
  const code = String(crypto.randomInt(100000, 1000000));
  await db.run('INSERT INTO otps(phone,hash,expires,ip,created) VALUES(?,?,?,?,?)', [phone, sha(OTP_PEPPER + phone + code), now() + 300e3, req.ip, now()]);
  try { await sendSms(phone, code); } catch (e) { console.error(e.message); return res.status(502).json({ error: 'Could not send the code. Please try again.' }); }
  const out = { ok: true };
  if (!PROD && SMS_PROVIDER === 'console') out.devCode = code;
  res.json(out);
}));

app.post('/api/otp/verify', limit('verify', 30, 3600e3), ah(async (req, res) => {
  const phone = (req.body.phone || '').trim(), code = String(req.body.code || '').trim();
  if (!validPhone(phone) || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code.' });
  const row = await db.get('SELECT * FROM otps WHERE phone=? AND used=0 AND expires>? ORDER BY id DESC LIMIT 1', [phone, now()]);
  if (!row) return res.status(400).json({ error: 'That code has expired. Request a new one.' });
  if (row.attempts >= 5) return res.status(429).json({ error: 'Too many wrong attempts. Request a new code.' });
  const ok = crypto.timingSafeEqual(Buffer.from(sha(OTP_PEPPER + phone + code)), Buffer.from(row.hash));
  if (!ok) { await db.run('UPDATE otps SET attempts=attempts+1 WHERE id=?', [row.id]); return res.status(400).json({ error: 'That code doesn’t match. Check it and try again.' }); }
  await db.run('UPDATE otps SET used=1 WHERE id=?', [row.id]);
  await db.run('INSERT INTO users(phone,created) VALUES(?,?) ON CONFLICT (phone) DO NOTHING', [phone, now()]);
  const user = await db.get('SELECT id FROM users WHERE phone=?', [phone]);
  const token = crypto.randomBytes(32).toString('hex');
  await db.run('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)', [sha(token), user.id, now() + 30 * 86400e3]);
  res.json({ ok: true, token });
}));

const auth = ah(async (req, res, next) => {
  const t = (req.get('authorization') || '').replace(/^Bearer /, '');
  const s = t && await db.get('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?', [sha(t), now()]);
  if (!s) return res.status(401).json({ error: 'Please log in again.' });
  const u = await db.get('SELECT * FROM users WHERE id=?', [s.user_id]);
  if (!u) return res.status(401).json({ error: 'Please log in again.' });
  req.userId = s.user_id; req.user = u; next();
});
// Best-effort auth for public endpoints: fills in the user when a token is sent, never rejects.
const softAuth = ah(async (req, res, next) => {
  const t = (req.get('authorization') || '').replace(/^Bearer /, '');
  const s = t && await db.get('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?', [sha(t), now()]);
  if (s) { req.userId = s.user_id; req.user = await db.get('SELECT * FROM users WHERE id=?', [s.user_id]); }
  next();
});

// ---------- Visitor chat ----------
const TOPICS = [['Verification', /verif|genuine|trust|inspect/i], ['Payments', /pay|escrow|money|refund/i], ['Transporters', /transport|driver|list.*truck|my truck/i], ['Languages', /hindi|marathi|language/i], ['Getting started', /cbm|join|start|sign|small|space|share|kolhapur|pune|nashik/i]];
const topicOf = t => (TOPICS.find(([, re]) => re.test(t)) || ['General'])[0];
const GROQ_SYS = 'You are the BoxBhar support assistant. BoxBhar is a B2B marketplace (not a carrier) for booking shared space on road trucks and containers by kg or CBM, starting in Western Maharashtra. Facts: volumetric weight = L*W*H/6000 (cm); chargeable weight = max(actual, volumetric, trip minimum); Traders verify via GSTIN/PAN/IEC; Transporters pass document & vehicle inspection; 25% slot token locks space (15-min hold), 75% balance + variance due before dispatch; e-Way bill required above Rs 50,000; digital lorry receipt (e-LR) with QR issued at loading; driver page supports English, Hindi, Marathi. Keep replies concise, accurate, and friendly. If asked for account-specific help or a human, say a BoxBhar team member will reply here.';

async function groqReply(convId) {
  if (!env.GROQ_API_KEY) return null;
  const hist = (await db.all('SELECT sender, text FROM msgs WHERE conv_id=? ORDER BY ts DESC, id DESC LIMIT 10', [convId])).reverse();
  const messages = [{ role: 'system', content: GROQ_SYS }, ...hist.map(m => ({ role: m.sender === 'visitor' ? 'user' : 'assistant', content: m.text }))];
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.GROQ_API_KEY },
    body: JSON.stringify({ model: env.GROQ_MODEL || 'openai/gpt-oss-120b', messages, temperature: 0.3, max_tokens: 700 }),
    signal: AbortSignal.timeout(12000)
  });
  if (!r.ok) return null;
  const j = await r.json();
  return j.choices?.[0]?.message?.content?.trim().slice(0, 1000) || null;
}

app.get('/api/chat/messages', auth, ah(async (req, res) => {
  const c = await db.get('SELECT id FROM convs WHERE user_id=?', [req.userId]);
  const msgs = c ? await db.all('SELECT sender "from", text, ts FROM msgs WHERE conv_id=? ORDER BY ts, id', [c.id]) : [];
  res.json({ msgs });
}));

app.post('/api/chat/messages', auth, limit('chat', 30, 600e3), ah(async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const t = now();
  let c = await db.get('SELECT id, first_reply FROM convs WHERE user_id=?', [req.userId]);
  if (!c) {
    const ins = await db.run('INSERT INTO convs(user_id,topic,started,last_msg) VALUES(?,?,?,?)', [req.userId, topicOf(text), t, t], { returningId: true });
    c = { id: ins.lastInsertRowid, first_reply: null };
  }
  await db.run('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)', [c.id, 'visitor', text, t]);
  await db.run("UPDATE convs SET status='open', unread=1, last_msg=? WHERE id=?", [t, c.id]);
  const wantHuman = /\b(human|agent|person|support|call me|team member)\b/i.test(text);
  if (env.GROQ_API_KEY && !c.first_reply && !wantHuman) {
    try {
      const reply = await groqReply(c.id);
      if (reply) {
        const rt = now();
        await db.run('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)', [c.id, 'team', reply, rt]);
        await db.run("UPDATE convs SET status='answered', unread=0, last_msg=? WHERE id=?", [rt, c.id]);
      }
    } catch (e) { console.error('Groq error:', e.message); }
  }
  res.json({ ok: true });
}));

app.get('/api/chat/:id', limit('chat', 60, 600e3), ah(async (req, res) => {
  const id = +req.params.id;
  if (!id) return res.status(400).json({ error: 'Invalid conversation.' });
  const messages = await db.all('SELECT sender, text, ts FROM msgs WHERE conv_id=? ORDER BY ts, id', [id]);
  res.json({ messages });
}));

app.post('/api/chat', limit('chat', 30, 600e3), ah(async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const t = now();
  let c = req.body.convId ? await db.get('SELECT id, status, first_reply FROM convs WHERE id=?', [+req.body.convId]) : null;
  if (!c) {
    const guestPhone = 'guest-' + crypto.randomBytes(5).toString('hex');
    const u = await db.run('INSERT INTO users(phone,created) VALUES(?,?)', [guestPhone, t], { returningId: true });
    const ins = await db.run('INSERT INTO convs(user_id,topic,started,last_msg) VALUES(?,?,?,?)', [u.lastInsertRowid, topicOf(text), t, t], { returningId: true });
    c = { id: ins.lastInsertRowid, status: 'open', first_reply: null };
  }
  await db.run('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)', [c.id, 'visitor', text, t]);
  await db.run("UPDATE convs SET status='open', unread=1, last_msg=? WHERE id=?", [t, c.id]);
  const wantHuman = /\b(human|agent|person|support|call me|team member)\b/i.test(text);
  if (env.GROQ_API_KEY && c.status !== 'human' && !wantHuman) {
    try {
      const reply = await groqReply(c.id);
      if (reply) {
        const rt = now();
        await db.run('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)', [c.id, 'team', reply, rt]);
        await db.run("UPDATE convs SET status='answered', unread=0, last_msg=? WHERE id=?", [rt, c.id]);
      }
    } catch (e) { console.error('Groq error:', e.message); }
  }
  const messages = await db.all('SELECT sender, text, ts FROM msgs WHERE conv_id=? ORDER BY ts, id', [c.id]);
  res.json({ convId: c.id, messages });
}));

// ---------- Events ----------
app.post('/api/events', limit('ev', 60, 60e3), ah(async (req, res) => {
  const type = req.body.type, v = String(req.body.visitor || '').slice(0, 40);
  if (!['visit', 'slider'].includes(type) || !/^[a-z0-9-]{8,40}$/.test(v)) return res.status(400).json({ error: 'bad event' });
  if (!await db.get('SELECT 1 FROM events WHERE type=? AND visitor=? AND day=?', [type, v, day()]))
    await db.run('INSERT INTO events(type,visitor,day,ts) VALUES(?,?,?,?)', [type, v, day(), now()]);
  res.json({ ok: true });
}));

// ---------- Team ----------
const signTeam = exp => { const p = String(exp); return p + '.' + crypto.createHmac('sha256', TEAM_SECRET).update(p).digest('hex'); };
function teamAuth(req, res, next) {
  const t = (req.get('authorization') || '').replace(/^Bearer /, ''), [exp, sig] = t.split('.');
  const ok = sig && Number(exp) > now() && t === signTeam(exp);
  if (!ok) return res.status(401).json({ error: 'Team login required.' });
  next();
}
app.post('/api/team/login', limit('tl', 10, 600e3), (req, res) => {
  const a = Buffer.from(sha(String(req.body.password || ''))), b = Buffer.from(sha(TEAM_PASSWORD));
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Wrong password.' });
  res.json({ token: signTeam(now() + 12 * 3600e3) });
});

app.get('/api/team/overview', teamAuth, ah(async (req, res) => {
  const distinct = async type => Number((await db.get('SELECT COUNT(DISTINCT visitor) c FROM events WHERE type=?', [type])).c);
  const labels = [], daily = [];
  for (let i = 6; i >= 0; i--) {
    const t = now() - i * 86400e3, d = day(t);
    labels.push(new Date(t + 5.5 * 3600e3).toUTCString().slice(0, 3));
    daily.push(Number((await db.get("SELECT COUNT(*) c FROM events WHERE type='visit' AND day=?", [d])).c));
  }
  const signups = Number((await db.get('SELECT COUNT(*) c FROM users')).c);
  const chats = Number((await db.get('SELECT COUNT(*) c FROM convs')).c);
  res.json({ visits: await distinct('visit'), sliderUsers: await distinct('slider'), signups, chats, daily, labels });
}));

app.get('/api/team/chats', teamAuth, ah(async (req, res) => {
  const convs = await db.all('SELECT c.*, u.phone FROM convs c JOIN users u ON u.id=c.user_id');
  const all = await db.all('SELECT conv_id, sender "from", text, ts FROM msgs ORDER BY ts, id');
  const by = {}; for (const m of all) (by[m.conv_id] = by[m.conv_id] || []).push({ from: m.from, text: m.text, ts: m.ts });
  res.json(convs.map(c => ({ id: String(c.id), name: 'Visitor ··' + c.phone.slice(-4), phone: '+91 ' + c.phone, topic: c.topic, status: c.status, unread: !!c.unread, started: c.started, firstReplyAt: c.first_reply, lastMsgAt: c.last_msg, msgs: by[c.id] || [] })));
}));
const convId = async (req, res) => { const c = await db.get('SELECT id FROM convs WHERE id=?', [+req.params.id]); if (!c) res.status(404).json({ error: 'Not found' }); return c; };
app.post('/api/team/chats/:id/reply', teamAuth, ah(async (req, res) => {
  const c = await convId(req, res); if (!c) return;
  const text = String(req.body.text || '').trim().slice(0, 1000); if (!text) return res.status(400).json({ error: 'Empty reply' });
  const t = now();
  await db.run('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)', [c.id, 'team', text, t]);
  await db.run("UPDATE convs SET status='answered', unread=0, last_msg=?, first_reply=COALESCE(first_reply,?) WHERE id=?", [t, t, c.id]);
  res.json({ ok: true });
}));
app.post('/api/team/chats/:id/status', teamAuth, ah(async (req, res) => {
  const c = await convId(req, res); if (!c) return;
  const s = req.body.status; if (!['open', 'answered', 'closed'].includes(s)) return res.status(400).json({ error: 'bad status' });
  await db.run('UPDATE convs SET status=? WHERE id=?', [s, c.id]); res.json({ ok: true });
}));
app.post('/api/team/chats/:id/read', teamAuth, ah(async (req, res) => {
  const c = await convId(req, res); if (!c) return;
  await db.run('UPDATE convs SET unread=0 WHERE id=?', [c.id]); res.json({ ok: true });
}));

// ---------- MVP marketplace (spec v1.0) ----------
require('./src/mvp')(app, { db, auth, softAuth, env, PROD, ah });

// Case-insensitive: the database stores 'ADMIN'/'TRADER'/... while v1 callers may pass lowercase.
// Reject anonymous callers with 401 so a missing req.user never crashes a route.
const requireRole = (role) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please log in again.' });
  String(req.user.role || '').toLowerCase() === role.toLowerCase() ? next() : res.status(403).json({ error: 'Forbidden' });
};
mountV1Routes(app, db, { requireAuth: auth, requireRole, ah });

// ---------- Health & Static pages ----------
app.get('/health', ah(async (_, res) => { await db.get('SELECT 1 ok'); res.json({ ok: true, db: db.isPg ? 'postgres' : 'sqlite' }); }));
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get(['/', '/app', '/driver', '/team', '/track/:id', '/privacy', '/terms'], (_, res) => res.sendFile(path.join(distDir, 'index.html')));
}
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/team', (_, res) => res.sendFile(path.join(__dirname, 'public', 'team.html')));
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Internal server error' }); });

if (require.main === module) {
  const port = env.PORT || 3000;
  ready.then(() => {
    app.listen(port, () => console.log(`BoxBhar running on http://localhost:${port}  (db: ${db.isPg ? 'postgres' : 'sqlite'}, team: /team, SMS: ${SMS_PROVIDER})`));
  });
}
module.exports = app;
