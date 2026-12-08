/* Site image: aerial or plan photo under the 3D terminal */
import * as THREE from 'three';
import { $ } from '../core/dom-utils';
import { LOC, store } from '../core/locations';
import { HALF } from '../core/layout';
import { scene } from '../scene/renderer';
import { blobStore, blobTexture, freeTexture } from '../storage/blob-store';

export let SITE_KEY, site;

export function placeSite() {
  if (!site.mesh) return;
  site.mesh.scale.set(site.p.width, site.p.width / site.aspect, 1);
  site.mesh.position.set(site.p.x, 0.25, site.p.z); site.mesh.rotation.set(-Math.PI / 2, 0, -site.p.rot * Math.PI / 180);
  site.mesh.material.opacity = site.p.opacity;
}
export async function setSiteBlob(blob?) {
  const tex = await blobTexture(blob); tex.encoding = THREE.sRGBEncoding;
  if (site.mesh) { scene.remove(site.mesh); site.mesh.material.dispose(); }
  freeTexture(site.tex); site.tex = tex; site.aspect = tex.image.width / tex.image.height;
  site.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  site.mesh.renderOrder = 1; scene.add(site.mesh); placeSite(); renderSiteUI();
}
export function saveSite() { store.set(SITE_KEY, JSON.stringify(site.p)); }
export async function clearSite() {
  if (site.mesh) { scene.remove(site.mesh); site.mesh.material.dispose(); site.mesh = null; }
  freeTexture(site.tex); site.tex = null; await blobStore.del('site:' + LOC.id); renderSiteUI();
}
export function renderSiteUI() {
  $('#siteCtl').hidden = !site.mesh; $('#siteHint').hidden = !!site.mesh;
  for (const k of ['width', 'x', 'z', 'rot', 'opacity']) { const el = $('#s_' + k); el.value = site.p[k]; $('#so_' + k).textContent = k === 'opacity' ? Math.round(site.p[k] * 100) + '%' : k === 'rot' ? site.p[k] + '°' : site.p[k] + ' m'; }
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Site image: aerial or plan photo under the 3D terminal ================= */
  SITE_KEY = 'vai-twin.site.' + LOC.id;
  site = { tex: null, mesh: null, aspect: 1, p: { width: HALF * 2, x: 0, z: 175, rot: 0, opacity: 0.85 } };
  try { Object.assign(site.p, JSON.parse(store.get(SITE_KEY) || '{}')); } catch (e) {}
}
