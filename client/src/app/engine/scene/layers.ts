/* Layers */
import { TW } from '../core/shared-state';
import { $ } from '../core/dom-utils';
import { land } from './terrain';
import { BUILTIN_STATIC, landPlainMat, landTopMat } from './static-scene';
import { blockGfx } from './containers';
import { craneGfx } from './cranes';
import { vesselGfx } from './vessels';
import { cabIM, chIM, ldIM } from './trucks';
import { camGroup, camPoleGroup } from '../cctv/cctv-planning';
import { projGroup } from '../cameras/camera-feeds';
import { antGroup, blindPts } from '../antennas/antennas';
import { through } from '../cameras/look-through';
import { statusGroup } from '../devices/device-health';
import { simTraffic } from '../cameras/camera-events';
import { cad } from '../cad/dxf-import';

export let layers;

export function applyLayers() {
  const bi = TW.builtinShown;
  blockGfx.forEach(b => { b.im.visible = bi && layers.containers; b.heat.visible = bi && layers.heat; b.rtg.visible = bi; });
  vesselGfx.forEach(g => { g.im.visible = layers.containers; g.g.visible = bi; });
  [cabIM, chIM, ldIM].forEach(m => m.visible = bi && layers.traffic && simTraffic);
  craneGfx.forEach(c => { c.g.visible = bi; });
  BUILTIN_STATIC.forEach(o => { o.visible = bi; });
  land.material[2] = bi ? landTopMat : landPlainMat;
  camGroup.visible = layers.cctv; camPoleGroup.visible = layers.cctv || layers.blind || !!TW.placing || !!through; blindPts.visible = layers.blind;
  projGroup.visible = layers.proj; antGroup.visible = layers.ants; statusGroup.visible = layers.status; cad.group.visible = layers.cad;
  $('#covPill').hidden = !(layers.cctv || layers.blind);
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Layers ================= */
  layers = { containers: true, traffic: true, heat: false, cctv: false, blind: false, proj: true, ants: true, status: true, cad: true, obs: true, labels: true };
  Object.keys(layers).forEach(k => { const el = $('#L_' + k); el.checked = layers[k]; el.addEventListener('change', () => { layers[k] = el.checked; applyLayers(); }); });
}
