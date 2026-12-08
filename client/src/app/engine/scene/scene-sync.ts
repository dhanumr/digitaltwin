/* Per-frame sync of sim to scene */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { clamp, lerp, smooth } from '../core/dom-utils';
import { BLK_CAP, GATE_LANES, GATE_LANE_X, OFFGATE, POOL_SPOT, QUAY_LANE_Z, WD, gateLaneZ } from '../core/layout';
import { cById, vById, vDone } from '../sim/sim-state';
import { pathLen } from '../sim/routing';
import { Sim } from '../sim/warmup';
import { hemi, scene, sun } from './renderer';
import { lampGlow, lampMat } from './light-masts';
import { blockGfx } from './containers';
import { craneGfx } from './cranes';
import { makeVessel, vesselGfx } from './vessels';
import { MAXT, cabIM, chIM, ldIM } from './trucks';
import { selRing } from './selection-ring';
import { blockLbls, craneLbls, placeLabel } from './labels';
import { layers } from './layers';
import { selPos } from '../selection/inspector';
import { speed } from '../panels/tabs-and-controls';

export let dummy, tmpCol, STATUS_COL, vesselFill;

export function pathPoint(path?, k?) {
  const L = pathLen(path); let d = clamp(k, 0, 1) * L;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], s = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= s || i === path.length - 1) { const f = s ? Math.min(1, d / s) : 0; return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), Math.atan2(b[1] - a[1], b[0] - a[0])]; }
    d -= s;
  }
  const p = path[path.length - 1]; return [p[0], p[1], 0];
}
export function vesselPose(v?, t?) {
  const b = v.berth ? Sim.berths.find(x => x.id === v.berth) : null;
  const anch = [-620 + (v.aslotFixed ?? v.aslot) * 270, -560 - WD - (v.aslotFixed ?? v.aslot) % 2 * 90];
  const berthP = b ? [b.x, -(v.beam / 2 + 6) - WD] : anch;
  switch (v.state) {
    case 'scheduled': { const k = clamp(1 - (v.eta - t) / 7200, 0, 1); return [lerp(-2400, anch[0], smooth(k)), lerp(-900, anch[1], smooth(k)), k > 0]; }
    case 'anchored': v.aslotFixed = v.aslot; return [anch[0], anch[1], true];
    case 'berthing': { const k = smooth(clamp((t - v.p0) / (v.p1 - v.p0), 0, 1)); return [lerp(anch[0], berthP[0], k), lerp(anch[1], berthP[1], Math.pow(k, 0.7)), true]; }
    case 'working': return [berthP[0], berthP[1], true];
    case 'departing': { const k = smooth(clamp((t - v.p0) / (v.p1 - v.p0), 0, 1)); return [lerp(berthP[0], berthP[0] + 900, k), lerp(berthP[1], -1100, k * k), k < 0.98]; }
  }
  return [0, 0, false];
}

