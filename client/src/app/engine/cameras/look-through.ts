/* Look through a camera to calibrate it against its real image */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { $ } from '../core/dom-utils';
import { HALF, ZMIN } from '../core/layout';
import { cam, canvas, controls, scene, stage } from '../scene/renderer';
import { blockGfx } from '../scene/containers';
import { craneGfx } from '../scene/cranes';
import { vesselGfx } from '../scene/vessels';
import { addCam, camPoleGroup } from '../cctv/cctv-planning';
import { mediaAspect, poseLens } from './camera-feeds';
import { addAnt, antGroup, scheduleCoverage } from '../antennas/antennas';
import { VIEWS, flyTo } from '../scene/camera-views';
import { applyLayers, layers } from '../scene/layers';
import { renderLiveBits, select } from '../selection/inspector';
import { statusGroup } from '../devices/device-health';
import { traceClick, tracing } from '../cad/pdf-import';

export let through, ray, mouse, downAt, groundPlane;

export function enterThrough(c?) {
  if (through) exitThrough();
  through = { c, pos: cam.position.clone(), tgt: controls.target.clone() };
  TW.tween = null; controls.enabled = false;
  $('#through').hidden = false; $('#throughName').textContent = c.id;
  const fr = $('#throughFrame'); fr.innerHTML = '';
  if (c.live) { fr.appendChild(c.live.el); c.live.el.style.opacity = $('#throughOp').value; }
  else fr.innerHTML = '<div class="muted" style="display:grid;place-items:center;height:100%;font-size:12px">No feed connected: showing the model only</div>';
  applyLayers(); renderLiveBits();
}
export function exitThrough() {
  if (!through) return; const c = through.c;
  if (c.live) c.live.el.style.opacity = '';
  cam.position.copy(through.pos); controls.target.copy(through.tgt); cam.fov = 42; cam.aspect = stage.clientWidth / stage.clientHeight; cam.updateProjectionMatrix();
  controls.enabled = true; through = null; $('#through').hidden = true; applyLayers(); renderLiveBits();
}
export function poseThrough() {
  const c = through.c, W = stage.clientWidth, H = stage.clientHeight;
  const a = (c.live && mediaAspect(c.live.el)) || 16 / 9;
  let fw, fh; if (W / H > a) { fh = H; fw = H * a; } else { fw = W; fh = W / a; }
  const fr = $('#throughFrame'); Object.assign(fr.style, { left: (W - fw) / 2 + 'px', top: (H - fh) / 2 + 'px', width: fw + 'px', height: fh + 'px' });
  const vImg = 2 * Math.atan(Math.tan(c.lfov * Math.PI / 360) / a);
  poseLens(c, cam, W / H, 2 * Math.atan(Math.tan(vImg / 2) * H / fh) * 180 / Math.PI);
}
export function stopPlacing() { TW.placing = null; TW.placeFn = null; $('#placeBanner').hidden = true; canvas.style.cursor = ''; applyLayers(); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Look through a camera to calibrate it against its real image ================= */
  through = null;
  $('#throughExit').addEventListener('click', exitThrough);
  $('#throughOp').addEventListener('input', e => { if (through && through.c.live) through.c.live.el.style.opacity = e.target.value; });

  /* picking */
  ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); downAt = null;
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  TW.placing = null;   // 'cam' | 'ant' | 'device' while placing
  TW.placeFn = null, TW.placeFree = false;   // placeFree: clicks anywhere on the ground count (drawing tools)
  canvas.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(mouse, cam);
    if (through) return;
    if (tracing && !$('#traceDraw').hidden) {
      const p = new THREE.Vector3(); if (ray.ray.intersectPlane(groundPlane, p)) traceClick(p.x, p.z);
      return;
    }
    if (TW.placeFn) {
      const p = new THREE.Vector3(); if (ray.ray.intersectPlane(groundPlane, p) && (TW.placeFree || (Math.abs(p.x) < HALF - 5 && p.z > ZMIN && p.z < 352))) { const f = TW.placeFn; stopPlacing(); f(p.x, p.z); }
      return;
    }
    if (TW.placing === 'ant') {
      const p = new THREE.Vector3(); if (ray.ray.intersectPlane(groundPlane, p) && Math.abs(p.x) < HALF - 5 && p.z > ZMIN && p.z < 352) {
        const a = addAnt($('#antType').value, p.x, p.z); stopPlacing(); applyLayers(); setTimeout(() => select({ kind: 'ant', id: a.id }), 80);
      }
      return;
    }
    if (TW.placing) {
      const p = new THREE.Vector3(); if (ray.ray.intersectPlane(groundPlane, p) && Math.abs(p.x) < HALF - 5 && p.z > ZMIN && p.z < 352) {
        const type = $('#camType').value; const yaw = Math.atan2(175 - p.z, -p.x) * 180 / Math.PI;
        const c = addCam(type, p.x, p.z, type === 'PAN' ? Math.round(yaw / 15) * 15 : yaw); stopPlacing(); scheduleCoverage(); applyLayers(); setTimeout(() => select({ kind: 'cam', id: c.id }), 80);
      }
      return;
    }
    const targets = [...[...vesselGfx.values()].map(g => g.g), ...craneGfx.map(c => c.g), ...blockGfx.map(b => b.im)];
    if (camPoleGroup.visible) targets.push(...camPoleGroup.children);
    if (layers.ants) targets.push(...antGroup.children);
    if (layers.status) targets.push(...statusGroup.children);
    scene.children.forEach(o => { if (o.userData && o.userData.kind === 'block' && !o.isInstancedMesh) targets.push(o); });
    const hits = ray.intersectObjects(targets, true);
    for (const h of hits) {
      let o = h.object; const root = o.userData.pick || o; const ud = root.userData;
      if (ud && ud.kind) { select({ kind: ud.kind, id: ud.id }, false); return; }
    }
  });
  $('#addAnt').addEventListener('click', () => { if (through) exitThrough(); TW.placing = 'ant'; $('#placeTxt').textContent = 'Click the terminal to place an antenna'; $('#placeBanner').hidden = false; canvas.style.cursor = 'crosshair'; layers.ants = true; $('#L_ants').checked = true; applyLayers(); if (cam.position.y < 400) flyTo(...VIEWS.plan); });
  $('#addCam').addEventListener('click', () => { if (through) exitThrough(); TW.placing = 'cam'; $('#placeTxt').textContent = 'Click the terminal to place a camera'; $('#placeBanner').hidden = false; canvas.style.cursor = 'crosshair'; layers.cctv = true; $('#L_cctv').checked = true; applyLayers(); if (cam.position.y < 400) flyTo(...VIEWS.plan); });
  $('#placeCancel').addEventListener('click', stopPlacing);
}
