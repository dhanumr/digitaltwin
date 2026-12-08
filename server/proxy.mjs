/*
 * VAI-TWIN local proxy. No dependencies: build the app once (npm install && npm run build in client/),
 * then run `node server/proxy.js` and open http://localhost:8080
 *
 * - Serves the Angular app from client/dist/vai-twin/browser (/ is the twin, /login the sign-in page).
 * - Each feature lives in its own module in server/lib/ (config, auth, dahua, mimosa, snmp, go2rtc, devices,
 *   health, camera-events, cad-convert, static-files, http-utils).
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
// Entry point: routes every request to the module that handles it
import http from 'node:http';
import fs from 'node:fs';
import { auth, currentUser } from './lib/auth.mjs';
import { convertDwg } from './lib/cad-convert.mjs';
import { pushObs } from './lib/camera-events.mjs';
import { CONFIG_PATH, HOST, PORT, config } from './lib/config.mjs';
import { dahua } from './lib/dahua.mjs';
import { deleteDevice, listDevices, upsertDevice } from './lib/devices.mjs';
import { go2rtc, registerAllGo2rtc } from './lib/go2rtc.mjs';
import { events, health, healthStream, testDevice } from './lib/health.mjs';
import { readBody, send } from './lib/http-utils.mjs';
import { mimosa } from './lib/mimosa.mjs';
import { isAsset, serveApp, serveStatic } from './lib/static-files.mjs';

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
  if (u.pathname === '/login' || u.pathname === '/login.html') return serveApp(req, res);
  if (req.method === 'GET' && isAsset(u.pathname)) return serveStatic(req, res, u.pathname);   // the app's scripts and styles, needed by the sign-in page too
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
