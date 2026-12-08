/* Dahua smart events (IVS / ANPR / counting) to live observations */
import http from 'node:http';
import crypto from 'node:crypto';
import { config } from './config.mjs';
import { dahuaBase } from './dahua.mjs';
import { pushSse } from './health.mjs';
import { md5 } from './http-utils.mjs';

/* ---------------- Dahua smart events (IVS / ANPR / counting) -> live observations ---------------- */
// Opens GET with digest auth and keeps the response streaming (the event channel never ends)
export function openStream(url, user, pass, onRes, onErr) {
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
export const OBJ_TYPE = t => /vehicle|car|truck|bus|motor|nonmotor/i.test(t || '') ? 'vehicle' : /human|person|people|face/i.test(t || '') ? 'person' : /ship|boat|vessel/i.test(t || '') ? 'vessel' : t ? 'other' : null;
// Turn one Dahua event block into an observation the app can place on the map
export function parseDahuaEvent(text) {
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
export const eventChans = {};
export const recentObs = [];
export function pushObs(key, ob) { const o = { key, t: Date.now(), ...ob }; recentObs.unshift(o); if (recentObs.length > 200) recentObs.length = 200; pushSse('obs', o); }
export function startEvents(id, c) {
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
export function syncEventChannels() {
  for (const [id, c] of Object.entries(config.dahua || {})) {
    const ch = eventChans[id];
    if (c.events === false) { if (ch) { ch.stopped = true; clearTimeout(ch.timer); try { ch.req && ch.req.destroy(); } catch (e) {} delete eventChans[id]; } continue; }
    if (!ch || ch.cfg !== JSON.stringify(c)) { if (ch) { clearTimeout(ch.timer); try { ch.req && ch.req.destroy(); } catch (e) {} } startEvents(id, c); }
  }
  for (const id of Object.keys(eventChans)) if (!(config.dahua || {})[id]) { const ch = eventChans[id]; ch.stopped = true; clearTimeout(ch.timer); try { ch.req && ch.req.destroy(); } catch (e) {} delete eventChans[id]; }
}
setInterval(syncEventChannels, 10000);
setTimeout(syncEventChannels, 1500);
export const evStates = () => Object.fromEntries(Object.entries(eventChans).map(([id, ch]) => ['dahua:' + id, { state: ch.state, since: ch.since || null, last: ch.last || null, n: ch.n, err: ch.err }]));
