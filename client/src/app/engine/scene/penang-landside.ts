/* Penang landside details from the aerial photos */
import * as THREE from 'three';
import { LOC } from '../core/locations';
import { HALF } from '../core/layout';
import { M, box, scene } from './renderer';
import { BOX_COLORS_RAIL } from './buildings';

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  // Penang landside details seen in the aerial photos: port office building, white-roof CFS warehouses, rail line with a container train
  if (LOC.offshore) {
    // Penang Port office: 8 storeys, cream with window rows and a dark vertical stair strip, green roof garden,
    // rooftop control tower, red ground-floor awning and the PENANGPORT sign; by the seawall, west of the gate
    const fc = document.createElement('canvas'); fc.width = 512; fc.height = 512; const fg = fc.getContext('2d');
    fg.fillStyle = '#efe9d8'; fg.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 8; r++) { const y = 40 + r * 56; fg.fillStyle = '#4c5560'; for (let c = 0; c < 12; c++) fg.fillRect(20 + c * 40, y, 30, 22); fg.fillStyle = '#d7cfb8'; fg.fillRect(0, y + 30, 512, 4); }
    fg.fillStyle = '#9a2c25'; fg.fillRect(0, 486, 512, 26);
    const ft = new THREE.CanvasTexture(fc); ft.encoding = THREE.sRGBEncoding;
    const sc2 = document.createElement('canvas'); sc2.width = 256; sc2.height = 512; const sg2 = sc2.getContext('2d');
    sg2.drawImage(fc, 0, 0, 256, 512); sg2.fillStyle = '#3a4048'; sg2.fillRect(96, 30, 22, 452); sg2.fillRect(128, 30, 22, 452);
    const ft2 = new THREE.CanvasTexture(sc2); ft2.encoding = THREE.sRGBEncoding;
    const fLong = new THREE.MeshStandardMaterial({ map: ft2, roughness: 0.7 }), fShort = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.7 }), roof = M(0x6c9b4e);
    const OX = -HALF + 72, OZ = 292;   // NBCT site map: Administration Building facing the main road, parking in front, gate complex to its east
    const office = new THREE.Mesh(box(72, 34, 38), [fShort, fShort, roof, roof, fLong, fLong]); office.position.set(OX, 17, OZ); office.castShadow = office.receiveShadow = true; scene.add(office);
    const plant = new THREE.Mesh(box(14, 3, 10), M(0xd9d9d4)); plant.position.set(OX + 20, 35.5, OZ + 6); scene.add(plant);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 6, 12), M(0xf0f0ec)); stem.position.set(OX - 12, 37, OZ - 4); scene.add(stem);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6, 4.6, 4, 8), new THREE.MeshStandardMaterial({ color: 0x3f7f9c, roughness: 0.2, metalness: 0.5 })); cab.position.set(OX - 12, 42, OZ - 4); scene.add(cab);
    const cabTop = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 1, 8), M(0xf4f4f0)); cabTop.position.set(OX - 12, 44.5, OZ - 4); scene.add(cabTop);
    const awning = new THREE.Mesh(box(74, 0.5, 4), M(0xa8322b)); awning.position.set(OX, 3.6, OZ + 20.5); awning.rotation.x = 0.25; scene.add(awning);
    const osc = document.createElement('canvas'); osc.width = 512; osc.height = 96; const og = osc.getContext('2d'); og.fillStyle = '#1f4f9e'; og.font = 'bold 70px "Barlow Condensed", Arial Narrow, sans-serif'; og.textBaseline = 'middle'; og.fillText('PENANGPORT', 70, 52); og.fillStyle = '#f0a020'; og.fillRect(8, 10, 14, 76); og.beginPath(); og.arc(30, 36, 24, -Math.PI / 2, Math.PI / 2); og.fill();
    const ost = new THREE.CanvasTexture(osc); ost.encoding = THREE.sRGBEncoding;
    const oSign = new THREE.Mesh(new THREE.PlaneGeometry(40, 7.5), new THREE.MeshBasicMaterial({ map: ost, transparent: true })); oSign.position.set(OX, 36.5, OZ + 19.2); scene.add(oSign);
    // CFS warehouses with white barrel-vault roofs
    const wall = M(0xd9dcd8), roofW = new THREE.MeshStandardMaterial({ color: 0xf4f6f6, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
    for (const [x, len] of [[150, 110]]) {
      const depth = 40, wallH = 9;
      const body = new THREE.Mesh(box(len, wallH, depth), wall); body.position.set(x, wallH / 2, 312); body.castShadow = body.receiveShadow = true; scene.add(body);
      for (const dz of [-depth / 4, depth / 4]) {
        const vault = new THREE.Mesh(new THREE.CylinderGeometry(depth / 4, depth / 4, len, 24, 1, true, 0, Math.PI), roofW);
        vault.rotation.z = Math.PI / 2; vault.rotation.y = 0; vault.position.set(x, wallH, 312 + dz); vault.castShadow = true; scene.add(vault);
      }
      const apron = new THREE.Mesh(box(len, 1.2, 6), M(0xb8bcbc)); apron.position.set(x, 0.6, 312 - depth / 2 - 3); scene.add(apron);   // loading dock
    }
    // rail line along the landside edge: two tracks with sleepers, and a container train on the outer track
    const RZ = [345.5, 350.5], rx0 = -330, rx1 = HALF - 12, rlen = rx1 - rx0;   // rail starts east of the gate complex
    const ballast = new THREE.Mesh(box(rlen, 0.4, 11), M(0x5a5550, { roughness: 1 })); ballast.position.set((rx0 + rx1) / 2, 0.2, 348); ballast.receiveShadow = true; scene.add(ballast);
    const steel = M(0xa9adb0, { metalness: 0.6, roughness: 0.4 });
    for (const z of RZ) for (const dz of [-0.75, 0.75]) { const r = new THREE.Mesh(box(rlen, 0.25, 0.18), steel); r.position.set((rx0 + rx1) / 2, 0.55, z + dz); scene.add(r); }
    const nSl = Math.floor(rlen / 1.6) * 2, sl = new THREE.InstancedMesh(box(0.35, 0.18, 2.6), M(0x4a3f36), nSl); let k = 0;
    for (const z of RZ) for (let i = 0; i < nSl / 2; i++) { const o = new THREE.Object3D(); o.position.set(rx0 + i * 1.6, 0.45, z); o.updateMatrix(); sl.setMatrixAt(k++, o.matrix); }
    scene.add(sl);
    const nW = 26, wag = new THREE.InstancedMesh(box(13.6, 1.2, 2.7), M(0x3b2f2a), nW), cont = new THREE.InstancedMesh(box(12.1, 2.6, 2.44), M(0xffffff, { roughness: 0.6 }), nW);
    const loco = new THREE.Mesh(box(18, 4.2, 3), M(0x2a4f9a)); loco.position.set(rx0 + 30, 2.7, RZ[1]); loco.castShadow = true; scene.add(loco);
    for (let i = 0; i < nW; i++) {
      const o = new THREE.Object3D(); o.position.set(rx0 + 50 + i * 14.4, 1.2, RZ[1]); o.updateMatrix(); wag.setMatrixAt(i, o.matrix);
      o.position.y = 3.1; o.updateMatrix(); cont.setMatrixAt(i, o.matrix); cont.setColorAt(i, new THREE.Color(BOX_COLORS_RAIL[i % BOX_COLORS_RAIL.length]));
    }
    wag.castShadow = cont.castShadow = true; scene.add(wag, cont);
    // elevated highway (flyover) running past the gate, as in the photos
    const conc = M(0xbfc2bd, { roughness: 0.9 }), asph = M(0x4a4f52, { roughness: 0.9 });
    const FZ = 414, fx0 = -1250, fx1 = 520, deckY = 10;
    const deck = new THREE.Mesh(box(fx1 - fx0, 1.4, 24), [conc, conc, asph, conc, conc, conc]); deck.position.set((fx0 + fx1) / 2, deckY, FZ); deck.castShadow = deck.receiveShadow = true; scene.add(deck);
    for (const dz of [-12.2, 12.2]) { const par = new THREE.Mesh(box(fx1 - fx0, 1.2, 0.5), conc); par.position.set((fx0 + fx1) / 2, deckY + 1.3, FZ + dz); scene.add(par); }
    for (let x = fx0 + 20; x < fx1; x += 42) { const col = new THREE.Mesh(box(3, deckY, 9), conc); col.position.set(x, deckY / 2 - 0.7, FZ); col.castShadow = true; scene.add(col); }
    const rampLen = 220, ramp = new THREE.Mesh(box(rampLen, 1.4, 24), [conc, conc, asph, conc, conc, conc]);
    ramp.position.set(fx1 + rampLen / 2 * Math.cos(Math.atan(deckY / rampLen)), deckY / 2, FZ); ramp.rotation.z = -Math.atan(deckY / rampLen); ramp.castShadow = true; scene.add(ramp);
    const fdash = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 0.4), new THREE.MeshBasicMaterial({ color: 0xe8e2c8 }), 150);
    for (let i = 0; i < 150; i++) { const o2 = new THREE.Object3D(); o2.rotation.x = -Math.PI / 2; o2.position.set(fx0 + 10 + i * 11.7, deckY + 0.72, FZ); o2.updateMatrix(); fdash.setMatrixAt(i, o2.matrix); }
    scene.add(fdash);
    // the highway outside the fence gets lane markings
    const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 0.4), new THREE.MeshBasicMaterial({ color: 0xe8e2c8 }), 260);
    for (let i = 0; i < 260; i++) { const o = new THREE.Object3D(); o.rotation.x = -Math.PI / 2; o.position.set(-1300 + i * 10, -0.35, 372); o.updateMatrix(); dash.setMatrixAt(i, o.matrix); }
    scene.add(dash);
  }
}
