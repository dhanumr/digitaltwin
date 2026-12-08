/* Built-in static scene and land materials */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { LOC } from '../core/locations';
import { HALF, WD } from '../core/layout';
import { M, hemi, scene, sun } from './renderer';
import { land, water } from './terrain';

export let BUILTIN_STATIC, landTopMat, landPlainMat;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  BUILTIN_STATIC = scene.children.filter(o => ![hemi, sun, sun.target, water].includes(o));   // land slab, hinterland, road, fence, fenders, buildings, gate, light masts
  if (LOC.offshore) {
    // green verge between the terminal fence and the highway, and the grass patch by the eastern shore
    const grass = M(0x6f9a4f, { roughness: 1 });
    const verge = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 600, 4.6), grass); verge.rotation.x = -Math.PI / 2; verge.position.set(0, -0.3, 357.5); scene.add(verge);
    const tri = new THREE.Shape([new THREE.Vector2(HALF - 170, 2), new THREE.Vector2(HALF - 8, 2), new THREE.Vector2(HALF - 8, -40)].map(v => v));
    const patch = new THREE.Mesh(new THREE.ShapeGeometry(tri), grass); patch.rotation.x = -Math.PI / 2; patch.position.y = 0.08; scene.add(patch);
    const hedge = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M(0x3f7a35, { roughness: 1 }), 120), ho = new THREE.Object3D();
    for (let i = 0; i < 120; i++) { ho.position.set(-HALF - 200 + i * ((HALF * 2 + 400) / 120), 1.6, 357.5); ho.scale.set(2.6, 2, 1.8); ho.updateMatrix(); hedge.setMatrixAt(i, ho.matrix); }
    scene.add(hedge);
    const nT = 700, trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M(0x3f7a35, { roughness: 1 }), nT), o = new THREE.Object3D();
    for (let i = 0; i < nT; i++) { const s = 5 + Math.random() * 6; o.position.set(-1500 + Math.random() * 3000, s * 0.8, 436 + Math.random() * 220); o.scale.set(s, s * 0.9, s); o.updateMatrix(); trees.setMatrixAt(i, o.matrix); trees.setColorAt(i, new THREE.Color().setHSL(0.27 + Math.random() * 0.06, 0.45, 0.25 + Math.random() * 0.12)); }
    trees.castShadow = true; scene.add(trees);
    const nB = 220, city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M(0xffffff, { roughness: 0.7 }), nB);
    for (let i = 0; i < nB; i++) { const h = 15 + Math.pow(Math.random(), 2.5) * 140, w = 18 + Math.random() * 30; o.position.set(-1900 + Math.random() * 1700, h / 2, -WD - 1650 - Math.random() * 380); o.scale.set(w, h, w * (0.6 + Math.random() * 0.8)); o.updateMatrix(); city.setMatrixAt(i, o.matrix); city.setColorAt(i, new THREE.Color().setHSL(0.55, 0.05, 0.72 + Math.random() * 0.2)); }
    scene.add(city);
    const isle = new THREE.Mesh(new THREE.CylinderGeometry(1300, 1400, 4, 40), M(0x6a8f5a, { roughness: 1 })); isle.position.set(-1000, -1.2, -WD - 2400); scene.add(isle);
    for (const [x, h, r] of [[-1700, 340, 520], [-1000, 420, 640], [-300, 300, 480], [300, 220, 420]]) { const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 24), M(0x4f7a52, { roughness: 1 })); hill.position.set(x, h / 2, -WD - 2700); scene.add(hill); }
  }
  landTopMat = land.material[2], landPlainMat = M(0x3f474a, { roughness: 0.95 });
  TW.builtinShown = true;
}
