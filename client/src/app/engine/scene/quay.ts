/* Fender line, offshore wharf and causeways */
import * as THREE from 'three';
import { BERTHS, CAUSEWAYS, HALF, QUAY_LANE_Z, WD } from '../core/layout';
import { QUAY_OUT_Z } from '../sim/routing';
import { M, box, renderer, scene } from './renderer';

export let NF, fenders;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  // fender line & bollards
  NF = Math.floor((HALF * 2 - 20) / 9.4) + 1;
  fenders = new THREE.InstancedMesh(box(2, 3, 1.4), M(0x111111), NF);
  for (let i = 0; i < NF; i++) { const o = new THREE.Object3D(); o.position.set(-(HALF - 10) + i * 9.4, -2, -5.6 - WD); o.updateMatrix(); fenders.setMatrixAt(i, o.matrix); } scene.add(fenders);
  if (WD) {
    // offshore wharf deck with crane rails and lanes, plus the causeways back to the yard
    const cv = document.createElement('canvas'); cv.width = Math.round(HALF * 4); cv.height = 104; const g = cv.getContext('2d'), s2 = 2, X = x => (x + HALF) * s2, Z = z => (z + 5) * s2;
    g.fillStyle = '#c4c6c1'; g.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * cv.width, Math.random() * cv.height, 3, 3); }
    g.strokeStyle = '#a6adaf'; g.lineWidth = 3; [3, 30].forEach(z => { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(cv.width, Z(z)); g.stroke(); });
    g.setLineDash([24, 18]); g.strokeStyle = 'rgba(240,215,120,.75)'; g.lineWidth = 2; [11, 21].forEach(z => { g.beginPath(); g.moveTo(X(-(HALF - 10)), Z(z)); g.lineTo(X(HALF - 10), Z(z)); g.stroke(); }); g.setLineDash([]);
    g.fillStyle = '#ecE6cc'; g.font = 'bold 30px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center';
    BERTHS.forEach(b => { g.fillText(b.id, X(b.x), Z(42)); g.fillRect(X(b.x - b.len / 2) + 2, Z(36), 4, 14); });
    g.fillStyle = 'rgba(30,60,110,.8)'; g.font = 'bold 34px "Barlow Condensed", Arial Narrow, sans-serif'; g.fillText('ZONE 1 · WHARF', X(-HALF + 140), Z(42));
    const wt = new THREE.CanvasTexture(cv); wt.encoding = THREE.sRGBEncoding; wt.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const side = M(0x3a4245), deck = new THREE.Mesh(box(HALF * 2, 6, 52), [side, side, new THREE.MeshStandardMaterial({ map: wt, roughness: 0.9 }), side, side, side]);
    deck.position.set(0, -3, -WD + 21); deck.receiveShadow = true; scene.add(deck);
    // stepped outline like the photo: a wider landward deck on the eastern section, and a finger pier at the west end
    const pale = M(0xc4c6c1, { roughness: 0.9 });
    const ext = new THREE.Mesh(box(HALF * 0.75, 6, 34), [side, side, pale, side, side, side]); ext.position.set(HALF * 0.625, -3, -WD + 63); ext.receiveShadow = true; scene.add(ext);
    const pier = new THREE.Mesh(box(140, 6, 22), [side, side, pale, side, side, side]); pier.position.set(-HALF - 70, -3, -WD + 10); pier.receiveShadow = true; scene.add(pier);
    const pierHead = new THREE.Mesh(box(26, 6, 70), [side, side, pale, side, side, side]); pierHead.position.set(-HALF - 150, -3, -WD + 10); scene.add(pierHead);
    for (const dx of [-10, 10]) { const dolphin = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 6, 10), side); dolphin.position.set(-HALF - 150 + dx, -3, -WD - 40); scene.add(dolphin); }
    for (let i = 0; i < 26; i++) { const pile = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 6, 8), side); pile.position.set(-HALF + 20 + i * (HALF * 2 - 40) / 25, -4, -WD + 47); scene.add(pile); }
    const cwMat = new THREE.MeshStandardMaterial({ color: 0x5b6366, roughness: 0.9 }), len = WD - 50;
    for (const x of CAUSEWAYS) {
      const c = new THREE.Mesh(box(22, 4, len), [side, side, cwMat, side, side, side]); c.position.set(x, -2, -WD + 46 + len / 2); c.receiveShadow = true; scene.add(c);
      for (const sx of [-11, 11]) { const rail = new THREE.Mesh(box(0.4, 1.1, len), M(0xb9c1c4)); rail.position.set(x + sx, 0.55, -WD + 46 + len / 2); scene.add(rail); }
    }
    // painted one-way arrows: out to the wharf on the east lane of each causeway, back on the west lane
    const arrowGeo = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 4), new THREE.Vector2(3, -2), new THREE.Vector2(0, -0.5), new THREE.Vector2(-3, -2)]));
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xf6f3e8 });
    for (const x of CAUSEWAYS) for (let z = -WD + 70; z < -20; z += 45) for (const dir of [1, -1]) {
      const a = new THREE.Mesh(arrowGeo, arrowMat); a.rotation.x = -Math.PI / 2; a.rotation.z = dir > 0 ? 0 : Math.PI; a.position.set(x + dir * 5, 0.12, z + (dir > 0 ? 0 : 20)); scene.add(a);
    }
    for (let x = -HALF + 40; x < HALF - 20; x += 60) for (const [z, rz] of [[QUAY_LANE_Z, Math.PI / 2], [QUAY_OUT_Z, Math.PI / 2]]) {   // both wharf lanes run west
      const a = new THREE.Mesh(arrowGeo, arrowMat); a.rotation.x = -Math.PI / 2; a.rotation.z = rz; a.position.set(x, 0.12, z); scene.add(a);
    }
  }
}
