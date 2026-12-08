/* Selection ring */
import * as THREE from 'three';
import { scene } from './renderer';

export let selRing;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* selection ring */
  selRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 64), new THREE.MeshBasicMaterial({ color: 0xf0a93c, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  selRing.rotation.x = -Math.PI / 2; selRing.visible = false; selRing.renderOrder = 5; scene.add(selRing);
}
