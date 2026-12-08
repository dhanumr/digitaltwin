/* Quay cranes */
import * as THREE from 'three';
import { LOC } from '../core/locations';
import { WD } from '../core/layout';
import { Sim } from '../sim/warmup';
import { M, box, scene } from './renderer';
import { boxGeo } from './containers';

export let craneGfx, craneBody, craneDark, craneBlue;

export function makeCrane() {
  const g = new THREE.Group();
  for (const sx of [-8, 8]) for (const z of [3, 30]) { const l = new THREE.Mesh(box(1.6, 46, 1.6), craneBody); l.position.set(sx, 23, z); l.castShadow = true; g.add(l); }
  for (const z of [3, 30]) { const sill = new THREE.Mesh(box(18, 1.5, 1.6), craneBody); sill.position.set(0, 14, z); g.add(sill); const bog = new THREE.Mesh(box(20, 2, 3), craneDark); bog.position.set(0, 1, z); g.add(bog); }
  for (const sx of [-8, 8]) { const portal = new THREE.Mesh(box(1.6, 1.6, 28.6), craneBody); portal.position.set(sx, 44, 16.5); g.add(portal); }
  const back = new THREE.Mesh(box(4, 3.2, 52), craneBody); back.position.set(0, 48, 22); back.castShadow = true; g.add(back);
  const house = new THREE.Mesh(box(12, 6, 12), craneBlue); house.position.set(0, 52.5, 40); house.castShadow = true; g.add(house);
  for (const sx of [-5, 5]) { const a1 = new THREE.Mesh(box(1, 26, 1), craneBody); a1.position.set(sx, 60, 10); a1.rotation.x = -0.32; g.add(a1); const a2 = new THREE.Mesh(box(1, 25, 1), craneBody); a2.position.set(sx, 60, 25); a2.rotation.x = 0.34; g.add(a2); }
  const pivot = new THREE.Group(); pivot.position.set(0, 48, -4); g.add(pivot);
  const boom = new THREE.Mesh(box(4, 3.2, 58), craneBody); boom.position.set(0, 0, -29); boom.castShadow = true; pivot.add(boom);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), new THREE.MeshStandardMaterial({ color: 0x5cc98a, emissive: 0x5cc98a, emissiveIntensity: 1 })); beacon.position.set(0, 73, 17); g.add(beacon);
  const trolley = new THREE.Group(); const tb = new THREE.Mesh(box(5.5, 2.6, 7), craneDark); trolley.add(tb);
  const cable = new THREE.Mesh(box(0.3, 1, 0.3), craneDark); cable.position.y = -0.5; trolley.add(cable);
  const spreader = new THREE.Group(); const sp = new THREE.Mesh(box(12.4, 0.8, 2.6), M(0xe3a72f)); spreader.add(sp);
  const carried = new THREE.Mesh(boxGeo, M(0x8f2d2a, { roughness: 0.6 })); carried.position.y = -1.7; spreader.add(carried);
  g.add(trolley, spreader); trolley.position.set(0, 45.4, 0);
  g.traverse(o => { o.userData.pick = g; });
  return { g, pivot, beacon, trolley, cable, spreader, carried, boomA: 1.25 };
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* quay cranes */
  craneGfx = [];
  craneBody = M(LOC.offshore ? 0xe6bf3a : 0xdfe3e2, { metalness: 0.3, roughness: 0.5 }), craneDark = M(0x2d3a40), craneBlue = M(0x2d6f8c, { metalness: 0.3 });
  Sim.cranes.forEach(c => { const cg = makeCrane(); cg.g.userData = { kind: 'crane', id: c.id }; cg.g.position.z = -WD; scene.add(cg.g); craneGfx.push(cg); });
}
