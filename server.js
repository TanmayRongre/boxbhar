'use strict';
// BoxBhar backend: OTP login, visitor chat, event tracking, team console API.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Database = require('better-sqlite3');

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

const db = new Database(env.DB_FILE || path.join(__dirname, 'boxbhar.db'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS otps(id INTEGER PRIMARY KEY, phone TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, ip TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS convs(id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE NOT NULL, topic TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', unread INTEGER NOT NULL DEFAULT 1, started INTEGER NOT NULL, first_reply INTEGER, last_msg INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS msgs(id INTEGER PRIMARY KEY, conv_id INTEGER NOT NULL, sender TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, type TEXT NOT NULL, visitor TEXT NOT NULL, day TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_msgs ON msgs(conv_id, ts);
CREATE INDEX IF NOT EXISTS ix_events ON events(type, day);
`);

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Date.now();
const day = (t = now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10); // IST day

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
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
    // MSG91 OTP API. Check the current request format in your MSG91 dashboard/docs before going live.
    const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(env.MSG91_TEMPLATE_ID)}&mobile=91${phone}&authkey=${encodeURIComponent(env.MSG91_AUTHKEY)}&otp=${code}`;
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('SMS provider error ' + r.status);
    return;
  }
  console.log(`[DEV OTP] +91${phone}: ${code}`);
}
const validPhone = p => typeof p === 'string' && /^[6-9]\d{9}$/.test(p);

app.post('/api/otp/send', limit('otp', 10, 3600e3), async (req, res) => {
  const phone = (req.body.phone || '').trim();
  if (!validPhone(phone)) return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
  const recent = db.prepare('SELECT COUNT(*) c FROM otps WHERE phone=? AND created>?').get(phone, now() - 600e3).c;
  if (recent >= 3) return res.status(429).json({ error: 'Too many codes requested. Try again in 10 minutes.' });
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare('INSERT INTO otps(phone,hash,expires,ip,created) VALUES(?,?,?,?,?)').run(phone, sha(OTP_PEPPER + phone + code), now() + 300e3, req.ip, now());
  try { await sendSms(phone, code); } catch (e) { console.error(e.message); return res.status(502).json({ error: 'Could not send the code. Please try again.' }); }
  const out = { ok: true };
  if (!PROD && SMS_PROVIDER === 'console') out.devCode = code; // never sent in production
  res.json(out);
});

app.post('/api/otp/verify', limit('verify', 30, 3600e3), (req, res) => {
  const phone = (req.body.phone || '').trim(), code = String(req.body.code || '').trim();
  if (!validPhone(phone) || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code.' });
  const row = db.prepare('SELECT * FROM otps WHERE phone=? AND used=0 AND expires>? ORDER BY id DESC LIMIT 1').get(phone, now());
  if (!row) return res.status(400).json({ error: 'That code has expired. Request a new one.' });
  if (row.attempts >= 5) return res.status(429).json({ error: 'Too many wrong attempts. Request a new code.' });
  const ok = crypto.timingSafeEqual(Buffer.from(sha(OTP_PEPPER + phone + code)), Buffer.from(row.hash));
  if (!ok) { db.prepare('UPDATE otps SET attempts=attempts+1 WHERE id=?').run(row.id); return res.status(400).json({ error: 'That code doesn’t match. Check it and try again.' }); }
  db.prepare('UPDATE otps SET used=1 WHERE id=?').run(row.id);
  db.prepare('INSERT OR IGNORE INTO users(phone,created) VALUES(?,?)').run(phone, now());
  const user = db.prepare('SELECT id FROM users WHERE phone=?').get(phone);
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), user.id, now() + 30 * 86400e3);
  res.json({ ok: true, token });
});

function auth(req, res, next) {
  const t = (req.get('authorization') || '').replace(/^Bearer /, '');
  const s = t && db.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?').get(sha(t), now());
  if (!s) return res.status(401).json({ error: 'Please log in again.' });
  req.userId = s.user_id; next();
}

// ---------- Visitor chat ----------
const TOPICS = [['Verification', /verif|genuine|trust|inspect/i], ['Payments', /pay|escrow|money|refund/i], ['Transporters', /transport|driver|list.*truck|my truck/i], ['Languages', /hindi|marathi|language/i], ['Getting started', /cbm|join|start|sign|small|space|share|kolhapur|pune|nashik/i]];
const topicOf = t => (TOPICS.find(([, re]) => re.test(t)) || ['General'])[0];
const GROQ_SYS = 'You are the BoxBhar support assistant. BoxBhar is a B2B marketplace (not a carrier) for booking shared space on road trucks and containers by kg or CBM, starting in Western Maharashtra. Facts: volumetric weight = L*W*H/6000 (cm); chargeable weight = max(actual, volumetric, trip minimum); Traders verify via GSTIN/PAN/IEC; Transporters pass document & vehicle inspection; 25% slot token locks space (15-min hold), 75% balance + variance due before dispatch; e-Way bill required above Rs 50,000; digital lorry receipt (e-LR) with QR issued at loading; driver page supports English, Hindi, Marathi. Keep replies concise, accurate, and friendly. If asked for account-specific help or a human, say a BoxBhar team member will reply here.';

async function groqReply(convId) {
  if (!env.GROQ_API_KEY) return null;
  const hist = db.prepare('SELECT sender, text FROM msgs WHERE conv_id=? ORDER BY ts DESC, id DESC LIMIT 10').all(convId).reverse();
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

app.get('/api/chat/messages', auth, (req, res) => {
  const c = db.prepare('SELECT id FROM convs WHERE user_id=?').get(req.userId);
  const msgs = c ? db.prepare('SELECT sender "from", text, ts FROM msgs WHERE conv_id=? ORDER BY ts, id').all(c.id) : [];
  res.json({ msgs });
});

app.post('/api/chat/messages', auth, limit('chat', 30, 600e3), async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  const t = now();
  let c = db.prepare('SELECT id, first_reply FROM convs WHERE user_id=?').get(req.userId);
  if (!c) c = { id: db.prepare('INSERT INTO convs(user_id,topic,started,last_msg) VALUES(?,?,?,?)').run(req.userId, topicOf(text), t, t).lastInsertRowid, first_reply: null };
  db.prepare('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)').run(c.id, 'visitor', text, t);
  db.prepare("UPDATE convs SET status='open', unread=1, last_msg=? WHERE id=?").run(t, c.id);
  const wantHuman = /\b(human|agent|person|support|call me|team member)\b/i.test(text);
  if (env.GROQ_API_KEY && !c.first_reply && !wantHuman) {
    try {
      const reply = await groqReply(c.id);
      if (reply) {
        const rt = now();
        db.prepare('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)').run(c.id, 'team', reply, rt);
        db.prepare("UPDATE convs SET status='answered', unread=0, last_msg=? WHERE id=?").run(rt, c.id);
      }
    } catch (e) { console.error('Groq error:', e.message); }
  }
  res.json({ ok: true });
});

// ---------- Events ----------
app.post('/api/events', limit('ev', 60, 60e3), (req, res) => {
  const type = req.body.type, v = String(req.body.visitor || '').slice(0, 40);
  if (!['visit', 'slider'].includes(type) || !/^[a-z0-9-]{8,40}$/.test(v)) return res.status(400).json({ error: 'bad event' });
  if (!db.prepare('SELECT 1 FROM events WHERE type=? AND visitor=? AND day=?').get(type, v, day()))
    db.prepare('INSERT INTO events(type,visitor,day,ts) VALUES(?,?,?,?)').run(type, v, day(), now());
  res.json({ ok: true });
});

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

app.get('/api/team/overview', teamAuth, (req, res) => {
  const distinct = type => db.prepare('SELECT COUNT(DISTINCT visitor) c FROM events WHERE type=?').get(type).c;
  const labels = [], daily = [];
  for (let i = 6; i >= 0; i--) {
    const t = now() - i * 86400e3, d = day(t);
    labels.push(new Date(t + 5.5 * 3600e3).toUTCString().slice(0, 3));
    daily.push(db.prepare("SELECT COUNT(*) c FROM events WHERE type='visit' AND day=?").get(d).c);
  }
  res.json({ visits: distinct('visit'), sliderUsers: distinct('slider'), signups: db.prepare('SELECT COUNT(*) c FROM users').get().c, chats: db.prepare('SELECT COUNT(*) c FROM convs').get().c, daily, labels });
});

app.get('/api/team/chats', teamAuth, (req, res) => {
  const convs = db.prepare('SELECT c.*, u.phone FROM convs c JOIN users u ON u.id=c.user_id').all();
  const all = db.prepare('SELECT conv_id, sender "from", text, ts FROM msgs ORDER BY ts, id').all();
  const by = {}; for (const m of all) (by[m.conv_id] = by[m.conv_id] || []).push({ from: m.from, text: m.text, ts: m.ts });
  res.json(convs.map(c => ({ id: String(c.id), name: 'Visitor ··' + c.phone.slice(-4), phone: '+91 ' + c.phone, topic: c.topic, status: c.status, unread: !!c.unread, started: c.started, firstReplyAt: c.first_reply, lastMsgAt: c.last_msg, msgs: by[c.id] || [] })));
});
const convId = (req, res) => { const c = db.prepare('SELECT id FROM convs WHERE id=?').get(+req.params.id); if (!c) res.status(404).json({ error: 'Not found' }); return c; };
app.post('/api/team/chats/:id/reply', teamAuth, (req, res) => {
  const c = convId(req, res); if (!c) return;
  const text = String(req.body.text || '').trim().slice(0, 1000); if (!text) return res.status(400).json({ error: 'Empty reply' });
  const t = now();
  db.prepare('INSERT INTO msgs(conv_id,sender,text,ts) VALUES(?,?,?,?)').run(c.id, 'team', text, t);
  db.prepare("UPDATE convs SET status='answered', unread=0, last_msg=?, first_reply=COALESCE(first_reply,?) WHERE id=?").run(t, t, c.id);
  res.json({ ok: true });
});
app.post('/api/team/chats/:id/status', teamAuth, (req, res) => {
  const c = convId(req, res); if (!c) return;
  const s = req.body.status; if (!['open', 'answered', 'closed'].includes(s)) return res.status(400).json({ error: 'bad status' });
  db.prepare('UPDATE convs SET status=? WHERE id=?').run(s, c.id); res.json({ ok: true });
});
app.post('/api/team/chats/:id/read', teamAuth, (req, res) => {
  const c = convId(req, res); if (!c) return;
  db.prepare('UPDATE convs SET unread=0 WHERE id=?').run(c.id); res.json({ ok: true });
});

// ---------- MVP marketplace (spec v1.0) ----------
require('./src/mvp')(app, { db, auth, env, PROD });

// ---------- Health & Static pages ----------
app.get('/health', (_, res) => res.json({ ok: true }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/team', (_, res) => res.sendFile(path.join(__dirname, 'public', 'team.html')));
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

if (require.main === module) {
  const port = env.PORT || 3000;
  app.listen(port, () => console.log(`BoxBhar running on http://localhost:${port}  (team console: /team, SMS: ${SMS_PROVIDER})`));
}
module.exports = app;
