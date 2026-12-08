/* Sign-in: users, sessions, first-run setup */
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { SERVER_DIR } from './config.mjs';
import { readBody, send } from './http-utils.mjs';

/* ---------------- sign-in: users, sessions, first-run setup ---------------- */
export const USERS_PATH = process.env.VT_USERS ? path.resolve(process.env.VT_USERS) : path.join(SERVER_DIR, 'users.json');
export const SESSION_HOURS = 12;
export function loadUsers() { try { return JSON.parse(fs.readFileSync(USERS_PATH, 'utf8')).users || {}; } catch (e) { return {}; } }
export let users = loadUsers();
export function saveUsers() { fs.writeFileSync(USERS_PATH, JSON.stringify({ users }, null, 2) + '\n', { mode: 0o600 }); }
export const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex') });
export function checkPw(u, pw) {
  const h = Buffer.from(hashPw(pw, u.salt).hash, 'hex'), want = Buffer.from(u.hash, 'hex');
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}
export const USER_RE = /^[a-z0-9._-]{3,32}$/i;
export const pwProblem = pw => typeof pw !== 'string' || pw.length < 8 ? 'Password must be at least 8 characters' : pw.length > 128 ? 'Password is too long' : null;
export const sessions = new Map();
export function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
export function currentUser(req) {
  const t = cookies(req).vt_session; const s = t && sessions.get(t);
  if (!s || s.exp < Date.now() || !users[s.user]) { if (t) sessions.delete(t); return null; }
  s.exp = Date.now() + SESSION_HOURS * 3600e3; return { name: s.user, role: users[s.user].role, token: t };
}
export const sessionCookie = (t, maxAge) => `vt_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
export const failures = new Map();
export function throttled(ip) { const f = failures.get(ip); return f && f.until > Date.now(); }
export function failed(ip) { const f = failures.get(ip) || { n: 0, until: 0 }; f.n++; if (f.n >= 5) { f.until = Date.now() + 5 * 60e3; f.n = 0; } failures.set(ip, f); }
export function startSession(res, name) {
  const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, { user: name, exp: Date.now() + SESSION_HOURS * 3600e3 });
  res.setHeader('Set-Cookie', sessionCookie(t, SESSION_HOURS * 3600));
}
export async function auth(req, res, route, me) {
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
