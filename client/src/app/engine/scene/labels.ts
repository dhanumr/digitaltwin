/* Labels */
import * as THREE from 'three';
import { $ } from '../core/dom-utils';
import { Sim } from '../sim/warmup';
import { cam, stage } from './renderer';

export let labelsEl, blockLbls, craneLbls, tmpV;

export function mkLabel(cls?) { const d = document.createElement('div'); d.className = 'lbl ' + (cls || ''); labelsEl.appendChild(d); return d; }
export function placeLabel(el?, x?, y?, z?, show?) {
  if (!show) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
  tmpV.set(x, y, z).project(cam);
  if (tmpV.z > 1 || tmpV.x < -1.1 || tmpV.x > 1.1 || tmpV.y < -1.1 || tmpV.y > 1.1) { el.style.display = 'none'; return; }
  el.style.display = '';
  el._sx = (tmpV.x + 1) / 2 * stage.clientWidth; el._sy = (1 - tmpV.y) / 2 * stage.clientHeight; el._dy = 0;
  el.style.transform = `translate(${el._sx.toFixed(1)}px, ${el._sy.toFixed(1)}px) translate(-50%,-100%)`;
}
// keep labels readable from any camera angle: alerts first, then site names, vessels, cranes/devices, blocks.
// A site name that collides is nudged up or down; anything else that collides is hidden until there is room.
export function declutter() {
  const items = [];
  for (const el of labelsEl.children) {
    if (el.style.display === 'none' || el._sx === undefined) continue;
    const t = el.textContent; if (el._t !== t) { el._t = t; el._w = el.offsetWidth; el._h = el.offsetHeight; }
    const c = el.classList, pri = c.contains('f') || c.contains('w') ? 0 : c.contains('z') ? 1 : c.contains('v') ? 2 : c.contains('b') ? 4 : 3;
    items.push({ el, pri });
  }
  items.sort((a, b) => a.pri - b.pri);
  const placed = [], hit = (x0, y0, x1, y1) => placed.some(r => x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]);
  for (const { el, pri } of items) {
    const w = el._w + 4, h = el._h + 3, x0 = el._sx - w / 2, x1 = el._sx + w / 2;
    let dy = null;
    for (const d of pri === 1 ? [0, -h, h, -2 * h, 2 * h] : [0]) if (!hit(x0, el._sy + d - h, x1, el._sy + d)) { dy = d; break; }
    if (dy === null) { if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'; continue; }
    if (el.style.visibility) el.style.visibility = '';
    placed.push([x0, el._sy + dy - h, x1, el._sy + dy]);
    if (dy !== el._dy) { el._dy = dy; el.style.transform = `translate(${el._sx.toFixed(1)}px, ${(el._sy + dy).toFixed(1)}px) translate(-50%,-100%)`; }
  }
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Labels ================= */
  labelsEl = $('#labels');
  blockLbls = Sim.blocks.map(b => { const d = mkLabel('b'); d.textContent = b.id; return d; });
  craneLbls = Sim.cranes.map(c => { const d = mkLabel(''); d.textContent = c.id; return d; });
  tmpV = new THREE.Vector3();
}
