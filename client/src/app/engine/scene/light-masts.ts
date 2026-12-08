/* Light masts */
import * as THREE from 'three';
import { CORRIDORS, HALF, MAIN_Z, NORTH_Z, WD } from '../core/layout';
import { M, box, scene } from './renderer';

export let lampMat, mastGeo, headGeo, mastPos, lampGlow;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  // light masts
  lampMat = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb347, emissiveIntensity: 0.1 });
  mastGeo = new THREE.CylinderGeometry(0.45, 0.7, 34, 6), headGeo = box(5, 1.2, 5);
  mastPos = [];
  CORRIDORS.forEach(x => [MAIN_Z + 2, 170, NORTH_Z - 2].forEach(z => mastPos.push([x + 3, z])));
  { const k = Math.floor((HALF - 60) / 115); for (let i = -k; i <= k; i++) { mastPos.push([i * 115, 44]); if (WD) mastPos.push([i * 115 + 57, -WD + 44]); } }
  for (const [x, z] of mastPos) { const m = new THREE.Mesh(mastGeo, M(0x8d9496)); m.position.set(x, 17, z); scene.add(m); const h = new THREE.Mesh(headGeo, lampMat); h.position.set(x, 34.5, z); scene.add(h); }
  lampGlow = new THREE.InstancedMesh(new THREE.CircleGeometry(24, 24), new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), mastPos.length);
  mastPos.forEach(([x, z], i) => { const o = new THREE.Object3D(); o.rotation.x = -Math.PI / 2; o.position.set(x, 0.15, z); o.updateMatrix(); lampGlow.setMatrixAt(i, o.matrix); }); scene.add(lampGlow);
}
