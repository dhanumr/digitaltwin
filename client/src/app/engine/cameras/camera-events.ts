/* Camera input: Dahua smart events become observed objects and feed the simulation */
import * as THREE from 'three';
import { $, $$, clamp } from '../core/dom-utils';
import { store } from '../core/locations';
import { P } from '../core/layout';
import { Sim } from '../sim/warmup';
import { box, scene } from '../scene/renderer';
import { cams } from '../cctv/cctv-planning';
import { mediaAspect, poseLens } from './camera-feeds';
import { mkLabel, placeLabel } from '../scene/labels';
import { applyLayers, layers } from '../scene/layers';
import { esc, selCam } from '../selection/inspector';
import { groundPlane } from './look-through';
import { syncControls } from '../panels/what-if';
import { camKey, healthConn } from '../devices/device-health';
import { me } from '../auth/user-session';

export let obsList, evState, OBS_TTL, simMode, obsGroup, OBS_COL, obsGeo, obsRay, obsCam, simTraffic, obsTimer;

// Where on the ground a detection is: the bottom-centre of its box, cast through the calibrated camera
export function placeObs(ob?) {
  const c = cams.find(x => camKey(x) === ob.key); if (!c) return false;
  ob.cam = c.id; ob.camName = c.name || c.id;
  const aspect = (c.live && mediaAspect(c.live.el)) || 16 / 9;
  let hit = null;
  if (ob.box) {
    const [x1, , x2, y2] = ob.box, nx = ((x1 + x2) / 2 / 8192) * 2 - 1, ny = 1 - (y2 / 8192) * 2;
    poseLens(c, obsCam, aspect); obsRay.setFromCamera(new THREE.Vector2(nx, ny), obsCam);
    const p = new THREE.Vector3(); if (obsRay.ray.intersectPlane(groundPlane, p) && Math.hypot(p.x - c.x, p.z - c.z) < 600) hit = p;
  }
  if (!hit) { const yaw = c.yaw * Math.PI / 180, d = Math.max(15, Math.min(80, c.h / Math.tan(Math.max(5, c.tilt) * Math.PI / 180))); hit = { x: c.x + Math.cos(yaw) * d, z: c.z + Math.sin(yaw) * d }; }
  ob.x = hit.x; ob.z = hit.z; return true;
}
export function addObs(ob?) {
  if (obsList.some(o => o.t === ob.t && o.key === ob.key && o.code === ob.code)) return;
  // a plate read right after a tripwire crossing is the same vehicle: add the plate instead of counting it twice
  if (ob.plate && ob.type === 'vehicle') {
    const twin = obsList.find(o => o.key === ob.key && o.type === 'vehicle' && !o.plate && Math.abs(o.t - ob.t) < 4000);
    if (twin) { twin.plate = ob.plate; if (twin.gfx) twin.gfx.lbl.textContent = `Vehicle · ${ob.plate}${twin.test ? ' (test)' : ''}`; onObsChange(); return; }
  }
  if (!placeObs(ob)) { obsList.unshift(ob); trimObs(); return; }   // camera at another location: keep for the log only
  const mat = new THREE.MeshStandardMaterial({ color: OBS_COL[ob.type || 'other'], emissive: OBS_COL[ob.type || 'other'], emissiveIntensity: 0.6, transparent: true });
  const m = new THREE.Mesh(obsGeo[ob.type] || obsGeo.other, mat);
  const cam0 = cams.find(x => x.id === ob.cam); m.rotation.y = -(cam0 ? cam0.yaw : 0) * Math.PI / 180 + Math.PI / 2;
  m.position.set(ob.x, ob.type === 'vessel' ? 5 : ob.type === 'person' ? 1.8 : 1.8, ob.z); m.castShadow = true; m.userData = { kind: 'cam', id: ob.cam };
  const ring = new THREE.Mesh(new THREE.RingGeometry(5, 6, 32), new THREE.MeshBasicMaterial({ color: OBS_COL[ob.type || 'other'], transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(ob.x, 0.6, ob.z);
  obsGroup.add(m, ring); ob.gfx = { m, ring, lbl: mkLabel('o') };
  ob.gfx.lbl.textContent = `${ob.type === 'vehicle' ? 'Vehicle' : ob.type === 'person' ? 'Person' : ob.type === 'vessel' ? 'Vessel' : 'Activity'}${ob.plate ? ' · ' + ob.plate : ''}${ob.test ? ' (test)' : ''}`;
  obsList.unshift(ob); trimObs(); onObsChange();
}
export function dropObsGfx(o?) { if (!o.gfx) return; obsGroup.remove(o.gfx.m, o.gfx.ring); o.gfx.m.material.dispose(); o.gfx.ring.material.dispose(); o.gfx.ring.geometry.dispose(); o.gfx.lbl.remove(); o.gfx = null; }
export function trimObs() { while (obsList.length > 300) dropObsGfx(obsList.pop()); }
export function syncObs(rt?) {
  const now = Date.now(); obsGroup.visible = simMode !== 'sim' && layers.obs;
  for (const o of obsList) {
    if (!o.gfx) continue;
    const age = now - o.t;
    if (age > OBS_TTL) { dropObsGfx(o); continue; }
    const k = 1 - age / OBS_TTL, pulse = (rt * 1.2 + o.t / 1000) % 1;
    o.gfx.m.material.opacity = 0.35 + 0.65 * k; o.gfx.ring.scale.setScalar(1 + pulse * 2); o.gfx.ring.material.opacity = 0.8 * (1 - pulse) * k;
    placeLabel(o.gfx.lbl, o.x, 10, o.z, obsGroup.visible && age < 45e3);
  }
}
// ---- counts from cameras at this location
export function obsStats(minutes = 15) {
  const since = Date.now() - minutes * 60e3, here = obsList.filter(o => o.cam && o.t >= since && !o.test);
  const veh = here.filter(o => o.type === 'vehicle'), ppl = here.filter(o => o.type === 'person');
  const inb = veh.filter(o => /LeftToRight|Enter|In/i.test(o.dir || '')).length, outb = veh.filter(o => /RightToLeft|Leave|Exit|Out/i.test(o.dir || '')).length;
  return { veh: veh.length, vph: veh.length * 60 / minutes, ppl: ppl.length, inb, outb, lastPlate: (veh.find(o => o.plate) || {}).plate || null, n: here.length, cams: new Set(here.map(o => o.cam)).size };
}
export function applyMode() {
  store.set('vai-twin.mode', simMode);
  $$('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === simMode));
  simTraffic = simMode !== 'live'; applyLayers(); renderObsPanel();
}
export function onObsChange() { clearTimeout(obsTimer); obsTimer = setTimeout(() => { renderObsPanel(); renderCamEvents(); }, 150); }
export function renderObsPanel() {
  const st = obsStats(15), el = $('#obsBox'); if (!el) return;
  const camsWithEvents = cams.filter(c => camKey(c) && evState[camKey(c)]);
  const conn = camsWithEvents.filter(c => evState[camKey(c)].state === 'connected').length;
  $('#obsBig').innerHTML = `${st.veh}<small> vehicles · ${st.ppl} people (15 min)</small>`;
  $('#obsSub').textContent = (simMode === 'sim' ? 'Simulated only: camera input is ignored. ' : simMode === 'live' ? 'Live: the map shows only what cameras detect; simulated trucks are hidden. ' : 'Blended: camera detections drive gate demand; simulation fills the gaps. ')
    + (healthConn !== 'live' ? 'Camera events need the local server.' : camsWithEvents.length ? `${conn}/${camsWithEvents.length} camera event channel${camsWithEvents.length > 1 ? 's' : ''} connected.` : 'No Dahua cameras at this location yet.')
    + (st.lastPlate ? ` Last plate: ${st.lastPlate}.` : '') + (st.inb + st.outb ? ` In ${st.inb} / out ${st.outb}.` : '');
  const log = $('#obsLog'); if (!log || $('#p_devices').hidden) return;
  const rows = obsList.filter(o => o.cam).slice(0, 30);
  log.innerHTML = rows.length ? rows.map(o => `<div data-oc="${o.cam}"><time>${new Date(o.t).toLocaleTimeString()}</time><span><b style="color:#${OBS_COL[o.type || 'other'].toString(16).padStart(6, '0')}">${o.type || 'activity'}</b>${o.plate ? ' · ' + esc(o.plate) : ''}${o.dir ? ' · ' + esc(o.dir) : ''} <span class="muted">${esc(o.camName)} · ${esc(o.code)}${o.rule ? ' · ' + esc(o.rule) : ''}${o.test ? ' · test' : ''}</span></span></div>`).join('')
    : `<div class="empty">No camera detections yet. Enable smart events (IVS) on the Dahua cameras, or use "Send test event" on a camera.</div>`;
}
export function renderCamEvents() {
  const el = $('#camEvLine'); if (!el) return; const c = selCam(); if (!c) return; const k = camKey(c);
  if (!k) { el.innerHTML = '<p class="note">Smart events are read from Dahua cameras added through the local server.</p>'; return; }
  const e = evState[k], n = obsList.filter(o => o.key === k && Date.now() - o.t < 3600e3).length;
  el.innerHTML = `<p class="note">Smart events: <b class="${e && e.state === 'connected' ? 'okc' : 'warnc'}">${e ? e.state : healthConn === 'live' ? 'not started' : 'server not connected'}</b>${e && e.err ? ' · ' + esc(e.err) : ''} · ${n} detection${n === 1 ? '' : 's'} in the last hour</p>${me && me.role === 'admin' ? '<div class="btnrow"><button class="btn" data-act="testobs">Send test event</button></div>' : ''}`;
}
export function attachObs(es?) {
  es.addEventListener('snapshot', e => { const d = JSON.parse(e.data); Object.assign(evState, d.evstate || {}); (d.obs || []).slice().reverse().forEach(o => { if (Date.now() - o.t < 3600e3) addObs(o); }); onObsChange(); });
  es.addEventListener('obs', e => addObs(JSON.parse(e.data)));
  es.addEventListener('evstate', e => { const d = JSON.parse(e.data); evState[d.key] = { ...(evState[d.key] || {}), ...d }; onObsChange(); });
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Camera input: Dahua smart events become observed objects on the map and feed the simulation ================= */
  obsList = [];                    // newest first: { key, t, code, type, dir, plate, box, x, z, cam }
  evState = {};                    // "dahua:id" -> { state, last, n, err }
  OBS_TTL = 120e3;
  simMode = store.get('vai-twin.mode') || 'blend';   // sim | live | blend
  obsGroup = new THREE.Group(); scene.add(obsGroup);
  OBS_COL = { vehicle: 0xd65cf0, person: 0x5cf0e0, vessel: 0xf0d65c, other: 0xffffff };
  obsGeo = { vehicle: box(12, 3.2, 2.8), person: new THREE.CylinderGeometry(0.9, 0.9, 3.6, 10), vessel: box(80, 10, 18), other: new THREE.OctahedronGeometry(2.4) };
  obsRay = new THREE.Raycaster(), obsCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 3000);
  // Blended mode: external truck demand follows what the gate cameras count (needs at least a few minutes of events)
  setInterval(() => {
    if (simMode !== 'blend') return;
    const st = obsStats(20); if (st.veh < 3) return;
    const hr = (Sim.t / 3600) % 24, diurnal = 0.35 + 0.85 * Math.exp(-(((hr - 10.5) / 3) ** 2)) + 0.7 * Math.exp(-(((hr - 16) / 2.6) ** 2));
    const target = clamp(st.vph / (62 * diurnal), 0.4, 2);
    P.gateDemand = +(P.gateDemand * 0.7 + target * 0.3).toFixed(2); syncControls();
  }, 30e3);
  simTraffic = true;
  $$('#modeSeg button').forEach(b => b.addEventListener('click', () => { simMode = b.dataset.m; applyMode(); }));
  // ---- panels
  obsTimer = 0;
}
