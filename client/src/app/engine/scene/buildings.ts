/* Buildings and the gate complex */
import * as THREE from 'three';
import { LOC } from '../core/locations';
import { GATE_LANES, GATE_LANE_X, GATE_PITCH, GX, OFFGATE, gateLaneZ } from '../core/layout';
import { M, box, scene } from './renderer';

export let BOX_COLORS_RAIL, booths;

// buildings
export function building(w?, h?, d?, x?, z?, col = 0xc9cdc8) { const m = new THREE.Mesh(box(w, h, d), M(col)); m.position.set(x, h / 2, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  BOX_COLORS_RAIL = [0x2f5d8c, 0x8f2d2a, 0x2c7a6b, 0xc9822c, 0xd9d6cf, 0x6b6f72];
  if (!LOC.offshore) { building(70, 18, 26, -250, 318, 0xd4d7d2); building(60, 5, 26, -250, 318 + 0.01, 0x3d6a7d).position.y = 20.5; building(90, 14, 34, 380, 312, 0xb9bdb6); }
  building(36, 9, 18, 40, 315, 0xd9d3c4);
  if (!LOC.offshore) {
    const canopy = building(140, 1.5, 22, GX, 330, 0xe6e9ea); canopy.position.y = 8;
    for (let i = 0; i < 11; i++) { const p = building(0.8, 8, 0.8, GATE_LANE_X(0) - 6 + i * 13, 320); const q = p.clone(); q.position.z = 340; scene.add(q); }
  } else {
    // gate complex like the photos: ridged (gabled) white roofs over the lanes, PENANGPORT sign with the P logo
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f5f5, roughness: 0.45, side: THREE.DoubleSide });
    const x0 = GATE_LANE_X(0) - 8, x1 = GATE_LANE_X(LOC.gateLanes - 1) + 8, split = GATE_LANE_X(Math.round(LOC.gateLanes * 0.7)) - 6.5;
    const gable = (xa, xb, zc, depth, h, rise) => {
      const len = xb - xa, half = depth / 2, slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
      for (const sgn of [-1, 1]) { const pnl = new THREE.Mesh(box(len, 0.35, slope), white); pnl.position.set((xa + xb) / 2, h + rise / 2, zc + sgn * half / 2); pnl.rotation.x = sgn * ang; pnl.castShadow = true; scene.add(pnl); }
      const fascia = new THREE.Mesh(box(len, 1.2, 0.3), white); fascia.position.set((xa + xb) / 2, h - 0.3, zc + half); scene.add(fascia);
    };
    gable(x0, split, 330, LOC.offshore ? 40 : 30, LOC.offshore ? 11 : 9, 3.6);   // main roof: a long row of canopies across the front
    gable(split + 2, x1 + 6, 328, LOC.offshore ? 34 : 26, LOC.offshore ? 10 : 8, 3.2);   // second, lower roof
    for (let i = 0; i <= LOC.gateLanes; i++) for (const z of [318, 342]) building(0.9, 9, 0.9, GATE_LANE_X(0) - GATE_PITCH / 2 + i * GATE_PITCH, z, 0xdfe3e4);
    // sign board on the front, facing the highway
    const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 128; const sg = sc.getContext('2d');
    sg.fillStyle = '#ffffff'; sg.fillRect(0, 0, 1024, 128);
    sg.fillStyle = '#f0a020'; sg.fillRect(40, 14, 22, 100); sg.beginPath(); sg.arc(78, 50, 36, -Math.PI / 2, Math.PI / 2); sg.lineTo(62, 86); sg.lineTo(62, 14); sg.fill();
    sg.fillStyle = '#ffffff'; sg.beginPath(); sg.arc(78, 50, 16, 0, Math.PI * 2); sg.fill(); sg.fillStyle = '#2a55a8'; sg.fillRect(62, 34, 14, 32);
    sg.fillStyle = '#1f4f9e'; sg.font = 'bold 84px "Barlow Condensed", Arial Narrow, sans-serif'; sg.textBaseline = 'middle'; sg.fillText('PENANGPORT', 140, 68);
    const st = new THREE.CanvasTexture(sc); st.encoding = THREE.sRGBEncoding;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(44, 5.5), new THREE.MeshBasicMaterial({ map: st })); sign.position.set((x0 + split) / 2, 13.5, 345.6); scene.add(sign);
    // yellow-hatched box junction in front of the gate
    const bc = document.createElement('canvas'); bc.width = bc.height = 512; const bg = bc.getContext('2d');
    bg.fillStyle = '#3b3f42'; bg.fillRect(0, 0, 512, 512); bg.strokeStyle = '#f2c81e'; bg.lineWidth = 9; bg.strokeRect(6, 6, 500, 500);
    for (let k = -512; k < 1024; k += 72) { bg.beginPath(); bg.moveTo(k, 0); bg.lineTo(k + 512, 512); bg.stroke(); bg.beginPath(); bg.moveTo(k + 512, 0); bg.lineTo(k, 512); bg.stroke(); }
    const bt = new THREE.CanvasTexture(bc); bt.encoding = THREE.sRGBEncoding;
    const box_ = new THREE.Mesh(new THREE.PlaneGeometry(40, 9), new THREE.MeshBasicMaterial({ map: bt })); box_.rotation.x = -Math.PI / 2; box_.position.set(x0 - 14, -0.25, 366); scene.add(box_);
    // PE No.1 booth in the yard behind the gate
    const pe = building(12, 3.4, 7, GX + 75, 278, 0xf4f4ef); const peBand = new THREE.Mesh(box(12.2, 0.9, 7.2), M(0xf2c81e)); peBand.position.set(GX + 75, 3.1, 278); scene.add(peBand);
    const peRoof = new THREE.Mesh(box(13, 0.4, 8), M(0x3d8fd0)); peRoof.position.set(GX + 75, 3.8, 278); scene.add(peRoof);
  }
  booths = new THREE.InstancedMesh(box(2.2, 3, 3), M(0x3d6a7d), GATE_LANES);
  for (let i = 0; i < GATE_LANES; i++) { const o = new THREE.Object3D(); if (OFFGATE) o.position.set(GX, 1.5, gateLaneZ(i) + 3); else o.position.set(GATE_LANE_X(i) + GATE_PITCH / 2 - 1, 1.5, 330); o.updateMatrix(); booths.setMatrixAt(i, o.matrix); } scene.add(booths);
}
