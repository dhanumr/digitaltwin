/* Device health: live from the local server, shown on the 3D map */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { $ } from '../core/dom-utils';
import { P } from '../core/layout';
import { evalAlerts } from '../sim/metrics';
import { Sim } from '../sim/warmup';
import { scene } from '../scene/renderer';
import { cams } from '../cctv/cctv-planning';
import { ants } from '../antennas/antennas';
import { mkLabel, placeLabel } from '../scene/labels';
import { layers } from '../scene/layers';
import { esc, selAnt, selCam } from '../selection/inspector';
import { showTab } from '../panels/tabs-and-controls';
import { renderAlerts } from '../panels/alerts';
import { renderDevices } from './device-manager';
import { attachObs } from '../cameras/camera-events';
import { renderOverview } from './device-overview';

export let devHealth, healthEvents, healthEvery, healthConn, ST_COL, ST_TXT, clock, camKey, antKey, healthTimer, statusGroup, mkGeo, mkRingGeo, camMarkers;

export function proxyStatus(key?) {
  if (healthConn === 'off') return { state: 'unknown', detail: 'Health monitor not connected (sign in through the local server)' };
  if (healthConn === 'lost') return { state: 'unknown', detail: 'Lost contact with the VAI-TWIN server; status is not current' };
  return devHealth[key] || { state: 'unknown', detail: 'Waiting for the first check' };
}
// One status for any device: server checks for Dahua/Mimosa, the browser's own feed or poll for the rest
export function deviceStatus(o?) {
  if (cams.includes(o)) {
    if (!o.src || o.src.kind === 'none') return null;
    const k = camKey(o), L = o.live;
    if (k) {
      const h = proxyStatus(k);
      if (h.state === 'online' && L && L.status === 'error') return { ...h, state: 'degraded', detail: 'Camera online, but its image feed fails: ' + L.err };
      return h;
    }
    if (o.src.kind === 'upload') return { state: 'online', detail: 'Uploaded still image (not a live device)' };
    if (!L) return { state: 'unknown', detail: 'Not connected' };
    if (L.status === 'error') return { state: 'offline', detail: L.err, lastSeen: L.lastOk };
    if (L.status === 'live') return { state: Date.now() - L.last > Math.max(15000, (o.src.every || 5) * 3000) && L.kind !== 'video' && L.kind !== 'hls' ? 'degraded' : 'online', detail: 'Feed ' + (L.kind === 'mjpeg' ? 'streaming' : 'updating'), lastSeen: L.last };
    return { state: 'unknown', detail: 'Connecting…' };
  }
  const k = antKey(o); if (k) return proxyStatus(k);
  if (o.mode === 'url') { const t = o.tm || {}; return !t.at ? { state: 'unknown', detail: 'Waiting for the first poll' } : t.online ? { state: 'online', detail: 'Status URL reports up', lastSeen: t.at } : { state: 'offline', detail: t.err || 'Reports down' }; }
  return { state: 'sim', detail: 'Simulated (not connected to a device)' };
}
export function monitored() {
  const out = [];
  for (const c of cams) { const st = deviceStatus(c); if (st) out.push({ kind: 'cam', o: c, name: c.name || c.id, st }); }
  for (const a of ants) out.push({ kind: 'ant', o: a, name: a.name, st: deviceStatus(a) });
  return out;
}

// ---- server connection (Server-Sent Events)
export function startHealthStream() {
  if (!window.EventSource) return;
  const es = new EventSource('api/health/stream'); attachObs(es);
  es.addEventListener('snapshot', e => { const d = JSON.parse(e.data); for (const k in devHealth) delete devHealth[k]; Object.assign(devHealth, d.health); healthEvents = d.events || []; healthEvery = d.every || 15; healthConn = 'live'; onHealthChange(); });
  es.addEventListener('health', e => { const h = JSON.parse(e.data); devHealth[h.key] = h; healthConn = 'live'; onHealthChange(); });
  es.addEventListener('event', e => { healthEvents.unshift(JSON.parse(e.data)); if (healthEvents.length > 300) healthEvents.length = 300; onHealthChange(); });
  es.addEventListener('removed', e => { delete devHealth[JSON.parse(e.data).key]; onHealthChange(); });
  es.onerror = () => { if (healthConn !== 'off') { healthConn = 'lost'; onHealthChange(); } };
}
export function onHealthChange() {
  clearTimeout(healthTimer);
  healthTimer = setTimeout(() => { evalAlerts(Sim, P); renderAlerts(); renderHealthSummary(); if (!$('#p_devices').hidden) renderDevices(); renderHealthLine(); renderOverview(); }, 100);
}

// ---- summary in the left rail
export function renderHealthSummary() {
  const list = monitored(), real = list.filter(d => d.st.state !== 'sim');
  const n = s => real.filter(d => d.st.state === s).length;
  const on = n('online'), deg = n('degraded'), off = n('offline'), unk = n('unknown'), sim = list.length - real.length;
  $('#hsBig').innerHTML = real.length ? `${on}<small>/${real.length} online</small>` : '<small>No connected devices</small>';
  $('#hsBig').className = 'hs-big ' + (off ? 'crit' : deg ? 'warn' : real.length ? 'ok' : '');
  $('#hsChips').innerHTML = [['online', on], ['degraded', deg], ['offline', off], ['unknown', unk], ['sim', sim]].filter(([, v]) => v).map(([k, v]) => `<span class="pill" style="color:#${ST_COL[k].toString(16).padStart(6, '0')};border-color:currentColor">${v} ${ST_TXT[k]}</span>`).join(' ');
  $('#hsMon').textContent = healthConn === 'live' ? `Live · server checks each device every ${healthEvery} s` : healthConn === 'lost' ? 'Lost contact with the server · retrying' : 'Server monitor off: run node server/proxy.js and sign in at http://localhost:8080';
  $('#hsMon').className = 'note ' + (healthConn === 'live' ? '' : 'status warn');
}

