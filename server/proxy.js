#!/usr/bin/env node
/*
 * VAI-TWIN local proxy. No dependencies: run `node server/proxy.js` and open http://localhost:8080
 *
 * - Serves the app (index.html) from the repo folder.
 * - /api/dahua/<id>/snapshot  JPEG from a Dahua camera's snapshot.cgi, with HTTP digest auth
 * - /api/dahua/<id>/info      device info from magicBox.cgi, as JSON
 * - /api/go2rtc/...           passes through to go2rtc (live RTSP video as MJPEG/HLS) so the browser sees one origin
 * - /api/mimosa/<id>/status   Mimosa radio status over SNMP v2c, as JSON the app understands
 *
 * - /api/devices              list (without passwords), add/update (POST) and remove (DELETE) devices from the app
 * - /login, /api/auth/...      sign-in page, first-run admin setup, sessions and user management
 * - /api/health/stream         live device health (Server-Sent Events): every device is checked every 15 s
 * - /api/devices/test          check a device's address and login before saving it
 * - /api/cad/convert           DWG -> DXF using the free ODA File Converter, when it is installed
 * - camera events              each Dahua camera's smart events (tripwire, intrusion, plates, counting) are read from
 *                              eventManager.cgi and pushed to the app over the same live stream ("obs" events)
 *
 * Everything except the sign-in page needs a signed-in user. Users are kept in server/users.json (git-ignored)
 * with scrypt-hashed passwords; sessions are random tokens in an HttpOnly, SameSite=Strict cookie.
 *
 * Logins live in server/config.json, which is git-ignored. The app's Devices tab writes it, or copy config.example.json.
 * The proxy listens on 127.0.0.1 only and answers API calls only for pages it serves itself (no CORS, Host and Origin
 * checked), so other websites cannot read camera images or change devices.
 */
'use strict';
const http = require('http');
const crypto = require('crypto');
const dgram = require('dgram');
const net = require('net');
const os = require('os');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = process.env.VT_CONFIG ? path.resolve(process.env.VT_CONFIG) : path.join(__dirname, 'config.json');
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') console.error('config.json:', e.message); return {}; }
}
let config = loadConfig();
let selfWrite = false;
fs.watchFile(CONFIG_PATH, { interval: 2000 }, () => { if (selfWrite) { selfWrite = false; return; } config = loadConfig(); console.log('Reloaded config.json'); registerAllGo2rtc(); });
function saveConfig() { selfWrite = true; fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 }); }

const PORT = +(process.env.PORT || config.port || 8080);
const HOST = process.env.HOST || config.host || '127.0.0.1';

/* ---------------- helpers ---------------- */
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const md5 = s => crypto.createHash('md5').update(s).digest('hex');

