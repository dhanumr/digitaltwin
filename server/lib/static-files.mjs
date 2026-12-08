/* Static files: the built Angular app (client/dist/vai-twin/browser) */
import path from 'node:path';
import fs from 'node:fs';
import { ROOT } from './config.mjs';
import { send } from './http-utils.mjs';

export const WEB_ROOT = path.join(ROOT, 'client', 'dist', 'vai-twin', 'browser');
export const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };

/** Is this a file of the built app (script, stylesheet, icon), which the sign-in page also needs? */
export function isAsset(pathname) {
  const rel = safeRel(pathname);
  return !!rel && rel !== 'index.html' && path.extname(rel) !== '' && fs.existsSync(path.join(WEB_ROOT, rel));
}

function safeRel(pathname) {
  let rel; try { rel = decodeURIComponent(pathname).replace(/^\/+/, ''); } catch (e) { return null; }
  const file = path.resolve(WEB_ROOT, rel);
  // only files inside the build folder, never dotfiles
  if (!file.startsWith(WEB_ROOT + path.sep) || rel.split(/[\/]/).some(s => s.startsWith('.'))) return null;
  return rel;
}

/** The app's page. Angular shows the sign-in page or the twin depending on the address (/login or not). */
export function serveApp(req, res) { serveStatic(req, res, '/index.html'); }

export function serveStatic(req, res, pathname) {
  const rel = safeRel(pathname === '/' ? '/index.html' : pathname);
  if (!rel) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(path.join(WEB_ROOT, rel), (err, data) => {
    if (!err) return send(res, 200, data, TYPES[path.extname(rel)] || 'application/octet-stream');
    if (rel === 'index.html') return send(res, 503, 'The VAI-TWIN app is not built yet. Run "npm install" and "npm run build" in the client folder, then reload.', 'text/plain');
    send(res, 404, 'Not found', 'text/plain');
  });
}
