/* Tabs, view buttons and speed controls */
import { $, $$ } from '../core/dom-utils';
import { VIEWS, flyTo } from '../scene/camera-views';
import { renderInspector } from '../selection/inspector';
import { renderSchedule } from './berth-schedule';
import { renderAlerts } from './alerts';
import { checkProxy, renderDevices } from '../devices/device-manager';
import { renderObsPanel } from '../cameras/camera-events';

export let speed;

/* ================= Panels ================= */
export function showTab(id?) {
  $$('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === id));
  ['sched', 'alerts', 'whatif', 'devices', 'insp'].forEach(k => $('#p_' + k).hidden = k !== id);
  if (id === 'devices') { renderDevices(); checkProxy(); renderObsPanel(); }
  if (id === 'insp') renderInspector(true); if (id === 'sched') renderSchedule(); if (id === 'alerts') renderAlerts();
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  $$('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $$('[data-view]').forEach(b => b.addEventListener('click', () => flyTo(...VIEWS[b.dataset.view])));
  $('#alertBtn').addEventListener('click', () => showTab('alerts'));

  speed = 10;
  $$('#speed button').forEach(b => b.addEventListener('click', () => { speed = +b.dataset.s; $$('#speed button').forEach(x => x.setAttribute('aria-pressed', x === b)); }));
}
