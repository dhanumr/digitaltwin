/* Vessels (created on demand) */
import * as THREE from 'three';
import { M, box, scene } from './renderer';
import { BOX_COLORS, boxGeo, boxMat, rnd, shuffleSlots } from './containers';
import { mkLabel } from './labels';

export let vesselGfx, hullMat, bootMat, superMat, deckMat;

export function makeVessel(v?) {
  const L = v.loa, B = v.beam, g = new THREE.Group();
  const sh = new THREE.Shape(); const bowS = L * 0.17;
  sh.moveTo(-L / 2, -B / 2); sh.lineTo(L / 2 - bowS, -B / 2); sh.quadraticCurveTo(L / 2 - 2, -B * 0.42, L / 2, 0); sh.quadraticCurveTo(L / 2 - 2, B * 0.42, L / 2 - bowS, B / 2); sh.lineTo(-L / 2 + 4, B / 2); sh.lineTo(-L / 2, B / 2 - 4); sh.closePath();
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 14, bevelEnabled: false }), [hullMat, hullMat]); hull.rotation.x = -Math.PI / 2; hull.position.y = -3; hull.castShadow = hull.receiveShadow = true; g.add(hull);
  const boot = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 2, bevelEnabled: false }), bootMat); boot.rotation.x = -Math.PI / 2; boot.position.y = -3.2; boot.scale.set(1.004, 1.01, 1); g.add(boot);
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(sh), deckMat); deck.rotation.x = -Math.PI / 2; deck.position.y = 11.05; g.add(deck);
  const supX = -L / 2 + 0.2 * L;
  const sup = new THREE.Mesh(box(12, 22, B - 4), superMat); sup.position.set(supX, 22, 0); sup.castShadow = true; g.add(sup);
  const wing = new THREE.Mesh(box(6, 2, B + 2), superMat); wing.position.set(supX + 2, 32, 0); g.add(wing);
  const fun = new THREE.Mesh(box(7, 10, 6), M(0x1d3c5a)); fun.position.set(-L / 2 + 12, 20, 0); g.add(fun);
  const bayStart = -L / 2 + 0.2 * L + 10, bayEnd = L / 2 - bowS + 6; const bays = Math.max(4, Math.floor((bayEnd - bayStart) / 13));
  const rows = Math.floor((B - 3) / 2.5), tiers = 5, cap = bays * rows * tiers;
  const im = new THREE.InstancedMesh(boxGeo, boxMat, cap); im.castShadow = true;
  const o = new THREE.Object3D(), col = new THREE.Color();
  const order = shuffleSlots(cap, tiers, rnd);
  order.forEach((slot, k) => {
    const tier = Math.floor(slot / (bays * rows)), r = slot % (bays * rows), bay = r % bays, row = Math.floor(r / bays);
    o.position.set(bayStart + 6.5 + bay * 13, 12.4 + tier * 2.6, -rows * 1.25 + 1.25 + row * 2.5); o.updateMatrix(); im.setMatrixAt(k, o.matrix);
    im.setColorAt(k, col.setHex(BOX_COLORS[Math.floor(rnd() * BOX_COLORS.length)]).multiplyScalar(0.8 + rnd() * 0.3));
  });
  g.add(im);
  g.traverse(x => { x.userData.pick = g; }); g.userData = { kind: 'vessel', id: v.id };
  scene.add(g);
  const lbl = mkLabel('v');
  return { g, im, cap, lbl };
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* vessels (created on demand) */
  vesselGfx = new Map();
  hullMat = M(0x1f2f3d, { roughness: 0.6 }), bootMat = M(0x7a2723), superMat = M(0xf0f0ea), deckMat = M(0x4b5558);
}
