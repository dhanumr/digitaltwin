/* Main loop */
import { TW } from './shared-state';
import { $, smooth } from './dom-utils';
import { P } from './layout';
import { step } from '../sim/step';
import { Sim, warmup } from '../sim/warmup';
import { cam, controls, renderer, scene, stage } from '../scene/renderer';
import { tickFeeds } from '../cameras/camera-feeds';
import { computeCoverage, syncAnts } from '../antennas/antennas';
import { declutter } from '../scene/labels';
import { applyLayers } from '../scene/layers';
import { syncScene } from '../scene/scene-sync';
import { renderInspector } from '../selection/inspector';
import { poseThrough, through } from '../cameras/look-through';
import { speed } from '../panels/tabs-and-controls';
import { renderKPIs } from '../panels/kpis';
import { renderSchedule } from '../panels/berth-schedule';
import { renderAlerts } from '../panels/alerts';
import { syncControls } from '../panels/what-if';
import { renderDevices } from '../devices/device-manager';
import { renderHealthSummary, syncDeviceStatus } from '../devices/device-health';
import { applyMode, syncObs } from '../cameras/camera-events';
import { syncSiteLabels } from '../scene/site-labels';

export let last, uiAcc, slowAcc, rt;

/* ================= Main loop ================= */
export function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
export function frame(now?) {
  const dtR = Math.min(0.1, (now - last) / 1000); last = now; rt += dtR;
  let simDt = dtR * speed; while (simDt > 0) { const d = Math.min(simDt, 1); step(Sim, P, d); simDt -= d; }
  if (TW.tween) { TW.tween.k = Math.min(1, TW.tween.k + dtR / TW.tween.dur); const k = smooth(TW.tween.k); cam.position.lerpVectors(TW.tween.p0, TW.tween.p1, k); controls.target.lerpVectors(TW.tween.t0, TW.tween.t1, k); if (TW.tween.k >= 1) TW.tween = null; }
  if (through) poseThrough(); else controls.update();
  syncScene(rt); syncAnts(rt); syncDeviceStatus(rt); syncObs(rt); syncSiteLabels(); declutter(); tickFeeds(dtR);
  renderer.render(scene, cam);
  uiAcc += dtR; slowAcc += dtR;
  if (uiAcc > 0.5) { uiAcc = 0; renderKPIs(); renderAlerts(); renderInspector(false); }
  if (slowAcc > 2) { slowAcc = 0; renderSchedule(); if (!$('#p_devices').hidden) renderDevices(); }
  requestAnimationFrame(frame);
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  new ResizeObserver(resize).observe(stage);
  last = performance.now(), uiAcc = 0, slowAcc = 0, rt = 0;
  setTimeout(() => {
    warmup(); syncControls(); computeCoverage(); applyLayers(); resize();
    renderKPIs(); renderSchedule(); renderAlerts(); renderHealthSummary(); applyMode();
    $('#loading').hidden = true;
    requestAnimationFrame(t => { last = t; frame(t); });
  }, 20);
}
