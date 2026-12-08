/* go2rtc pass-through (live video) and stream registration */
import http from 'node:http';
import { config } from './config.mjs';
import { send } from './http-utils.mjs';

/* ---------------- go2rtc pass-through (live video) ---------------- */
export function go2rtc(req, res, rest) {
  const base = config.go2rtc || 'http://127.0.0.1:1984';
  const target = new URL(rest, base.endsWith('/') ? base : base + '/');
  const up = http.get(target, { headers: { Accept: req.headers.accept || '*/*' } }, r => {
    const h = { ...r.headers }; delete h['access-control-allow-origin']; res.writeHead(r.statusCode, h); r.pipe(res);
  });
  up.on('error', e => send(res, 502, { error: `go2rtc not reachable at ${base}: ${e.message}` }));
  req.on('close', () => up.destroy());
}
// Tell go2rtc about a Dahua camera's RTSP stream so the app can play it live (stream name = device ID)
export function registerGo2rtc(id, c) {
  const base = config.go2rtc || 'http://127.0.0.1:1984';
  const rtsp = `rtsp://${encodeURIComponent(c.user || '')}:${encodeURIComponent(c.pass || '')}@${c.host}:${c.rtspPort || 554}/cam/realmonitor?channel=${c.channel || 1}&subtype=${c.subtype ?? 1}`;
  return new Promise(resolve => {
    const u = new URL('api/streams', base.endsWith('/') ? base : base + '/'); u.searchParams.set('name', id); u.searchParams.set('src', rtsp);
    const r = http.request(u, { method: 'PUT', timeout: 3000 }, x => { x.resume(); resolve(x.statusCode < 300 ? 'registered' : `go2rtc answered HTTP ${x.statusCode}`); });
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', e => resolve(`go2rtc not reachable (${e.message}); start go2rtc for live video`)); r.end();
  });
}
export function registerAllGo2rtc() { for (const [id, c] of Object.entries(config.dahua || {})) if (c.live) registerGo2rtc(id, c).then(m => console.log(`go2rtc ${id}: ${m}`)); }
