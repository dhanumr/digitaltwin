/* Penang site features from the NBCT site map */
import * as THREE from 'three';
import { LOC } from '../core/locations';
import { HALF, WD } from '../core/layout';
import { M, box, scene } from './renderer';
import { BOX_COLORS_RAIL } from './buildings';

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  if (LOC.offshore) {
    // blue-roof parking in front of the Administration Building, rows parallel to it (NBCT site map)
    const blue = M(0x3d8fd0, { roughness: 0.5 }), post = M(0xc8ccce), px0 = -HALF + 6, plen = 58;
    const rowsZ = [323, 332, 341];
    for (const z of rowsZ) {
      const roof = new THREE.Mesh(box(plen, 0.5, 5), blue); roof.position.set(px0 + plen / 2, 3, z); roof.castShadow = true; scene.add(roof);
      for (const dx of [2, plen / 3, plen * 2 / 3, plen - 2]) { const pp = new THREE.Mesh(box(0.35, 3, 0.35), post); pp.position.set(px0 + dx, 1.5, z - 2); scene.add(pp); }
    }
    const cars = new THREE.InstancedMesh(box(2, 1.4, 4.2), M(0xffffff, { roughness: 0.4, metalness: 0.4 }), 66), co = new THREE.Object3D();
    for (let i = 0; i < 66; i++) { co.position.set(px0 + 2 + (i % 22) * 2.6, 0.75, rowsZ[Math.floor(i / 22)]); co.updateMatrix(); cars.setMatrixAt(i, co.matrix); cars.setColorAt(i, new THREE.Color([0xf2f2f2, 0x222222, 0x9aa2a8, 0xb03030, 0x2f5d8c][i % 5])); }
    scene.add(cars);
    // rock revetment along the west shore, curving round the corner by the main road
    const rockM = M(0xc9b88f, { roughness: 1 });
    const revW = new THREE.Mesh(box(8, 5, 300), rockM); revW.position.set(-HALF - 4, -3.2, 145); scene.add(revW);
    const wall = new THREE.Mesh(box(0.8, 3, 270), M(0xe2e0d8)); wall.position.set(-HALF + 1, 1.5, 145); wall.castShadow = true; scene.add(wall);
    const cr = 62, ccx = -HALF, ccz = 300;
    const crev = new THREE.Mesh(new THREE.CylinderGeometry(cr + 6, cr + 8, 5, 40, 1, false, Math.PI, Math.PI), rockM); crev.position.set(ccx, -3.2, ccz); scene.add(crev);
    const cpad = new THREE.Mesh(new THREE.CylinderGeometry(cr, cr, 6, 40, 1, false, Math.PI, Math.PI), M(0xb7b9b3, { roughness: 0.95 })); cpad.position.set(ccx, -3, ccz); cpad.receiveShadow = true; scene.add(cpad);
    const ctrees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M(0x3f7a35, { roughness: 1 }), 12);
    for (let i = 0; i < 12; i++) { const a = Math.PI * (0.6 + i * 0.07); co.position.set(ccx + Math.sin(a) * (cr - 10), 4, ccz + Math.cos(a) * (cr - 10)); co.scale.set(4.5, 4.5, 4.5); co.updateMatrix(); ctrees.setMatrixAt(i, co.matrix); }
    co.scale.set(1, 1, 1); scene.add(ctrees);
    // floating mosque on its walkway off the curved seawall at the west corner
    const mw = M(0xf4f4f0, { roughness: 0.6 });
    const MX = -HALF - 98, MZ = 322;   // close to the curved seawall, beside the parking, on a short walkway
    const wx0 = ccx - cr * 0.97, wz0 = ccz + 14, wx1 = MX + 23, wz1 = MZ, wl = Math.hypot(wx1 - wx0, wz1 - wz0);
    const walk = new THREE.Mesh(box(wl, 1.2, 7), M(0xd8d4c8)); walk.position.set((wx0 + wx1) / 2, 0.4, (wz0 + wz1) / 2); walk.rotation.y = -Math.atan2(wz1 - wz0, wx1 - wx0); scene.add(walk);
    for (let i = 1; i < 5; i++) { const t = i / 5, pl = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 4, 6), M(0x8a8a86)); pl.position.set(wx0 + (wx1 - wx0) * t, -1.6, wz0 + (wz1 - wz0) * t); scene.add(pl); }
    const deckM = new THREE.Mesh(box(46, 2, 40), M(0xd8d4c8)); deckM.position.set(MX, 0, MZ); scene.add(deckM);
    const hall = new THREE.Mesh(box(26, 10, 26), mw); hall.position.set(MX, 6, MZ); hall.castShadow = true; scene.add(hall);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mw); dome.position.set(MX, 11, MZ); dome.castShadow = true; scene.add(dome);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.8, 4, 8), M(0xd9b44a)); tip.position.set(MX, 22, MZ); scene.add(tip);
    const minaret = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 34, 12), mw); minaret.position.set(MX - 17, 17, MZ - 17); minaret.castShadow = true; scene.add(minaret);
    const mcap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6, 12), mw); mcap.position.set(MX - 17, 37, MZ - 17); scene.add(mcap);
    // east side, from the water to the main road: CFS / Empty Depot, Maintenance & Workshop, Equipment Parking
    const ex = 493, whiteR = new THREE.MeshStandardMaterial({ color: 0xf2f4f4, roughness: 0.45, side: THREE.DoubleSide });
    const cfs = new THREE.Mesh(box(56, 9, 70), M(0xd9dcd8)); cfs.position.set(ex, 4.5, 60); cfs.castShadow = cfs.receiveShadow = true; scene.add(cfs);
    for (const dx of [-14, 14]) { const g2 = new THREE.Group(), v = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 70, 20, 1, true, 0, Math.PI), whiteR); v.rotation.z = Math.PI / 2; g2.add(v); g2.rotation.y = Math.PI / 2; g2.position.set(ex + dx, 9, 60); scene.add(g2); }
    const emptyStack = new THREE.InstancedMesh(box(12.1, 2.55, 2.4), M(0xffffff, { roughness: 0.6 }), 48);
    for (let i = 0; i < 48; i++) { co.position.set(ex - 18 + (i % 4) * 12.4, 1.3 + Math.floor(i / 16) * 2.6, 103 + Math.floor((i % 16) / 4) * 2.6); co.updateMatrix(); emptyStack.setMatrixAt(i, co.matrix); emptyStack.setColorAt(i, new THREE.Color(BOX_COLORS_RAIL[i % BOX_COLORS_RAIL.length])); }
    scene.add(emptyStack);
    const shop = new THREE.Mesh(box(54, 12, 56), [M(0xc9ccc8), M(0xc9ccc8), M(0x3f6f9a), M(0xc9ccc8), M(0xc9ccc8), M(0xc9ccc8)]); shop.position.set(ex, 6, 165); shop.castShadow = shop.receiveShadow = true; scene.add(shop);
    for (let k = 0; k < 4; k++) { const door = new THREE.Mesh(box(0.3, 8, 10), M(0x5a6064)); door.position.set(ex - 27.2, 4, 145 + k * 13); scene.add(door); }
    const eqPad = new THREE.Mesh(new THREE.PlaneGeometry(64, 60), M(0x9a9d97)); eqPad.rotation.x = -Math.PI / 2; eqPad.position.set(ex, 0.06, 262); scene.add(eqPad);
    const yellowM = M(0xe0a72a, { metalness: 0.3 }), eq = new THREE.InstancedMesh(box(4.5, 4.2, 9), yellowM, 14);
    for (let i = 0; i < 14; i++) { co.position.set(ex - 24 + (i % 7) * 8, 2.1, 245 + Math.floor(i / 7) * 30); co.updateMatrix(); eq.setMatrixAt(i, co.matrix); }
    eq.castShadow = true; scene.add(eq);
    // perimeter towers with CCTV around the terminal boundary and the wharf
    const towerM = M(0xd8382f), towerW = M(0xf4f4f0), headM = new THREE.MeshStandardMaterial({ color: 0x0f2e36, emissive: 0x57b6c9, emissiveIntensity: 0.8 });
    const towerPos = [[-500, -2], [-250, -2], [0, -2], [250, -2], [500, -2], [HALF - 4, 90], [HALF - 4, 210], [HALF - 4, 330], [-200, 353], [120, 353], [420, 353], [-HALF + 4, 60], [-HALF + 4, 180], [-HALF + 30, -WD + 30], [HALF - 30, -WD + 30], [0, -WD - 2]];
    for (const [x, z] of towerPos) {
      for (let k = 0; k < 6; k++) { const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 3, 8), k % 2 ? towerW : towerM); seg.position.set(x, 1.5 + k * 3, z); scene.add(seg); }
      const cabn = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.6, 2.6, 8), towerM); cabn.position.set(x, 19.3, z); scene.add(cabn);
      const cam_ = new THREE.Mesh(box(1.6, 1, 2.4), headM); cam_.position.set(x, 21.2, z); scene.add(cam_);
    }
  }
}
