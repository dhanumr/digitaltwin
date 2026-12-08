/* Real view capture: stitch every calibrated camera into a top-down image */
import * as THREE from 'three';
import { $ } from '../core/dom-utils';
import { LOC } from '../core/locations';
import { HALF, WD } from '../core/layout';
import { cam, hemi, renderer, scene, sun } from '../scene/renderer';
import { land, water } from '../scene/terrain';
import { cams } from '../cctv/cctv-planning';
import { blobStore } from '../storage/blob-store';
import { placeSite, renderSiteUI, saveSite, setSiteBlob, site } from '../site-image/site-image';
import { bust, projGroup } from './camera-feeds';
import { applyLayers } from '../scene/layers';

export let capUrl, dlCap;

export async function saveFile(blob?, filename?) {
  if (dlCap === undefined) dlCap = (window as any).claude && (window as any).claude.use ? await (window as any).claude.use('downloads').catch(() => null) : null;
  if (dlCap) { try { await dlCap.save({ filename, data: blob }); } catch (e) { if (e && e.code !== 'declined') alert('Could not save the file here (' + (e.code || e.message) + ').'); } return; }
  const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
export function waitFresh(c?, ms?) {
  return new Promise<void>(res => {
    const L = c.live; if (!L || L.kind === 'upload' || L.el.tagName === 'VIDEO') return res();
    const t0 = L.last; const end = Date.now() + ms;
    const iv = setInterval(() => { if (!c.live || c.live.last > t0 || Date.now() > end) { clearInterval(iv); res(); } }, 150);
    if (L.kind === 'snapshot' && L.url) L.el.src = bust(L.url);
  });
}
export function renderOrtho(W?) {
  const z0 = -60 - WD, z1 = 360, x0 = -HALF, x1 = HALF, H = Math.round(W * (z1 - z0) / (x1 - x0));
  const oc = new THREE.OrthographicCamera(x0, x1, -z0, -z1, 1, 3000); oc.position.set(0, 1500, 0); oc.up.set(0, 0, -1); oc.lookAt(0, 0, 0);
  // looking straight down with -z (the water) at the top of the image
  oc.top = (z1 - z0) / 2; oc.bottom = -(z1 - z0) / 2; oc.left = x0; oc.right = x1; oc.position.set(0, 1500, (z0 + z1) / 2); oc.lookAt(0, 0, (z0 + z1) / 2); oc.updateProjectionMatrix();
  const keep = new Set([land, water, projGroup, sun, sun.target, hemi]); if (site.mesh && !site.p.fromCapture) keep.add(site.mesh);
  const vis = scene.children.map(o => [o, o.visible]); scene.children.forEach(o => { o.visible = keep.has(o); }); projGroup.visible = true;
  const fog = scene.fog; scene.fog = null;
  const light = [sun.intensity, hemi.intensity]; sun.intensity = 1.25; hemi.intensity = 0.7;   // even daylight for the capture
  const size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio();
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.render(scene, oc);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); vis.forEach(([o, v]) => { o.visible = v; }); scene.fog = fog; [sun.intensity, hemi.intensity] = light; applyLayers();
  return { url, W, H, z0, z1 };
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Real view capture: stitch every calibrated camera into a top-down image ================= */
  capUrl = null;
  // Save a file: through the artifact viewer's downloads capability when embedded in claude.ai, else a normal download link
  
  $('#capRun').addEventListener('click', async () => {
    const btn = $('#capRun'), out = $('#capOut');
    const feeds = cams.filter(c => c.live && c.live.mesh);
    if (!feeds.length) { out.innerHTML = '<p class="status warn">No camera images to capture yet. Connect at least one camera that shows "projected into 3D".</p>'; return; }
    btn.disabled = true; btn.textContent = 'Capturing…';
    await Promise.all(feeds.map(c => waitFresh(c, 6000)));
    const shot = renderOrtho(3072);
    const blob = await (await fetch(shot.url)).blob();
    if (capUrl) URL.revokeObjectURL(capUrl); capUrl = URL.createObjectURL(blob);
    const fname = `vai-twin-${LOC.id}-real-view-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.png`;
    out.innerHTML = `<div class="feedbox" style="margin-top:6px"><img src="${capUrl}" alt="Stitched top-down view from ${feeds.length} cameras"></div>
    <p class="note" style="margin-top:6px">${feeds.length} camera${feeds.length > 1 ? 's' : ''} stitched at ${new Date().toLocaleTimeString()}. Water is at the top.</p>
    <div class="btnrow"><button class="btn" id="capDl">Download PNG</button><button class="btn" id="capSite">Use as site image</button></div>`;
    $('#capDl').addEventListener('click', () => saveFile(blob, fname));
    $('#capSite').addEventListener('click', async () => {
      await blobStore.set('site:' + LOC.id, blob); await setSiteBlob(blob);
      Object.assign(site.p, { width: HALF * 2, x: 0, z: (shot.z0 + shot.z1) / 2, rot: 0, opacity: 1, fromCapture: true }); placeSite(); renderSiteUI(); saveSite();
    });
    btn.disabled = false; btn.textContent = 'Capture real view';
  });
  $('#cap3d').addEventListener('click', () => {
    renderer.render(scene, cam);
    renderer.domElement.toBlob(b => { if (b) saveFile(b, `vai-twin-${LOC.id}-3d-${Date.now()}.png`); }, 'image/png');
  });
}