// ---- one status line in the inspector
export function renderHealthLine() {
  const el = $('#devHealthLine'); if (!el || !TW.sel) return;
  const o = TW.sel.kind === 'cam' ? selCam() : TW.sel.kind === 'ant' ? selAnt() : null; if (!o) return;
  const st = deviceStatus(o); if (!st) { el.innerHTML = '<span class="pill">not monitored: no feed</span>'; return; }
  el.innerHTML = `<span class="pill" style="color:#${ST_COL[st.state].toString(16).padStart(6, '0')};border-color:currentColor">${ST_TXT[st.state]}</span>
    ${st.latency != null ? `<span class="pill">${st.latency} ms</span>` : ''} <span class="muted" style="font-size:11.5px">${st.lastCheck ? 'checked ' + clock(st.lastCheck) : ''}${st.lastSeen && st.state !== 'online' ? ' · last seen ' + clock(st.lastSeen) : ''}</span>
    <p class="note" style="margin-top:4px">${esc(st.detail || '')}</p>`;
}   // cam id -> { g, mat, ring, lbl }
export function syncDeviceStatus(rt?) {
  const live = new Set();
  for (const c of cams) {
    const st = deviceStatus(c); if (!st) continue; live.add(c.id);
    let m = camMarkers.get(c.id);
    if (!m) {
      const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x8aa3a2, emissive: 0x8aa3a2, emissiveIntensity: 1 });
      const ball = new THREE.Mesh(mkGeo, mat); ball.position.y = 0; g.add(ball);
      const ring = new THREE.Mesh(mkRingGeo, new THREE.MeshBasicMaterial({ color: 0x8aa3a2, transparent: true, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; g.add(ring);
      g.userData = { kind: 'cam', id: c.id }; g.traverse(o => o.userData.pick = g); statusGroup.add(g);
      m = { g, mat, ring, lbl: mkLabel('') }; camMarkers.set(c.id, m);
    }
    applyMarker(m, st, rt, c.x);
    m.g.position.set(c.x, Math.max(c.h, 14) + 5, c.z);
    showStatusLabel(m.lbl, c.name || c.id, st, c.x, Math.max(c.h, 14) + 10, c.z);
  }
  for (const [id, m] of camMarkers) if (!live.has(id)) { statusGroup.remove(m.g); m.mat.dispose(); m.ring.material.dispose(); m.lbl.remove(); camMarkers.delete(id); }
}
export function applyMarker(m?, st?, rt?, seed?) {
  const col = ST_COL[st.state], bad = st.state === 'offline' || st.state === 'degraded';
  m.mat.color.setHex(col); m.mat.emissive.setHex(col);
  m.mat.emissiveIntensity = st.state === 'offline' ? 0.5 + 0.5 * Math.abs(Math.sin(rt * 5)) : 0.9;
  const k = (rt * (bad ? 1.6 : 0.6) + seed * 0.01) % 1;
  m.ring.material.color.setHex(col); m.ring.scale.setScalar(1 + k * (bad ? 5 : 2)); m.ring.material.opacity = (bad ? 0.9 : 0.45) * (1 - k);
}
export function showStatusLabel(el?, name?, st?, x?, y?, z?) {
  const bad = st.state === 'offline' || st.state === 'degraded';
  el.className = 'lbl' + (st.state === 'offline' ? ' f' : st.state === 'degraded' ? ' w' : '');
  el.textContent = bad ? `⚠ ${name} · ${ST_TXT[st.state]}` : name;
  placeLabel(el, x, y, z, layers.status && (bad || layers.labels));
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Device health: live from the local server, shown on the 3D map ================= */
  devHealth = {}; healthEvents = [], healthEvery = 15, healthConn = 'off';   // off | live | lost
  ST_COL = { online: 0x5cc98a, degraded: 0xf2c14e, offline: 0xef6161, unknown: 0x8aa3a2, sim: 0x57b6c9 };
  ST_TXT = { online: 'online', degraded: 'degraded', offline: 'offline', unknown: 'checking', sim: 'simulated' };
  clock = t => t ? new Date(t).toLocaleTimeString() : '—';
  camKey = c => c.src && (c.src.kind === 'dahua' || c.src.kind === 'dahuaLive') && c.src.url ? 'dahua:' + c.src.url : null;
  antKey = a => a.mode === 'mimosa' && a.ref ? 'mimosa:' + a.ref : null;
  healthTimer = 0;
  // browser-checked devices (URL feeds and status URLs) are re-evaluated on a timer too
  setInterval(() => { if (cams.some(c => c.live && !camKey(c)) || ants.some(a => a.mode === 'url')) onHealthChange(); }, 5000);
  $('#hsBox').addEventListener('click', () => showTab('devices'));

  // ---- 3D markers: a beacon over every monitored camera; antennas recolour their own mast
  statusGroup = new THREE.Group(); scene.add(statusGroup);
  mkGeo = new THREE.SphereGeometry(2.2, 16, 12), mkRingGeo = new THREE.RingGeometry(3.4, 4.4, 40);
  camMarkers = new Map();
}
