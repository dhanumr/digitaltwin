/* Dahua cameras: snapshot and device info */
import { config } from './config.mjs';
import { getWithAuth, send } from './http-utils.mjs';

/* ---------------- Dahua ---------------- */
export function dahuaBase(c) { return `http://${c.host}${c.httpPort ? ':' + c.httpPort : ''}`; }
export async function dahua(res, id, what) {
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
