/* Device management (called by the app's Devices tab) */
import { syncEventChannels } from './camera-events.mjs';
import { config, saveConfig } from './config.mjs';
import { registerGo2rtc } from './go2rtc.mjs';
import { checkOne, health, pushSse } from './health.mjs';
import { readBody, send } from './http-utils.mjs';
import { prev } from './mimosa.mjs';

/* ---------------- device management (called by the app's Devices tab) ---------------- */
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
export const HOST_RE = /^[a-z0-9.\-:\[\]]{1,253}$/i;
export const strip = o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'pass' && k !== 'community').concat([['hasPass', !!(o.pass || o.community)]]));
export function listDevices() {
  const out = {}; for (const t of ['dahua', 'mimosa']) out[t] = Object.fromEntries(Object.entries(config[t] || {}).map(([id, c]) => [id, strip(c)]));
  return out;
}
export const clean = (v, max = 200) => v == null ? undefined : String(v).slice(0, max);
export const int = (v, lo, hi) => v == null || v === '' ? undefined : Math.min(hi, Math.max(lo, Math.round(+v) || lo));
export async function upsertDevice(req, res) {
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
export function deleteDevice(res, type, id) {
  if (!config[type] || !config[type][id]) return send(res, 404, { error: 'No such device' });
  delete config[type][id]; delete prev[id]; delete health[type + ':' + id]; pushSse('removed', { key: type + ':' + id });
  try { saveConfig(); } catch (e) { return send(res, 500, { error: e.message }); }
  send(res, 200, { ok: true });
}
