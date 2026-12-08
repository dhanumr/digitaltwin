/* Device health: checked on a timer, pushed to the app over Server-Sent Events */
import net from 'node:net';
import { evStates, recentObs } from './camera-events.mjs';
import { config } from './config.mjs';
import { dahuaBase } from './dahua.mjs';
import { HOST_RE, clean, int } from './devices.mjs';
import { getWithAuth, readBody, send } from './http-utils.mjs';
import { snmpGet } from './snmp.mjs';

/* ---------------- device health: checked on a timer, pushed to the app over Server-Sent Events ---------------- */
export const health = {};
export const events = [];
export const streams = new Set();
export const SLOW_MS = 1500;
export function tcpCheck(host, port, timeoutMs = 3000) {
  return new Promise(resolve => {
    const t0 = Date.now(), sock = net.connect({ host, port });
    const done = (ok, err) => { sock.destroy(); resolve({ ok, ms: Date.now() - t0, err }); };
    sock.setTimeout(timeoutMs, () => done(false, 'no answer in ' + timeoutMs / 1000 + ' s'));
    sock.once('connect', () => done(true)); sock.once('error', e => done(false, e.code || e.message));
  });
}
export async function checkDahua(c) {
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
export async function checkMimosa(c) {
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
export function pushSse(ev, data) { const msg = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; for (const res of streams) res.write(msg); }
export function setHealth(key, r) {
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
export let checking = false;
export async function checkAll() {
  if (checking) return; checking = true;
  try {
    const jobs = [];
    for (const [id, c] of Object.entries(config.dahua || {})) jobs.push(checkDahua(c).then(r => setHealth('dahua:' + id, r)));
    for (const [id, c] of Object.entries(config.mimosa || {})) jobs.push(checkMimosa(c).then(r => setHealth('mimosa:' + id, r)));
    for (const k of Object.keys(health)) { const [t, id] = k.split(':'); if (!(config[t] || {})[id]) { delete health[k]; pushSse('removed', { key: k }); } }
    await Promise.all(jobs);
  } finally { checking = false; }
}
export function checkOne(type, id) { const c = (config[type] || {})[id]; if (c) (type === 'dahua' ? checkDahua : checkMimosa)(c).then(r => setHealth(type + ':' + id, r)); }
setInterval(checkAll, Math.max(5, +config.healthEvery || 15) * 1000);
setTimeout(checkAll, 1000);
export function healthStream(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(`retry: 3000\nevent: snapshot\ndata: ${JSON.stringify({ health, events: events.slice(0, 100), every: Math.max(5, +config.healthEvery || 15), obs: recentObs.slice(0, 100), evstate: evStates() })}\n\n`);
  streams.add(res);
  const ka = setInterval(() => res.write(': keep-alive\n\n'), 20000);
  req.on('close', () => { clearInterval(ka); streams.delete(res); });
}
// One-off check of form values before a device is saved (blank password = keep the saved one)
export async function testDevice(req, res) {
  let b; try { b = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
  if (!HOST_RE.test(String(b.host || ''))) return send(res, 400, { error: 'Enter the device IP address or host name' });
  const old = ((config[b.type] || {})[b.id]) || {};
  if (b.type === 'dahua') return send(res, 200, await checkDahua({ host: b.host, httpPort: int(b.httpPort, 1, 65535), user: clean(b.user, 64), pass: b.pass || old.pass }));
  if (b.type === 'mimosa') return send(res, 200, await checkMimosa({ host: b.host, snmpPort: int(b.snmpPort, 1, 65535), community: b.community || old.community || 'public' }));
  send(res, 400, { error: 'type must be dahua or mimosa' });
}