// GET with HTTP digest (or basic) auth, as Dahua cameras require. Resolves {status, headers, body:Buffer}
function getWithAuth(url, user, pass, timeoutMs = 8000) {
  const once = headers => new Promise((resolve, reject) => {
    const req = http.get(url, { headers, timeout: timeoutMs }, r => {
      const chunks = []; r.on('data', c => chunks.push(c)); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
  return once({}).then(r => {
    if (r.status !== 401 || !user) return r;
    const h = String(r.headers['www-authenticate'] || '');
    if (/^Basic/i.test(h)) return once({ Authorization: 'Basic ' + Buffer.from(user + ':' + pass).toString('base64') });
    const p = {}; h.replace(/(\w+)="?([^",]*)"?/g, (_, k, v) => { p[k] = v; });
    const u = new URL(url), uri = u.pathname + u.search, nc = '00000001', cnonce = crypto.randomBytes(8).toString('hex');
    const ha1 = md5(`${user}:${p.realm}:${pass}`), ha2 = md5(`GET:${uri}`);
    const qop = p.qop ? p.qop.split(',')[0].trim() : '';
    const response = qop ? md5(`${ha1}:${p.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${p.nonce}:${ha2}`);
    let auth = `Digest username="${user}", realm="${p.realm}", nonce="${p.nonce}", uri="${uri}", response="${response}"`;
    if (qop) auth += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
    if (p.opaque) auth += `, opaque="${p.opaque}"`;
    if (p.algorithm) auth += `, algorithm=${p.algorithm}`;
    return once({ Authorization: auth });
  });
}

/* ---------------- Dahua ---------------- */
function dahuaBase(c) { return `http://${c.host}${c.httpPort ? ':' + c.httpPort : ''}`; }
async function dahua(res, id, what) {
  const c = (config.dahua || {})[id];
  if (!c) return send(res, 404, { error: `No Dahua camera "${id}" in server/config.json` });
  try {
    if (what === 'snapshot') {
      const r = await getWithAuth(`${dahuaBase(c)}/cgi-bin/snapshot.cgi?channel=${c.channel || 1}`, c.user, c.pass);
      if (r.status !== 200) return send(res, 502, { error: `Camera answered HTTP ${r.status}` });
      return send(res, 200, r.body, r.headers['content-type'] || 'image/jpeg');
    }
    if (what === 'info') {
      const r = await getWithAuth(`${dahuaBase(c)}/cgi-bin/magicBox.cgi?action=getSystemInfo`, c.user, c.pass);
      if (r.status !== 200) return send(res, 200, { online: false, error: `HTTP ${r.status}` });
      const info = {}; r.body.toString().split(/\r?\n/).forEach(l => { const i = l.indexOf('='); if (i > 0) info[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
      return send(res, 200, { online: true, info });
    }
    send(res, 404, { error: 'Unknown Dahua endpoint' });
  } catch (e) { send(res, 502, { online: false, error: e.message }); }
}

/* ---------------- go2rtc pass-through (live video) ---------------- */
function go2rtc(req, res, rest) {
  const base = config.go2rtc || 'http://127.0.0.1:1984';
  const target = new URL(rest, base.endsWith('/') ? base : base + '/');
  const up = http.get(target, { headers: { Accept: req.headers.accept || '*/*' } }, r => {
    const h = { ...r.headers }; delete h['access-control-allow-origin']; res.writeHead(r.statusCode, h); r.pipe(res);
  });
  up.on('error', e => send(res, 502, { error: `go2rtc not reachable at ${base}: ${e.message}` }));
  req.on('close', () => up.destroy());
}

/* ---------------- SNMP v2c GET (just enough for status polling) ---------------- */
function berLen(n) { if (n < 128) return Buffer.from([n]); if (n < 256) return Buffer.from([0x81, n]); return Buffer.from([0x82, n >> 8, n & 255]); }
const tlv = (t, v) => Buffer.concat([Buffer.from([t]), berLen(v.length), v]);
function berInt(n) { const b = []; do { b.unshift(n & 255); n >>= 8; } while (n !== 0 && n !== -1); if (b[0] & 0x80 && n === 0) b.unshift(0); return tlv(0x02, Buffer.from(b)); }
function berOid(oid) {
  const a = oid.replace(/^\./, '').split('.').map(Number), out = [40 * a[0] + a[1]];
  for (const n of a.slice(2)) { const s = []; let v = n; do { s.unshift(v & 127); v = Math.floor(v / 128); } while (v > 0); for (let i = 0; i < s.length - 1; i++) s[i] |= 128; out.push(...s); }
  return tlv(0x06, Buffer.from(out));
}
function parseTlv(buf, off) {
  const t = buf[off]; let l = buf[off + 1], h = 2;
  if (l & 0x80) { const n = l & 127; l = 0; for (let i = 0; i < n; i++) l = l * 256 + buf[off + 2 + i]; h = 2 + n; }
  return { t, v: buf.subarray(off + h, off + h + l), end: off + h + l };
}
function children(v) { const out = []; let o = 0; while (o < v.length) { const x = parseTlv(v, o); out.push(x); o = x.end; } return out; }
function decodeOid(v) { const a = [Math.floor(v[0] / 40), v[0] % 40]; let n = 0; for (let i = 1; i < v.length; i++) { n = n * 128 + (v[i] & 127); if (!(v[i] & 128)) { a.push(n); n = 0; } } return a.join('.'); }
function decodeVal(x) {
  if (x.t === 0x02) { let n = 0; for (const b of x.v) n = n * 256 + b; return x.v[0] & 0x80 ? n - 2 ** (8 * x.v.length) : n; }   // signed, e.g. dBm
  if (x.t === 0x04) return x.v.toString();
  if (x.t === 0x41 || x.t === 0x42 || x.t === 0x43) { let n = 0; for (const b of x.v) n = n * 256 + b; return n; }
  if (x.t === 0x46) { let n = 0n; for (const b of x.v) n = n * 256n + BigInt(b); return n; }
  return null; // NULL, noSuchObject, noSuchInstance, endOfMibView
}
function snmpGet(host, community, oids, { port = 161, timeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomInt(1, 2 ** 30);
    const vbs = tlv(0x30, Buffer.concat(oids.map(o => tlv(0x30, Buffer.concat([berOid(o), Buffer.from([0x05, 0x00])])))));
    const pdu = tlv(0xa0, Buffer.concat([berInt(id), berInt(0), berInt(0), vbs]));
    const msg = tlv(0x30, Buffer.concat([berInt(1), tlv(0x04, Buffer.from(community)), pdu]));
    const sock = dgram.createSocket('udp4');
    const timer = setTimeout(() => { sock.close(); reject(new Error('No SNMP response (check host, community and that SNMP is enabled on the radio)')); }, timeoutMs);
    sock.on('message', m => {
      try {
        const top = children(parseTlv(m, 0).v), p = children(top[2].v);
        if (decodeVal(p[0]) !== id) return;
        clearTimeout(timer); sock.close();
        const out = {}; for (const vb of children(p[3].v)) { const [o, v] = children(vb.v); out[decodeOid(o.v)] = decodeVal(v); }
        resolve(out);
      } catch (e) { clearTimeout(timer); sock.close(); reject(e); }
    });
    sock.on('error', e => { clearTimeout(timer); sock.close(); reject(e); });
    sock.send(msg, port, host);
  });
}
/* ---------------- Mimosa ---------------- */
const prev = {};
async function mimosa(res, id) {
  const c = (config.mimosa || {})[id];
  if (!c) return send(res, 404, { online: false, error: `No Mimosa radio "${id}" in server/config.json` });
  const ifx = c.ifIndex || 1;
  const O = { up: '1.3.6.1.2.1.1.3.0', oper: `1.3.6.1.2.1.2.2.1.8.${ifx}`, rx: `1.3.6.1.2.1.31.1.1.1.6.${ifx}`, tx: `1.3.6.1.2.1.31.1.1.1.10.${ifx}` };
  if (c.signalOid) O.sig = c.signalOid; if (c.snrOid) O.snr = c.snrOid; if (c.peersOid) O.peers = c.peersOid;
  try {
    const r = await snmpGet(c.host, c.community || 'public', Object.values(O), { port: c.snmpPort || 161 });
    const g = k => O[k] ? r[O[k].replace(/^\./, '')] : undefined;
    const now = Date.now(), rx = g('rx'), tx = g('tx'); let mbps = null;
    if (typeof rx === 'bigint' && typeof tx === 'bigint') {
      const p = prev[id]; prev[id] = { rx, tx, now };
      if (p && now > p.now) mbps = Number((rx - p.rx) + (tx - p.tx)) * 8 / ((now - p.now) / 1000) / 1e6;
    }
    const scale = (v, k) => v == null ? null : +v / (c[k] || 1);
    send(res, 200, {
      online: g('oper') == null ? true : g('oper') === 1,
      uptime_s: g('up') != null ? g('up') / 100 : null,
      signal_dbm: scale(g('sig'), 'signalDivisor'), snr_db: scale(g('snr'), 'snrDivisor'),
      clients: g('peers') ?? null, throughput_mbps: mbps != null && mbps >= 0 ? +mbps.toFixed(1) : null,
    });
  } catch (e) { send(res, 200, { online: false, error: e.message }); }
}

/* ---------------- device management (called by the app's Devices tab) ---------------- */
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const HOST_RE = /^[a-z0-9.\-:\[\]]{1,253}$/i;
function readBody(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
const strip = o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'pass' && k !== 'community').concat([['hasPass', !!(o.pass || o.community)]]));
function listDevices() {
  const out = {}; for (const t of ['dahua', 'mimosa']) out[t] = Object.fromEntries(Object.entries(config[t] || {}).map(([id, c]) => [id, strip(c)]));
  return out;
}
const clean = (v, max = 200) => v == null ? undefined : String(v).slice(0, max);
const int = (v, lo, hi) => v == null || v === '' ? undefined : Math.min(hi, Math.max(lo, Math.round(+v) || lo));
async function upsertDevice(req, res) {
  let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
  const type = b.type, id = String(b.id || '');
  if (!['dahua', 'mimosa'].includes(type)) return send(res, 400, { error: 'type must be dahua or mimosa' });
  if (!ID_RE.test(id)) return send(res, 400, { error: 'ID: letters, digits, - and _ only' });
  if (!HOST_RE.test(String(b.host || ''))) return send(res, 400, { error: 'Enter the device IP address or host name' });
  const old = (config[type] || {})[id] || {};
  let d;
  if (type === 'dahua') d = { host: b.host, httpPort: int(b.httpPort, 1, 65535), rtspPort: int(b.rtspPort, 1, 65535), user: clean(b.user, 64), pass: b.pass ? clean(b.pass, 128) : old.pass, channel: int(b.channel, 1, 64) || 1, live: !!b.live, subtype: int(b.subtype, 0, 2) ?? 1 };
  else d = { host: b.host, snmpPort: int(b.snmpPort, 1, 65535), community: b.community ? clean(b.community, 64) : old.community || 'public', ifIndex: int(b.ifIndex, 1, 9999) || 1, signalOid: clean(b.signalOid, 120) || '', signalDivisor: +b.signalDivisor || 1, snrOid: clean(b.snrOid, 120) || '', snrDivisor: +b.snrDivisor || 1, peersOid: clean(b.peersOid, 120) || '' };
  for (const k of ['signalOid', 'snrOid', 'peersOid']) if (d[k] && !/^\.?\d+(\.\d+)+$/.test(d[k])) return send(res, 400, { error: `${k} must be a numeric OID such as 1.3.6.1.4.1...` });
  Object.keys(d).forEach(k => d[k] === undefined && delete d[k]);
  config[type] = { ...(config[type] || {}), [id]: d };
  try { saveConfig(); } catch (e) { return send(res, 500, { error: 'Could not write config.json: ' + e.message }); }
  let go2rtcNote = null;
  if (type === 'dahua' && d.live) go2rtcNote = await registerGo2rtc(id, d);
  if (type === 'dahua') { d.events = b.events !== false; syncEventChannels(); }
  checkOne(type, id);
  send(res, 200, { ok: true, id, go2rtc: go2rtcNote });
}
function deleteDevice(res, type, id) {
  if (!config[type] || !config[type][id]) return send(res, 404, { error: 'No such device' });
  delete config[type][id]; delete prev[id]; delete health[type + ':' + id]; pushSse('removed', { key: type + ':' + id });
  try { saveConfig(); } catch (e) { return send(res, 500, { error: e.message }); }
  send(res, 200, { ok: true });
}
// Tell go2rtc about a Dahua camera's RTSP stream so the app can play it live (stream name = device ID)
function registerGo2rtc(id, c) {
  const base = config.go2rtc || 'http://127.0.0.1:1984';
  const rtsp = `rtsp://${encodeURIComponent(c.user || '')}:${encodeURIComponent(c.pass || '')}@${c.host}:${c.rtspPort || 554}/cam/realmonitor?channel=${c.channel || 1}&subtype=${c.subtype ?? 1}`;
  return new Promise(resolve => {
    const u = new URL('api/streams', base.endsWith('/') ? base : base + '/'); u.searchParams.set('name', id); u.searchParams.set('src', rtsp);
    const r = http.request(u, { method: 'PUT', timeout: 3000 }, x => { x.resume(); resolve(x.statusCode < 300 ? 'registered' : `go2rtc answered HTTP ${x.statusCode}`); });
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', e => resolve(`go2rtc not reachable (${e.message}); start go2rtc for live video`)); r.end();
  });
}
function registerAllGo2rtc() { for (const [id, c] of Object.entries(config.dahua || {})) if (c.live) registerGo2rtc(id, c).then(m => console.log(`go2rtc ${id}: ${m}`)); }

/* ---------------- sign-in: users, sessions, first-run setup ---------------- */
const USERS_PATH = process.env.VT_USERS ? path.resolve(process.env.VT_USERS) : path.join(__dirname, 'users.json');
const SESSION_HOURS = 12;
function loadUsers() { try { return JSON.parse(fs.readFileSync(USERS_PATH, 'utf8')).users || {}; } catch (e) { return {}; } }
let users = loadUsers();
function saveUsers() { fs.writeFileSync(USERS_PATH, JSON.stringify({ users }, null, 2) + '\n', { mode: 0o600 }); }
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex') });
function checkPw(u, pw) {
  const h = Buffer.from(hashPw(pw, u.salt).hash, 'hex'), want = Buffer.from(u.hash, 'hex');
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}
const USER_RE = /^[a-z0-9._-]{3,32}$/i;
const pwProblem = pw => typeof pw !== 'string' || pw.length < 8 ? 'Password must be at least 8 characters' : pw.length > 128 ? 'Password is too long' : null;
const sessions = new Map();   // token -> { user, exp }
function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
function currentUser(req) {
  const t = cookies(req).vt_session; const s = t && sessions.get(t);
  if (!s || s.exp < Date.now() || !users[s.user]) { if (t) sessions.delete(t); return null; }
  s.exp = Date.now() + SESSION_HOURS * 3600e3; return { name: s.user, role: users[s.user].role, token: t };
}
const sessionCookie = (t, maxAge) => `vt_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
const failures = new Map();   // ip -> { n, until }
function throttled(ip) { const f = failures.get(ip); return f && f.until > Date.now(); }
function failed(ip) { const f = failures.get(ip) || { n: 0, until: 0 }; f.n++; if (f.n >= 5) { f.until = Date.now() + 5 * 60e3; f.n = 0; } failures.set(ip, f); }
function startSession(res, name) {
  const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, { user: name, exp: Date.now() + SESSION_HOURS * 3600e3 });
  res.setHeader('Set-Cookie', sessionCookie(t, SESSION_HOURS * 3600));
}
async function auth(req, res, route, me) {
  const ip = req.socket.remoteAddress;
  if (route === 'state' && req.method === 'GET') return send(res, 200, { setup: !Object.keys(users).length, user: me ? { name: me.name, role: me.role } : null });
  if (route === 'setup' && req.method === 'POST') {
    if (Object.keys(users).length) return send(res, 409, { error: 'Already set up. Sign in instead.' });
    let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    if (!USER_RE.test(b.user || '')) return send(res, 400, { error: 'User name: 3 to 32 letters, digits, dot, dash or underscore' });
    const pe = pwProblem(b.pass); if (pe) return send(res, 400, { error: pe });
    users[b.user] = { ...hashPw(b.pass), role: 'admin', created: new Date().toISOString() }; saveUsers();
    startSession(res, b.user); return send(res, 200, { ok: true });
  }
  if (route === 'login' && req.method === 'POST') {
    if (throttled(ip)) return send(res, 429, { error: 'Too many attempts. Wait 5 minutes and try again.' });
    let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    const u = users[b.user];
    if (!u || typeof b.pass !== 'string' || !checkPw(u, b.pass)) { failed(ip); return send(res, 401, { error: 'Wrong user name or password' }); }
    failures.delete(ip); startSession(res, b.user); return send(res, 200, { ok: true });
  }
  if (!me) return send(res, 401, { error: 'Sign in first' });
  if (route === 'logout' && req.method === 'POST') { sessions.delete(me.token); res.setHeader('Set-Cookie', sessionCookie('', 0)); return send(res, 200, { ok: true }); }
  if (route === 'me' && req.method === 'GET') return send(res, 200, { name: me.name, role: me.role });
  if (route === 'password' && req.method === 'POST') {
    let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    if (!checkPw(users[me.name], String(b.current || ''))) return send(res, 401, { error: 'Current password is wrong' });
    const pe = pwProblem(b.next); if (pe) return send(res, 400, { error: pe });
    Object.assign(users[me.name], hashPw(b.next)); saveUsers();
    for (const [t, s] of sessions) if (s.user === me.name && t !== me.token) sessions.delete(t);
    return send(res, 200, { ok: true });
  }
  if (me.role !== 'admin') return send(res, 403, { error: 'Admins only' });
  if (route === 'users' && req.method === 'GET') return send(res, 200, Object.entries(users).map(([name, u]) => ({ name, role: u.role, created: u.created })));
  if (route === 'users' && req.method === 'POST') {
    let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    if (!USER_RE.test(b.user || '')) return send(res, 400, { error: 'User name: 3 to 32 letters, digits, dot, dash or underscore' });
    if (users[b.user]) return send(res, 409, { error: 'That user already exists' });
    const pe = pwProblem(b.pass); if (pe) return send(res, 400, { error: pe });
    users[b.user] = { ...hashPw(b.pass), role: b.role === 'admin' ? 'admin' : 'operator', created: new Date().toISOString() }; saveUsers();
    return send(res, 200, { ok: true });
  }
  let m;
  if ((m = route.match(/^users\/([^/]+)$/)) && req.method === 'DELETE') {
    const name = decodeURIComponent(m[1]);
    if (!users[name]) return send(res, 404, { error: 'No such user' });
    if (name === me.name) return send(res, 400, { error: 'You cannot remove yourself' });
    delete users[name]; saveUsers(); for (const [t, s] of sessions) if (s.user === name) sessions.delete(t);
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Unknown auth endpoint' });
}

/* ---------------- device health: checked on a timer, pushed to the app over Server-Sent Events ---------------- */
const health = {};            // "dahua:id" -> { state, latency, lastSeen, lastCheck, since, detail }
const events = [];            // newest first, up to 300
const streams = new Set();
const SLOW_MS = 1500;
function tcpCheck(host, port, timeoutMs = 3000) {
  return new Promise(resolve => {
    const t0 = Date.now(), sock = net.connect({ host, port });
    const done = (ok, err) => { sock.destroy(); resolve({ ok, ms: Date.now() - t0, err }); };
    sock.setTimeout(timeoutMs, () => done(false, 'no answer in ' + timeoutMs / 1000 + ' s'));
    sock.once('connect', () => done(true)); sock.once('error', e => done(false, e.code || e.message));
  });
}
async function checkDahua(c) {
  const port = c.httpPort || 80, tcp = await tcpCheck(c.host, port);
  if (!tcp.ok) return { state: 'offline', latency: null, detail: `Not reachable at ${c.host}:${port} (${tcp.err})` };
  try {
    const t0 = Date.now(), r = await getWithAuth(`${dahuaBase(c)}/cgi-bin/magicBox.cgi?action=getDeviceType`, c.user, c.pass, 5000), ms = Date.now() - t0;
    if (r.status === 401) return { state: 'degraded', latency: tcp.ms, detail: 'Reachable, but the login was refused. Check the user name and password.' };
    if (r.status !== 200) return { state: 'degraded', latency: tcp.ms, detail: `Reachable, but the camera answered HTTP ${r.status}` };
    const type = (r.body.toString().match(/type=(.*)/) || [])[1];
    return { state: ms > SLOW_MS ? 'degraded' : 'online', latency: ms, detail: (type ? type.trim() + ' · ' : '') + (ms > SLOW_MS ? `slow response (${ms} ms)` : 'login OK'), model: type && type.trim() };
  } catch (e) { return { state: 'degraded', latency: tcp.ms, detail: 'Reachable, but the web API did not answer: ' + e.message }; }
}
async function checkMimosa(c) {
  const t0 = Date.now();
  try {
    const r = await snmpGet(c.host, c.community || 'public', ['1.3.6.1.2.1.1.3.0', '1.3.6.1.2.1.1.5.0'], { port: c.snmpPort || 161 });
    const ms = Date.now() - t0, up = r['1.3.6.1.2.1.1.3.0'], name = r['1.3.6.1.2.1.1.5.0'];
    return { state: ms > SLOW_MS ? 'degraded' : 'online', latency: ms, detail: (name ? name + ' · ' : '') + (up != null ? `up ${(up / 8640000).toFixed(1)} days` : 'SNMP OK') + (ms > SLOW_MS ? ` · slow (${ms} ms)` : '') };
  } catch (e) {
    const web = await tcpCheck(c.host, 443, 2000);
    if (web.ok) return { state: 'degraded', latency: web.ms, detail: 'Radio reachable, but SNMP does not answer. Enable SNMP and check the community.' };
    return { state: 'offline', latency: null, detail: `No answer from ${c.host} (SNMP and web)` };
  }
}
function pushSse(ev, data) { const msg = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; for (const res of streams) res.write(msg); }
function setHealth(key, r) {
  const now = Date.now(), old = health[key], h = { ...r, lastCheck: now, lastSeen: r.state === 'offline' ? (old && old.lastSeen) || null : now, since: old && old.state === r.state ? old.since : now };
  health[key] = h;
  if (!old || old.state !== h.state) {
    const [type, id] = key.split(':'), e = { t: now, key, type, id, from: old ? old.state : 'new', to: h.state, detail: h.detail };
    events.unshift(e); if (events.length > 300) events.length = 300;
    console.log(`${new Date(now).toLocaleTimeString()} ${key}: ${e.from} -> ${e.to} (${h.detail})`);
    pushSse('event', e);
  }
  pushSse('health', { key, ...h });
}
let checking = false;
async function checkAll() {
  if (checking) return; checking = true;
  try {
    const jobs = [];
    for (const [id, c] of Object.entries(config.dahua || {})) jobs.push(checkDahua(c).then(r => setHealth('dahua:' + id, r)));
    for (const [id, c] of Object.entries(config.mimosa || {})) jobs.push(checkMimosa(c).then(r => setHealth('mimosa:' + id, r)));
    for (const k of Object.keys(health)) { const [t, id] = k.split(':'); if (!(config[t] || {})[id]) { delete health[k]; pushSse('removed', { key: k }); } }
    await Promise.all(jobs);
  } finally { checking = false; }
}
function checkOne(type, id) { const c = (config[type] || {})[id]; if (c) (type === 'dahua' ? checkDahua : checkMimosa)(c).then(r => setHealth(type + ':' + id, r)); }
setInterval(checkAll, Math.max(5, +config.healthEvery || 15) * 1000);
setTimeout(checkAll, 1000);
function healthStream(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(`retry: 3000\nevent: snapshot\ndata: ${JSON.stringify({ health, events: events.slice(0, 100), every: Math.max(5, +config.healthEvery || 15), obs: recentObs.slice(0, 100), evstate: evStates() })}\n\n`);
  streams.add(res);
  const ka = setInterval(() => res.write(': keep-alive\n\n'), 20000);
  req.on('close', () => { clearInterval(ka); streams.delete(res); });
}
// One-off check of form values before a device is saved (blank password = keep the saved one)
async function testDevice(req, res) {
  let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
  if (!HOST_RE.test(String(b.host || ''))) return send(res, 400, { error: 'Enter the device IP address or host name' });
  const old = ((config[b.type] || {})[b.id]) || {};
  if (b.type === 'dahua') return send(res, 200, await checkDahua({ host: b.host, httpPort: int(b.httpPort, 1, 65535), user: clean(b.user, 64), pass: b.pass || old.pass }));
  if (b.type === 'mimosa') return send(res, 200, await checkMimosa({ host: b.host, snmpPort: int(b.snmpPort, 1, 65535), community: b.community || old.community || 'public' }));
  send(res, 400, { error: 'type must be dahua or mimosa' });
}

/* ---------------- DWG -> DXF through the ODA File Converter ---------------- */
function findOda() {
  if (config.odaConverter && fs.existsSync(config.odaConverter)) return config.odaConverter;
  const roots = ['C:\\Program Files\\ODA', 'C:\\Program Files (x86)\\ODA'];
  for (const r of roots) { try { for (const d of fs.readdirSync(r).sort().reverse()) { const f = path.join(r, d, 'ODAFileConverter.exe'); if (fs.existsSync(f)) return f; } } catch (e) {} }
  for (const f of ['/usr/bin/ODAFileConverter', '/usr/local/bin/ODAFileConverter', '/Applications/ODAFileConverter.app/Contents/MacOS/ODAFileConverter']) if (fs.existsSync(f)) return f;
  return null;
}
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('File too large (limit ' + (max >> 20) + ' MB)')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
  });
}
async function convertDwg(req, res) {
  const exe = findOda();
  if (!exe) return send(res, 501, { error: 'Converting DWG needs the free ODA File Converter (opendesign.com, "ODA File Converter"). Install it and try again, or save the drawing as DXF in AutoCAD (Save As > DXF).' });
  let buf; try { buf = await readRaw(req, 150 * 1024 * 1024); } catch (e) { return send(res, 413, { error: e.message }); }
  if (buf.subarray(0, 4).toString() !== 'AC10') return send(res, 400, { error: 'That file is not a DWG drawing' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaitwin-dwg-')), inDir = path.join(tmp, 'in'), outDir = path.join(tmp, 'out');
  fs.mkdirSync(inDir); fs.mkdirSync(outDir); fs.writeFileSync(path.join(inDir, 'drawing.dwg'), buf);
  const cleanup = () => fs.rm(tmp, { recursive: true, force: true }, () => {});
  // ODAFileConverter <input folder> <output folder> <version> <DXF|DWG> <recurse 0|1> <audit 0|1> [filter]
  execFile(exe, [inDir, outDir, 'ACAD2018', 'DXF', '0', '1', '*.DWG'], { timeout: 180000, windowsHide: true }, err => {
    const out = path.join(outDir, 'drawing.dxf');
    if (!fs.existsSync(out)) { cleanup(); return send(res, 500, { error: 'The converter did not produce a DXF' + (err ? ': ' + err.message : '') }); }
    const text = fs.readFileSync(out); cleanup(); send(res, 200, text, 'text/plain; charset=utf-8');
  });
}

/* ---------------- Dahua smart events (IVS / ANPR / counting) -> live observations ---------------- */
// Opens GET with digest auth and keeps the response streaming (the event channel never ends)
function openStream(url, user, pass, onRes, onErr) {
  const go = headers => { const req = http.get(url, { headers }, r => onRes(r, req)); req.on('error', onErr); return req; };
  const first = http.get(url, r => {
    if (r.statusCode !== 401 || !user) { onRes(r, first); return; }
    r.resume();
    const h = String(r.headers['www-authenticate'] || ''), p = {}; h.replace(/(\w+)="?([^",]*)"?/g, (_, k, v) => { p[k] = v; });
    if (/^Basic/i.test(h)) { go({ Authorization: 'Basic ' + Buffer.from(user + ':' + pass).toString('base64') }); return; }
    const u = new URL(url), uri = u.pathname + u.search, nc = '00000001', cnonce = crypto.randomBytes(8).toString('hex');
    const ha1 = md5(`${user}:${p.realm}:${pass}`), ha2 = md5(`GET:${uri}`), qop = p.qop ? p.qop.split(',')[0].trim() : '';
    const response = qop ? md5(`${ha1}:${p.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${p.nonce}:${ha2}`);
    let auth = `Digest username="${user}", realm="${p.realm}", nonce="${p.nonce}", uri="${uri}", response="${response}"`;
    if (qop) auth += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`; if (p.opaque) auth += `, opaque="${p.opaque}"`;
    go({ Authorization: auth });
  });
  first.on('error', onErr);
  return first;
}
const OBJ_TYPE = t => /vehicle|car|truck|bus|motor|nonmotor/i.test(t || '') ? 'vehicle' : /human|person|people|face/i.test(t || '') ? 'person' : /ship|boat|vessel/i.test(t || '') ? 'vessel' : t ? 'other' : null;
// Turn one Dahua event block into an observation the app can place on the map
function parseDahuaEvent(text) {
  const m = text.match(/Code=([^;\r\n]+);action=([^;\r\n]+);index=(\d+)(?:;data=([\s\S]*))?/); if (!m) return null;
  const [, code, action, index] = m; let data = {};
  if (m[4]) { const j = m[4].trim(); const end = j.lastIndexOf('}'); try { data = JSON.parse(end > 0 ? j.slice(0, end + 1) : j); } catch (e) { data = {}; } }
  if (code === 'HeartBeat' || code === 'NewFile' || code === 'TimeChange' || code === 'NTPAdjustTime') return null;
  const obj = data.Object || (data.Objects && data.Objects[0]) || {}, car = data.TrafficCar || {};
  const box = obj.BoundingBox || (data.Vehicle && data.Vehicle.BoundingBox) || null;
  let type = OBJ_TYPE(obj.ObjectType || (car.PlateNumber ? 'Vehicle' : '') || data.Type);
  if (!type && /Traffic|Vehicle|Parking|ANPR/i.test(code)) type = 'vehicle';
  if (!type && /Human|Face|NumberStat|People|Crowd/i.test(code)) type = 'person';
  if (!type && /VideoMotion|CrossLine|CrossRegion|Intrusion|Tripwire/i.test(code)) type = 'other';
  return { code, action, index: +index, type, dir: data.Direction || data.EnterOrLeave || null, plate: car.PlateNumber || (data.Plate && data.Plate.Text) || null,
    rule: data.Name || data.RuleName || null, box: Array.isArray(box) && box.length === 4 ? box.map(Number) : null,
    count: data.Number != null ? +data.Number : data.EnteredSubtotal ? { in: +data.EnteredSubtotal.Total || 0, out: +((data.ExitedSubtotal || {}).Total) || 0 } : null };
}
const eventChans = {};   // dahua id -> { req, state, since, last, n, err }
const recentObs = [];
function pushObs(key, ob) { const o = { key, t: Date.now(), ...ob }; recentObs.unshift(o); if (recentObs.length > 200) recentObs.length = 200; pushSse('obs', o); }
function startEvents(id, c) {
  const ch = eventChans[id] || (eventChans[id] = { n: 0 }); ch.cfg = JSON.stringify(c); ch.state = 'connecting'; ch.err = null;
  const url = `${dahuaBase(c)}/cgi-bin/eventManager.cgi?action=attach&codes=%5BAll%5D&heartbeat=5`;
  const retry = why => { if (ch.stopped) return; ch.state = 'retrying'; ch.err = why; pushSse('evstate', { key: 'dahua:' + id, state: ch.state, err: why }); clearTimeout(ch.timer); ch.timer = setTimeout(() => startEvents(id, c), 15000); };
  ch.req = openStream(url, c.user, c.pass, (res, req) => {
    ch.req = req;
    if (res.statusCode !== 200) { res.resume(); return retry(`camera answered HTTP ${res.statusCode}${res.statusCode === 401 ? ' (login refused)' : res.statusCode === 404 ? ' (event API not supported)' : ''}`); }
    ch.state = 'connected'; ch.since = Date.now(); pushSse('evstate', { key: 'dahua:' + id, state: 'connected' });
    // multipart/x-mixed-replace: each part has a Content-Length header and a body "Code=...;action=...;index=...;data={...}"
    let buf = Buffer.alloc(0);
    res.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]); ch.last = Date.now();
      for (;;) {
        const he = buf.indexOf('\r\n\r\n'); if (he < 0) break;
        const head = buf.subarray(0, he).toString(), m = head.match(/Content-Length:\s*(\d+)/i);
        if (!m) { const t = head.slice(head.indexOf('Code=')); if (head.includes('Code=')) { const ob = parseDahuaEvent(t); if (ob) { ch.n++; pushObs('dahua:' + id, ob); } } buf = buf.subarray(he + 4); continue; }
        const len = +m[1]; if (buf.length < he + 4 + len) break;
        const body = buf.subarray(he + 4, he + 4 + len).toString(); buf = buf.subarray(he + 4 + len);
        for (const blk of body.split(/\r?\n(?=Code=)/)) { const ob = parseDahuaEvent(blk); if (ob) { ch.n++; pushObs('dahua:' + id, ob); } }
      }
      if (buf.length > 1e6) buf = buf.subarray(buf.length - 1e5);
    });
    res.on('end', () => retry('event stream closed'));
    res.on('error', e => retry(e.message));
  }, e => retry(e.message));
}
function syncEventChannels() {
  for (const [id, c] of Object.entries(config.dahua || {})) {
    const ch = eventChans[id];
    if (c.events === false) { if (ch) { ch.stopped = true; clearTimeout(ch.timer); try { ch.req && ch.req.destroy(); } catch (e) {} delete eventChans[id]; } continue; }
    if (!ch || ch.cfg !== JSON.stringify(c)) { if (ch) { clearTimeout(ch.timer); try { ch.req && ch.req.destroy(); } catch (e) {} } startEvents(id, c); }
  }
  for (const id of Object.keys(eventChans)) if (!(config.dahua || {})[id]) { const ch = eventChans[id]; ch.stopped = true; clearTimeout(ch.timer); try { ch.req && ch.req.destroy(); } catch (e) {} delete eventChans[id]; }
}
setInterval(syncEventChannels, 10000); setTimeout(syncEventChannels, 1500);
const evStates = () => Object.fromEntries(Object.entries(eventChans).map(([id, ch]) => ['dahua:' + id, { state: ch.state, since: ch.since || null, last: ch.last || null, n: ch.n, err: ch.err }]));

