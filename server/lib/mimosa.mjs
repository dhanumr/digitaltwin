/* Mimosa radios: status over SNMP */
import { config } from './config.mjs';
import { send } from './http-utils.mjs';
import { snmpGet } from './snmp.mjs';

/* ---------------- Mimosa ---------------- */
export const prev = {};
export async function mimosa(res, id) {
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
