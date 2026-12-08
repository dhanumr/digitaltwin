/* HTTP helpers: JSON replies, request bodies and digest-auth GET for Dahua cameras */
import crypto from 'node:crypto';
import http from 'node:http';

/* ---------------- helpers ---------------- */
export function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
export const md5 = s => crypto.createHash('md5').update(s).digest('hex');

// GET with HTTP digest (or basic) auth, as Dahua cameras require. Resolves {status, headers, body:Buffer}
export function getWithAuth(url, user, pass, timeoutMs = 8000) {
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
export function readBody(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
export function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('File too large (limit ' + (max >> 20) + ' MB)')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
  });
}
