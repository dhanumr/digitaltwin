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
 * Logins live in server/config.json, which is git-ignored. Copy config.example.json to start.
 * The proxy listens on 127.0.0.1 only, so the logins are never exposed on the network.
 */
'use strict';
const http = require('http');
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') console.error('config.json:', e.message); return {}; }
}
let config = loadConfig();
fs.watchFile(CONFIG_PATH, { interval: 2000 }, () => { config = loadConfig(); console.log('Reloaded config.json'); });

const PORT = +(process.env.PORT || config.port || 8080);
const HOST = process.env.HOST || config.host || '127.0.0.1';

/* ---------------- helpers ---------------- */
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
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
    const h = { ...r.headers, 'access-control-allow-origin': '*' }; res.writeHead(r.statusCode, h); r.pipe(res);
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
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }); return res.end(); }
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  let m;
  if ((m = u.pathname.match(/^\/api\/dahua\/([^/]+)\/(snapshot|info)$/))) return dahua(res, decodeURIComponent(m[1]), m[2]);
  if ((m = u.pathname.match(/^\/api\/mimosa\/([^/]+)\/status$/))) return mimosa(res, decodeURIComponent(m[1]));
  if (u.pathname.startsWith('/api/go2rtc/')) return go2rtc(req, res, u.pathname.slice('/api/go2rtc/'.length) + u.search);
  if (u.pathname === '/api/health') return send(res, 200, { ok: true, dahua: Object.keys(config.dahua || {}), mimosa: Object.keys(config.mimosa || {}), go2rtc: config.go2rtc || 'http://127.0.0.1:1984' });
  serveStatic(req, res, u.pathname);
}).listen(PORT, HOST, () => console.log(`VAI-TWIN running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}  (config: ${fs.existsSync(CONFIG_PATH) ? 'server/config.json' : 'none yet, copy server/config.example.json'})`));
