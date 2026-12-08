/* Container stacks and yard heatmap */
import * as THREE from 'three';
import { BAYS, BLK_CAP, BLK_DEP, BLK_LEN, ROWS, TIERS } from '../core/layout';
import { Sim } from '../sim/warmup';
import { M, box, scene } from './renderer';

export let BOX_COLORS, boxGeo, boxMat, seedR, rnd, blockGfx, heatMat, heatGeo;

export function shuffleSlots(n?, tiers?, rand?) { const per = n / tiers, out = []; for (let t = 0; t < tiers; t++) { const a = Array.from({ length: per }, (_, i) => i + t * per); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } out.push(...a); } return out; }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* containers */
  BOX_COLORS = [0x8f2d2a, 0x2f5d8c, 0x2c7a6b, 0xc9822c, 0x6b6f72, 0xd9d6cf, 0x7a3e6a, 0x3a7d3a, 0x9c4f23, 0x225577, 0xb8a13a];
  boxGeo = box(12.1, 2.55, 2.4);
  boxMat = M(0xffffff, { roughness: 0.6 });
  seedR = 7; rnd = () => (seedR = (seedR * 16807) % 2147483647) / 2147483647;
  blockGfx = [];
  heatMat = []; heatGeo = new THREE.PlaneGeometry(BLK_LEN + 8, BLK_DEP + 10);
  Sim.blocks.forEach((b, bi) => {
    const im = new THREE.InstancedMesh(boxGeo, boxMat, BLK_CAP); im.castShadow = true; im.receiveShadow = true;
    const order = shuffleSlots(BLK_CAP, TIERS, rnd); const o = new THREE.Object3D(); const col = new THREE.Color();
    order.forEach((slot, k) => {
      const tier = Math.floor(slot / (BAYS * ROWS)), r = slot % (BAYS * ROWS), bay = r % BAYS, row = Math.floor(r / BAYS);
      o.position.set(b.cx - BAYS * 6.2 + 6.2 + bay * 12.4, 1.3 + tier * 2.6, b.cz - ROWS * 1.3 + 1.3 + row * 2.6); o.updateMatrix(); im.setMatrixAt(k, o.matrix);
      im.setColorAt(k, col.setHex(BOX_COLORS[Math.floor(rnd() * BOX_COLORS.length)]).multiplyScalar(0.8 + rnd() * 0.3));
    });
    im.count = b.fill; im.userData = { kind: 'block', id: b.id }; scene.add(im);
    const hm = new THREE.MeshBasicMaterial({ color: 0x5cc98a, transparent: true, opacity: 0.55, depthWrite: false });
    const heat = new THREE.Mesh(heatGeo, hm); heat.rotation.x = -Math.PI / 2; heat.position.set(b.cx, 0.3, b.cz); heat.visible = false; heat.renderOrder = 2; scene.add(heat);
    const hit = new THREE.Mesh(box(BLK_LEN, 14, BLK_DEP + 6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(b.cx, 7, b.cz); hit.userData = { kind: 'block', id: b.id }; scene.add(hit);
    // RTG
    const rtg = new THREE.Group(); const yel = M(0xe3a72f, { metalness: 0.3 });
    for (const sx of [-4, 4]) for (const sz of [-1, 1]) { const leg = new THREE.Mesh(box(1, 19, 1), yel); leg.position.set(sx, 9.5, sz * 13); rtg.add(leg); }
    for (const sx of [-4, 4]) { const beam = new THREE.Mesh(box(1.2, 1.6, 28), yel); beam.position.set(sx, 19.5, 0); beam.castShadow = true; rtg.add(beam); }
    const cab = new THREE.Mesh(box(9.5, 2.5, 4), M(0x3b3f41)); cab.position.set(0, 20.5, 0); rtg.add(cab);
    rtg.position.set(b.cx, 0, b.cz); scene.add(rtg);
    blockGfx.push({ im, heat, hm, rtg, cab, phase: rnd() * 10, shown: -1 });
  });
}