export function syncScene(rt?) {
  const t = Sim.t;
  // vessels
  const live = new Set();
  for (const v of Sim.vessels) {
    if (v.state === 'gone') continue;
    const [x, z, vis] = vesselPose(v, t);
    if (!vis) continue;
    live.add(v.id);
    let gx = vesselGfx.get(v.id); if (!gx) { gx = makeVessel(v); vesselGfx.set(v.id, gx); gx.im.visible = layers.containers; }
    gx.g.position.set(x, 0, z);
    gx.g.position.y = Math.sin(rt * 0.6 + x * 0.01) * 0.25;
    gx.im.count = Math.round(vesselFill(v) * gx.cap);
    gx.lbl.innerHTML = `${v.name}<em>${v.state === 'working' ? Math.round(vDone(v) / v.moves * 100) + '%' : v.state}</em>`;
    gx.g.visible = TW.builtinShown;
    placeLabel(gx.lbl, x, 40, z, layers.labels && TW.builtinShown);
  }
  for (const [id, gx] of vesselGfx) if (!live.has(id)) { scene.remove(gx.g); gx.im.dispose(); gx.lbl.remove(); vesselGfx.delete(id); }

  // cranes
  Sim.cranes.forEach((c, i) => {
    const G = craneGfx[i]; G.g.position.x = c.x;
    const v = c.vessel ? vById(Sim, c.vessel) : null;
    const down = !!v && (v.state === 'working');
    G.boomA = lerp(G.boomA, down ? 0 : 1.25, 0.04); G.pivot.rotation.x = G.boomA;
    G.beacon.material.color.setHex(STATUS_COL[c.status]); G.beacon.material.emissive.setHex(STATUS_COL[c.status]);
    let tz = 20, sy = 38, carry = false;
    if (c.busy && G.boomA < 0.05) {
      const p = clamp((t - c.busyStart) / (c.busyUntil - c.busyStart), 0, 1);
      const shipZ = -(v ? v.beam / 2 + 6 : 26) - 4, landZ = QUAY_LANE_Z + WD;   // crane-local coordinates
      const dis = c.moveType === 'dis';
      const zA = dis ? shipZ : landZ, zB = dis ? landZ : shipZ, yA = dis ? 14 : 4.2, yB = dis ? 4.2 : 14;
      if (p < 0.15) { tz = zA; sy = lerp(36, yA, p / 0.15); carry = false; }
      else if (p < 0.3) { tz = zA; sy = lerp(yA, 36, (p - 0.15) / 0.15); carry = true; }
      else if (p < 0.55) { tz = lerp(zA, zB, smooth((p - 0.3) / 0.25)); sy = 36; carry = true; }
      else if (p < 0.7) { tz = zB; sy = lerp(36, yB, (p - 0.55) / 0.15); carry = true; }
      else if (p < 0.8) { tz = zB; sy = lerp(yB, 36, (p - 0.7) / 0.1); carry = false; }
      else { tz = lerp(zB, zA, smooth((p - 0.8) / 0.2)); sy = 36; }
    } else if (G.boomA > 0.05) { tz = 20; sy = 40; }
    G.trolley.position.z = tz; G.spreader.position.set(0, sy + 0.4, tz);
    const clen = 45.4 - sy; G.cable.scale.y = Math.max(0.1, clen); G.cable.position.y = -clen / 2 - 1.3;
    G.carried.visible = carry;
    if (layers.labels) { craneLbls[i].className = 'lbl' + (c.status === 'fault' ? ' f' : ''); }
    placeLabel(craneLbls[i], c.x, 76, 17 - WD, layers.labels && TW.builtinShown);
  });

  // yard blocks + RTG
  Sim.blocks.forEach((b, i) => {
    const G = blockGfx[i];
    if (G.shown !== b.fill) { G.im.count = b.fill; G.shown = b.fill; }
    const u = b.fill / BLK_CAP;
    if (layers.heat) { tmpCol.setHex(u < 0.7 ? 0x5cc98a : u < 0.85 ? 0xf2c14e : 0xef6161); G.hm.color.copy(tmpCol); G.hm.opacity = 0.25 + u * 0.45; }
    G.rtg.position.x = b.cx + Math.sin(rt * 0.08 * Math.min(10, speed || 1) / 3 + G.phase) * 46;
    G.cab.position.z = Math.sin(rt * 0.3 + G.phase) * 9;
    placeLabel(blockLbls[i], b.cx, 18, b.cz, layers.labels && TW.builtinShown);
  });

  // trucks
  let n = 0;
  const putTruck = (x, z, yaw, loaded, ext) => {
    if (n >= MAXT) return;
    dummy.rotation.set(0, -yaw, 0);
    const cx = Math.cos(yaw), cz = Math.sin(yaw);
    dummy.position.set(x + cx * 6.8, 2.3, z + cz * 6.8); dummy.updateMatrix(); cabIM.setMatrixAt(n, dummy.matrix);
    cabIM.setColorAt(n, tmpCol.setHex(ext ? 0xdfe6ea : 0xf0a93c));
    dummy.position.set(x, 1.1, z); dummy.updateMatrix(); chIM.setMatrixAt(n, dummy.matrix);
    dummy.position.set(x - cx * 0.3, 2.85, z - cz * 0.3); dummy.scale.setScalar(loaded ? 1 : 0.0001); dummy.updateMatrix(); ldIM.setMatrixAt(n, dummy.matrix); dummy.scale.setScalar(1);
    n++;
  };
  const queueAt = {};
  for (const tr of Sim.trucks) {
    let x, z, yaw = Math.PI / 2;
    if (tr.path && (tr.state === 'toQuay' || tr.state === 'toYard' || tr.state === 'toPool')) { [x, z, yaw] = pathPoint(tr.path, (t - tr.t0) / (tr.t1 - tr.t0)); }
    else if (tr.state === 'atQuay' || tr.state === 'lifting') {
      const c = cById(Sim, tr.crane); const cx = c ? c.x : tr.loc.x;
      if (tr.state === 'lifting') { x = cx; } else { const k = queueAt[tr.crane] = (queueAt[tr.crane] || 0) + 1; x = cx - 16 * k; }
      z = QUAY_LANE_Z; yaw = 0;
    } else if (tr.state === 'atYard') { x = tr.loc.x; z = tr.loc.z; yaw = 0; }
    else { const sp = POOL_SPOT(tr.spot); x = sp.x; z = sp.z; yaw = Math.PI / 2; }
    putTruck(x, z, yaw, tr.loaded, false);
  }
  const G = Sim.gate;
  G.queue.forEach((q, k) => { if (k >= 70) return; if (OFFGATE) putTruck(-560 - (k >> 1) * 17, 366 + (k & 1) * 6, 0, k % 3 === 0, true); else putTruck(GATE_LANE_X(GATE_LANES - 1) + 30 + (k >> 1) * 17, 365 + (k & 1) * 6, Math.PI, k % 3 === 0, true); });
  for (const x of G.visits) {
    if (x.state === 'in' || x.state === 'out') {
      if (t < x.t0) { if (OFFGATE) putTruck(-516, gateLaneZ(x.lane), 0, !x.pick, true); else putTruck(GATE_LANE_X(x.lane), 333, -Math.PI / 2, !x.pick, true); continue; }
      const [px, pz, yaw] = pathPoint(x.path, (t - x.t0) / (x.t1 - x.t0)); putTruck(px, pz, yaw, x.state === 'in' ? !x.pick : x.pick, true);
    } else if (x.state === 'yard') putTruck(x.tgt.x, x.tgt.z, 0, !x.pick, true);
  }
  cabIM.count = chIM.count = ldIM.count = n;
  [cabIM, chIM, ldIM].forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });

  // day / night
  const hr = ((t / 3600) % 24 + 24) % 24;
  const elev = Math.sin((hr - 6) / 12 * Math.PI), day = clamp(elev * 1.6 + 0.15, 0, 1);
  const az = (hr - 6) / 12 * Math.PI;
  sun.position.set(Math.cos(az) * 900, Math.max(80, elev * 900), 120 - Math.sin(az) * 300 + 400);
  sun.intensity = 0.12 + 1.25 * day; hemi.intensity = 0.28 + 0.55 * day;
  const sky = new THREE.Color(0x0a1520).lerp(new THREE.Color(0xb3d8ee), day);
  scene.background = sky; scene.fog.color.copy(sky);
  const night = 1 - day; lampMat.emissiveIntensity = 0.1 + night * 2.2; lampGlow.material.opacity = Math.max(0, night - 0.3) * 0.2;
  hemi.color.setHex(0xbfd8e6).lerp(new THREE.Color(0xffc68a), night * 0.5);

  // selection ring
  if (TW.sel) {
    const p = selPos(); if (p) { selRing.visible = true; selRing.position.set(p[0], 0.8, p[1]); selRing.scale.setScalar(p[2] * (1 + Math.sin(rt * 4) * 0.04)); } else selRing.visible = false;
  } else selRing.visible = false;
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Per-frame sync of sim → scene ================= */
  dummy = new THREE.Object3D(), tmpCol = new THREE.Color();
  STATUS_COL = { work: 0x5cc98a, travel: 0x57b6c9, idle: 0x8aa3a2, fault: 0xef6161 };
  vesselFill = v => clamp(v.fill0 * (1 - 0.92 * v.disDone / Math.max(1, v.discharge)) + 0.8 * v.loadDone / Math.max(1, v.load) * (1 - v.fill0 * 0.3), 0, 1);
}
