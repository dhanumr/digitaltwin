/* Water, land, roads and fences */
import * as THREE from 'three';
import { BAYS, BERTHS, BLK_DEP, BLK_LEN, BLOCK_X, BLOCK_Z, CORRIDORS, GATE_AX, GATE_LANES, GATE_LANE_X, GATE_PITCH, GX, HALF, MAIN_Z, NORTH_Z, OFFGATE, POOL_SPOT, QUAY_LANE_Z, ROWS, YARD_ZONES, YARD_ZONE_NAMES, gateLaneZ } from '../core/layout';
import { M, box, renderer, scene } from './renderer';

export let water, land, hinter, road, fenceMat, fence;

// land with a painted plan texture
export function landTexture() {
  const W = Math.round(HALF * 4), H = 720, s = 2; // 0.5 m per px; covers x -HALF..HALF, z -5..355
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const X = x => (x + HALF) * s, Z = z => (z + 5) * s;
  g.fillStyle = '#a9aca5'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(60,60,55,${Math.random() * 0.05})`; g.fillRect(Math.random() * W, Math.random() * H, 3, 3); }
  g.fillStyle = '#c3c5bf'; g.fillRect(0, Z(-5), W, Z(46) - Z(-5));              // concrete apron
  g.fillStyle = '#2c3336'; g.fillRect(0, Z(0), W, 4);
  g.strokeStyle = '#9aa1a3'; g.lineWidth = 3; [3, 30].forEach(z => { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }); // crane rails
  g.setLineDash([24, 18]); g.strokeStyle = 'rgba(240,215,120,.7)'; g.lineWidth = 2;
  [QUAY_LANE_Z - 5, QUAY_LANE_Z + 5, MAIN_Z, NORTH_Z].forEach(z => { g.beginPath(); g.moveTo(X(-(HALF - 15)), Z(z)); g.lineTo(X(HALF - 15), Z(z)); g.stroke(); });
  CORRIDORS.forEach(x => { g.beginPath(); g.moveTo(X(x), Z(MAIN_Z)); g.lineTo(X(x), Z(NORTH_Z)); g.stroke(); });
  g.setLineDash([]);
  g.fillStyle = '#e8e2c8'; g.font = 'bold 40px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center';
  BERTHS.forEach(b => { g.fillText(b.id, X(b.x), Z(40)); g.fillRect(X(b.x - b.len / 2) + 2, Z(36), 4, 14); });
  // yard blocks: pale slots with grid
  BLOCK_Z.forEach(cz => BLOCK_X.forEach(cx => {
    g.fillStyle = '#8e928b'; g.fillRect(X(cx - BLK_LEN / 2 - 4), Z(cz - BLK_DEP / 2 - 6), (BLK_LEN + 8) * s, (BLK_DEP + 12) * s);
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1;
    for (let i = 0; i <= BAYS; i++) { const x = cx - BAYS * 6.2 + i * 12.4; g.beginPath(); g.moveTo(X(x), Z(cz - ROWS * 1.3)); g.lineTo(X(x), Z(cz + ROWS * 1.3)); g.stroke(); }
    g.strokeStyle = 'rgba(240,169,60,.55)'; g.lineWidth = 2; [cz - BLK_DEP / 2 - 3, cz + BLK_DEP / 2 + 3].forEach(z => { g.beginPath(); g.moveTo(X(cx - 58), Z(z)); g.lineTo(X(cx + 58), Z(z)); g.stroke(); });
  }));
  // zone names painted on the yard road in front of each zone
  if (YARD_ZONES) {
    g.fillStyle = 'rgba(30,60,110,.8)'; g.font = 'bold 44px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center';
    let k = 0; YARD_ZONES.forEach((n, zi) => { const cx = (BLOCK_X[k] + BLOCK_X[k + n - 1]) / 2; g.fillText(YARD_ZONE_NAMES[zi], X(cx), Z(74)); k += n; });
  }
  // parking stalls
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5;
  for (let i = 0; i < 60; i++) { const p = POOL_SPOT(i); g.strokeRect(X(p.x - 3.5), Z(p.z - 4), 7 * s, 8 * s); }
  // gate lanes
  if (OFFGATE) { g.fillStyle = '#596265'; for (let i = 0; i < GATE_LANES; i++) g.fillRect(X(-512), Z(gateLaneZ(i) - 2.4), 70 * s, 4.8 * s); g.fillStyle = '#4a5053'; g.fillRect(X(GATE_AX - 8), Z(276), 16 * s, Z(355) - Z(276)); }
  else for (let i = 0; i < GATE_LANES; i++) { g.fillStyle = '#596265'; g.fillRect(X(GATE_LANE_X(i) - GATE_PITCH / 2 + 1), Z(285), (GATE_PITCH - 2) * s, Z(355) - Z(285)); }
  g.fillStyle = '#e8e2c8'; g.font = 'bold 28px "Barlow Condensed", Arial Narrow, sans-serif'; g.fillText('IN-GATE', X(GX), Z(OFFGATE ? 92 : 282));
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.encoding = THREE.sRGBEncoding;
  return tex;
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  // water
  water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), M(0x2a8fa3, { roughness: 0.3, metalness: 0.2 }));
  water.rotation.x = -Math.PI / 2; water.position.y = -2.2; water.receiveShadow = true; scene.add(water);
  land = new THREE.Mesh(box(HALF * 2, 6, 360), [M(0x2d3437), M(0x2d3437), new THREE.MeshStandardMaterial({ map: landTexture(), roughness: 0.92 }), M(0x2d3437), M(0x23292c), M(0x23292c)]);
  land.position.set(0, -3, 175); land.receiveShadow = true; scene.add(land);
  // outside road + hinterland
  hinter = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(3200, HALF * 2 + 1200), 900), M(0x5f8f47, { roughness: 1 })); hinter.rotation.x = -Math.PI / 2; hinter.position.set(0, -0.6, 805); scene.add(hinter);
  road = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(3200, HALF * 2 + 1200), 24), M(0x343a3d)); road.rotation.x = -Math.PI / 2; road.position.set(0, -0.4, 372); scene.add(road);
  fenceMat = M(0x9aa3a6, { transparent: true, opacity: 0.5 });
  fence = new THREE.Mesh(box(HALF * 2, 2.4, 0.4), fenceMat); fence.position.set(0, 1.2, 355); scene.add(fence);
  if (OFFGATE) {   // opening where the west access road joins the highway (both directions)
    fence.scale.x = (HALF * 2 - 28) / (HALF * 2); fence.position.x = 14;
    const link = new THREE.Mesh(new THREE.PlaneGeometry(18, 22), M(0x4a5053)); link.rotation.x = -Math.PI / 2; link.position.set(-520, 0.05, 362); scene.add(link);

  }
}
