/* Antennas: wireless APs, radio links, LTE/5G cells */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { $, clamp } from '../core/dom-utils';
import { LOC, store } from '../core/locations';
import { CORRIDORS, HALF, MAIN_Z, NORTH_Z, WD } from '../core/layout';
import { M, scene } from '../scene/renderer';
import { CAM_TYPES, addCam, cams } from '../cctv/cctv-planning';
import { blobStore } from '../storage/blob-store';
import { setSiteBlob } from '../site-image/site-image';
import { camCal, loadCams, startCamSource } from '../cameras/camera-feeds';
import { mkLabel, placeLabel } from '../scene/labels';
import { layers } from '../scene/layers';
import { ST_COL, deviceStatus, showStatusLabel } from '../devices/device-health';

export let ANT_KEY, ANT_KINDS, ants, antSeq, antGroup, antMastGeo, antHeadGeo, antRingGeo, num, COV_PTS, blindGeo, blindPos, blindPts, coverage, covTimer;

export function buildAntGfx(a?) {
  if (a.gfx) antGroup.remove(a.gfx.g);
  const g = new THREE.Group();
  const mast = new THREE.Mesh(antMastGeo, M(0xb9c1c4)); mast.position.y = 12; g.add(mast);
  const headMat = new THREE.MeshStandardMaterial({ color: 0x5cc98a, emissive: 0x5cc98a, emissiveIntensity: 0.9 });
  const head = new THREE.Mesh(antHeadGeo, headMat); head.position.y = 26; g.add(head);
  const ring = new THREE.Mesh(antRingGeo, new THREE.MeshBasicMaterial({ color: 0x5cc98a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.6; g.add(ring);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 18; g.add(hit);
  g.position.set(a.x, 0, a.z); g.userData = { kind: 'ant', id: a.id }; g.traverse(o => o.userData.pick = g);
  antGroup.add(g); a.gfx = { g, headMat, ring };
  a.lbl ??= mkLabel('');
}
export function addAnt(kind?, x?, z?, name?) {
  const a: any = { id: 'ANT-' + String(++antSeq).padStart(2, '0'), kind, x, z, name: name || '', api: '', every: 15 };
  a.name ||= a.id; ants.push(a); a.tm = simTelemetry(a, true); buildAntGfx(a); saveAnts(); return a;
}
export function removeAnt(id?) { const i = ants.findIndex(a => a.id === id); if (i < 0) return; const a = ants[i]; antGroup.remove(a.gfx.g); a.lbl.remove(); ants.splice(i, 1); saveAnts(); }
export function saveAnts() { if (TW.antsLoaded) store.set(ANT_KEY, JSON.stringify(ants.map(a => ({ id: a.id, kind: a.kind, x: +a.x.toFixed(1), z: +a.z.toFixed(1), name: a.name, mode: a.mode, ref: a.ref, api: a.api, every: a.every })))); }
export function simTelemetry(a?, init?) {
  const p = a.tm && a.tm.source === 'simulated' ? a.tm : { signal: -58 - Math.random() * 8, clients: Math.round(10 + Math.random() * 25), mbps: 120 + Math.random() * 200 };
  const sig = clamp(p.signal + (init ? 0 : (Math.random() - 0.5) * 2.4), -88, -42), cl = Math.max(0, Math.round(p.clients + (init ? 0 : (Math.random() - 0.5) * 3)));
  return { source: 'simulated', online: true, signal: sig, clients: cl, mbps: clamp(p.mbps + (init ? 0 : (Math.random() - 0.5) * 30), 20, 900), at: Date.now() };
}
// Accepts flat JSON such as {"online":true,"rssi":-61,"clients":24,"throughput_mbps":310} or the same fields under "data"
export function parseTelemetry(j?) {
  const d = j && typeof j === 'object' && j.data && typeof j.data === 'object' ? j.data : j;
  if (!d || typeof d !== 'object') throw new Error('Response is not JSON');
  const st = d.online ?? d.up ?? d.reachable ?? d.status ?? d.state;
  const online = typeof st === 'boolean' ? st : st == null ? true : /^(up|online|ok|active|connected|1|true)$/i.test(String(st));
  return { source: 'api', online, signal: num(d.signal_dbm, d.rssi, d.signal, d.rsrp), clients: num(d.clients, d.connected_clients, d.stations, d.ue_count), mbps: num(d.throughput_mbps, d.throughput, d.mbps), snr: num(d.snr_db, d.snr), uptime: num(d.uptime_s, d.uptime), at: Date.now() };
}
export async function pollAnt(a?) {
  if (!a.api) { a.tm = simTelemetry(a); return; }
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(a.api, { signal: ctl.signal, headers: { Accept: 'application/json' } }); clearTimeout(to);
    if (!r.ok) { let msg = 'HTTP ' + r.status; try { const j = await r.json(); if (j && j.error) msg = j.error; } catch (e) {} throw new Error(msg); }
    a.tm = parseTelemetry(await r.json());
    if (!a.tm.online && !a.tm.err) { const j = a.tm; j.err = 'Device reports down'; }
  } catch (e) { a.tm = { source: 'api', online: false, err: e.name === 'AbortError' ? 'No response in 8 s' : (e.message || 'Request failed'), at: Date.now() }; }
}
export function antColor(a?) { const st = deviceStatus(a); if (st.state === 'online' && a.tm && a.tm.signal != null && a.tm.signal < -75) return ST_COL.degraded; return ST_COL[st.state]; }
export function syncAnts(rt?) {
  for (const a of ants) {
    const col = antColor(a); a.gfx.headMat.color.setHex(col); a.gfx.headMat.emissive.setHex(col); a.gfx.ring.material.color.setHex(col);
    const st = deviceStatus(a), bad = st.state === 'offline' || st.state === 'degraded';
    const k = (rt * (bad ? 1.6 : 0.8) + a.x * 0.01) % 1; a.gfx.ring.scale.setScalar(1 + k * (bad ? 6 : 3)); a.gfx.ring.material.opacity = (bad ? 0.9 : 0.6) * (1 - k);
    a.gfx.headMat.emissiveIntensity = st.state === 'offline' ? 0.4 + 0.6 * Math.abs(Math.sin(rt * 5)) : 0.9;
    if (layers.ants) showStatusLabel(a.lbl, a.name, st, a.x, 31, a.z); else placeLabel(a.lbl, 0, 0, 0, false);
  }
}
export function loadAnts() {
  let arr = null; try { arr = JSON.parse(store.get(ANT_KEY)); } catch (e) {}
  if (Array.isArray(arr)) { for (const s of arr) { if (!ANT_KINDS[s.kind]) continue; const a = { every: 15, api: '', ...s }; ants.push(a); a.tm = simTelemetry(a, true); buildAntGfx(a); const n = +String(a.id).split('-').pop(); if (n > antSeq) antSeq = n; } return true; }
  return false;
}
export function computeCoverage() {
  let cov = 0, multi = 0, nb = 0; const per = {}; cams.forEach(c => per[c.id] = 0);
  for (const [x, z] of COV_PTS) {
    let n = 0;
    for (const c of cams) {
      const T = CAM_TYPES[c.type], dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz; if (d2 > T.range * T.range) continue;
      if (T.fov < 360) { let a = Math.atan2(dz, dx) * 180 / Math.PI - c.yaw; a = ((a + 540) % 360) - 180; if (Math.abs(a) > T.fov / 2) continue; }
      n++; per[c.id]++;
    }
    if (n) cov++; else { blindPos[nb * 3] = x; blindPos[nb * 3 + 1] = 0.6; blindPos[nb * 3 + 2] = z; nb++; }
    if (n > 1) multi++;
  }
  blindGeo.setDrawRange(0, nb); blindGeo.attributes.position.needsUpdate = true; blindGeo.computeBoundingSphere();
  coverage = { pct: cov / COV_PTS.length, multi: multi / COV_PTS.length, perCam: per };
  $('#covPill').textContent = `CCTV ${cams.length} cameras · ${(coverage.pct * 100).toFixed(1)}% of paved area covered · ${(coverage.multi * 100).toFixed(1)}% by 2+`;
  $('#covNote').textContent = `${cams.length} cameras cover ${(coverage.pct * 100).toFixed(1)}% of the paved terminal (${(coverage.multi * 100).toFixed(1)}% by two or more). Turn on the blind-spot layer to see the gaps, then place cameras to close them.`;
} export function scheduleCoverage() { clearTimeout(covTimer); covTimer = setTimeout(computeCoverage, 60); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Antennas: wireless APs, radio links, LTE/5G cells. Live status from an HTTP API, simulated until one is set ================= */
  ANT_KEY = 'vai-twin.ants.' + LOC.id;
  ANT_KINDS = { ap: 'Wi-Fi access point', link: 'Point-to-point radio link', lte: 'Private LTE / 5G cell' };
  ants = []; antSeq = 0;
  antGroup = new THREE.Group(); scene.add(antGroup);
  antMastGeo = new THREE.CylinderGeometry(0.3, 0.5, 24, 6), antHeadGeo = new THREE.ConeGeometry(1.6, 4, 8), antRingGeo = new THREE.RingGeometry(3.2, 4.2, 32);
  TW.antsLoaded = false;
  num = (...v) => { for (const x of v) if (x != null && x !== '' && isFinite(+x)) return +x; return null; };
  setInterval(() => { const now = Date.now(); for (const a of ants) if (!a.polling && now - (a.lastPoll || 0) >= (a.api ? Math.max(3, a.every) : 4) * 1000) { a.lastPoll = now; a.polling = true; pollAnt(a).finally(() => { a.polling = false; }); } }, 1000);
  // starting layout (used until cameras are changed): apron panoramics, yard intersections, gate bullets
  if (!loadCams()) {
    { const n = Math.round((HALF * 2 - 166) / 125) + 1; for (let i = 0; i < n; i++) addCam('PAN', -(HALF - 83) + i * 125, 48 - WD, -90); }
    CORRIDORS.slice(1, 7).forEach((x, i) => addCam('FSH', x, i % 2 ? 120 : 220, 0));
    CORRIDORS.slice(1, 7).forEach((x, i) => addCam('BUL', x, MAIN_Z + 4, 90 + (i % 2 ? 12 : -12)));
    [[-300, NORTH_Z + 3, 0], [300, NORTH_Z + 3, 180], [60, 300, -20]].forEach(([x, z, y]) => addCam('BUL', x, z, y));
    addCam('BUL', 300, 345, 180); addCam('PAN', 40, 340, -90);
  }
  cams.forEach(camCal); TW.camsLoaded = true;
  // restore the site image and camera feeds once the page has finished setting up
  setTimeout(async () => {
    for (const c of cams) if (c.src.kind !== 'none') startCamSource(c);
    const sb = await blobStore.get('site:' + LOC.id); if (sb) { try { await setSiteBlob(sb); } catch (e) {} }
  }, 0);
  // coverage sampling over the paved terminal
  COV_PTS = []; for (let x = -(HALF - 15); x <= HALF - 15; x += 6) for (let z = 2; z <= 350; z += 6) COV_PTS.push([x, z]);
  if (WD) for (let x = -(HALF - 15); x <= HALF - 15; x += 6) for (let z = -WD - 3; z <= -WD + 44; z += 6) COV_PTS.push([x, z]);
  blindGeo = new THREE.BufferGeometry(); blindPos = new Float32Array(COV_PTS.length * 3); blindGeo.setAttribute('position', new THREE.BufferAttribute(blindPos, 3));
  blindPts = new THREE.Points(blindGeo, new THREE.PointsMaterial({ color: 0xef6161, size: 3.2, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false })); blindPts.visible = false; scene.add(blindPts);
  coverage = { pct: 0, multi: 0, perCam: {} };
  covTimer = 0;
}
