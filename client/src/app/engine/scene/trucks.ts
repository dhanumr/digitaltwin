/* Trucks: instanced terminal prime movers and external hauliers */
import * as THREE from 'three';
import { M, box, scene } from './renderer';
import { BOX_COLORS, boxGeo } from './containers';

export let MAXT, cabIM, chIM, ldIM;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* trucks: instanced (terminal prime movers + external hauliers) */
  MAXT = 260;
  cabIM = new THREE.InstancedMesh(box(3.2, 3.2, 2.7), M(0xffffff, { roughness: 0.5 }), MAXT);
  chIM = new THREE.InstancedMesh(box(12.8, 0.9, 2.5), M(0x26292b), MAXT);
  ldIM = new THREE.InstancedMesh(boxGeo, M(0xffffff, { roughness: 0.6 }), MAXT);
  [cabIM, chIM, ldIM].forEach(m => { m.castShadow = true; m.frustumCulled = false; scene.add(m); });
  for (let i = 0; i < MAXT; i++) ldIM.setColorAt(i, new THREE.Color(BOX_COLORS[i % BOX_COLORS.length]));
}
