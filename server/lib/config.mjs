/* Configuration: server/config.json (device logins), reloaded when it changes on disk */
import path from 'node:path';
import fs from 'node:fs';
import { registerAllGo2rtc } from './go2rtc.mjs';
import { fileURLToPath } from 'node:url';

/** The server/ folder (this file lives in server/lib). */
export const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));

export const ROOT = path.resolve(SERVER_DIR, '..');
export const CONFIG_PATH = process.env.VT_CONFIG ? path.resolve(process.env.VT_CONFIG) : path.join(SERVER_DIR, 'config.json');
export function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') console.error('config.json:', e.message); return {}; }
}
export let config = loadConfig();
export let selfWrite = false;
fs.watchFile(CONFIG_PATH, { interval: 2000 }, () => { if (selfWrite) { selfWrite = false; return; } config = loadConfig(); console.log('Reloaded config.json'); registerAllGo2rtc(); });
export function saveConfig() { selfWrite = true; fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 }); }

export const PORT = +(process.env.PORT || config.port || 8080);
export const HOST = process.env.HOST || config.host || '127.0.0.1';
