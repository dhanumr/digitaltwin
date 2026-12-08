/* CCTV planning layer */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { M, box, scene } from '../scene/renderer';
import { camCal, dropCamImage, saveCams } from '../cameras/camera-feeds';
import { scheduleCoverage } from '../antennas/antennas';

export let CAM_TYPES, cams, camGroup, camPoleGroup, coneMat;

export function addCam(type?, x?, z?, yawDeg?) { const c = camCal({ id: type + '-' + String(++TW.camSeq).padStart(2, '0'), type, x, z, yaw: yawDeg }); cams.push(c); buildCamGfx(c); saveCams(); return c; }
export function buildCamGfx(c?) {
  if (c.gfx) { camGroup.remove(c.gfx.cone); camPoleGroup.remove(c.gfx.pole); }
  const T = CAM_TYPES[c.type], fov = T.fov * Math.PI / 180, yaw = c.yaw * Math.PI / 180;
  const cone = new THREE.Mesh(new THREE.CircleGeometry(T.range, 40, -yaw - fov / 2, fov), coneMat);
  cone.rotation.x = -Math.PI / 2; cone.position.set(c.x, 0.4, c.z); cone.renderOrder = 3; camGroup.add(cone);
  const pole = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 14, 6), M(0x9aa3a6)); p.position.y = 7; pole.add(p);
  const h = new THREE.Mesh(box(2.2, 1.2, 1.2), new THREE.MeshStandardMaterial({ color: 0x0f2e36, emissive: 0x57b6c9, emissiveIntensity: 0.8 })); h.position.y = 14.2; h.rotation.y = -yaw; pole.add(h);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 10; pole.add(hit);
  pole.position.set(c.x, 0, c.z); pole.traverse(o => o.userData.pick = pole); pole.userData = { kind: 'cam', id: c.id }; camPoleGroup.add(pole);
  c.gfx = { cone, pole };
}
export function removeCam(id?) {
  const i = cams.findIndex(c => c.id === id); if (i < 0) return; const c = cams[i];
  camGroup.remove(c.gfx.cone); camPoleGroup.remove(c.gfx.pole); dropCamImage(c); cams.splice(i, 1); scheduleCoverage(); saveCams();
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= CCTV planning layer ================= */
  CAM_TYPES = { BUL: { name: 'Bullet', fov: 60, range: 110 }, PAN: { name: 'Panoramic', fov: 180, range: 70 }, FSH: { name: 'Fisheye 360°', fov: 360, range: 34 } };
  cams = []; TW.camSeq = 0;
  camGroup = new THREE.Group(); scene.add(camGroup); camGroup.visible = false;
  camPoleGroup = new THREE.Group(); scene.add(camPoleGroup); camPoleGroup.visible = false;
  coneMat = new THREE.MeshBasicMaterial({ color: 0x57b6c9, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
}