/* ---------------- static files ---------------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
function serveStatic(req, res, pathname) {
  const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname).replace(/^\/+/, '');
  const file = path.resolve(ROOT, rel);
  // never serve the proxy folder (it holds the logins), dotfiles, or anything outside the repo
  if (!file.startsWith(ROOT + path.sep) || rel.split(/[\\/]/).some(s => s.startsWith('.')) || /^server([\\/]|$)/.test(rel)) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(file, (err, data) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream'));
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  // Only pages served from this proxy may use the API: blocks other websites and DNS-rebinding tricks
  if (u.pathname.startsWith('/api/')) {
    const host = req.headers.host || '';
    const okHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) || (HOST !== '127.0.0.1' && host.split(':')[0] === HOST);
    let okOrigin = true; if (req.headers.origin) { try { okOrigin = new URL(req.headers.origin).host === host; } catch (e) { okOrigin = false; } }
    if (!okHost || !okOrigin) return send(res, 403, { error: 'Forbidden' });
  }
  const me = currentUser(req);
  if (u.pathname.startsWith('/api/auth/')) {
    if (req.method === 'POST' && !/^application\/json/.test(req.headers['content-type'] || '') && !u.pathname.endsWith('/logout')) return send(res, 415, { error: 'JSON only' });
    return auth(req, res, u.pathname.slice('/api/auth/'.length), me);
  }
  if (u.pathname === '/login' || u.pathname === '/login.html') return serveStatic(req, res, '/login.html');
  if (!me) {
    if (u.pathname.startsWith('/api/')) return send(res, 401, { error: 'Sign in first' });
    res.writeHead(302, { Location: '/login', 'Cache-Control': 'no-store' }); return res.end();
  }
  let m;
  if (u.pathname === '/api/health/stream') return healthStream(req, res);
  if (u.pathname === '/api/health/devices') return send(res, 200, { health, events: events.slice(0, 100) });
  if (u.pathname === '/api/devices' && req.method === 'GET') return send(res, 200, listDevices());
  if (u.pathname.startsWith('/api/devices') && req.method !== 'GET' && me.role !== 'admin') return send(res, 403, { error: 'Only admins can add or remove devices' });
  if (u.pathname === '/api/devices/test' && req.method === 'POST') return testDevice(req, res);
  if (u.pathname === '/api/cad/convert' && req.method === 'POST') return convertDwg(req, res);
  if (u.pathname === '/api/obs/test' && req.method === 'POST') {
    if (me.role !== 'admin') return send(res, 403, { error: 'Admins only' });
    return readBody(req).then(b => {
      const key = String(b.key || ''); if (!/^(dahua):[\w-]+$/.test(key)) return send(res, 400, { error: 'Unknown camera' });
      const kinds = [{ code: 'CrossLineDetection', type: 'vehicle', dir: 'LeftToRight', plate: 'PEN' + (1000 + Math.floor(Math.random() * 9000)) }, { code: 'CrossRegionDetection', type: 'person' }, { code: 'CrossLineDetection', type: 'vehicle', dir: 'RightToLeft' }];
      const k = kinds[Math.floor(Math.random() * kinds.length)], x = 1500 + Math.random() * 5000, y = 3500 + Math.random() * 4000;
      pushObs(key, { ...k, action: 'Pulse', index: 0, rule: 'Test event', test: true, box: [x - 400, y - 600, x + 400, y] });
      send(res, 200, { ok: true });
    }, e => send(res, 400, { error: e.message }));
  }
  if (u.pathname === '/api/devices' && req.method === 'POST') {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only' });
    return upsertDevice(req, res);
  }
  if ((m = u.pathname.match(/^\/api\/devices\/(dahua|mimosa)\/([^/]+)$/)) && req.method === 'DELETE') return deleteDevice(res, m[1], decodeURIComponent(m[2]));
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  if ((m = u.pathname.match(/^\/api\/dahua\/([^/]+)\/(snapshot|info)$/))) return dahua(res, decodeURIComponent(m[1]), m[2]);
  if ((m = u.pathname.match(/^\/api\/mimosa\/([^/]+)\/status$/))) return mimosa(res, decodeURIComponent(m[1]));
  if (u.pathname.startsWith('/api/go2rtc/')) return go2rtc(req, res, u.pathname.slice('/api/go2rtc/'.length) + u.search);
  if (u.pathname === '/api/health') return send(res, 200, { ok: true, dahua: Object.keys(config.dahua || {}), mimosa: Object.keys(config.mimosa || {}), go2rtc: config.go2rtc || 'http://127.0.0.1:1984' });
  serveStatic(req, res, u.pathname);
}).listen(PORT, HOST, () => { setTimeout(registerAllGo2rtc, 500); console.log(`VAI-TWIN running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}  (config: ${fs.existsSync(CONFIG_PATH) ? 'server/config.json' : 'none yet: add devices in the app or copy server/config.example.json'})`); });
