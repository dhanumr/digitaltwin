/* KPI tiles */
import { $ } from '../core/dom-utils';
import { BERTHS, BLK_CAP, BLOCK_X, BLOCK_Z } from '../core/layout';
import { metrics } from '../sim/metrics';
import { fmtDay, fmtTime } from '../core/time-format';
import { Sim } from '../sim/warmup';
import { select } from '../selection/inspector';
import { speed } from './tabs-and-controls';

export let css, tok, KPI;

export function spark(cv?, vals?, color?) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
  if (vals.length < 2) return;
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const X = i => i / (vals.length - 1) * (W - 8) + 2, Y = v => H - 6 - (v - lo) / (hi - lo) * (H - 14);
  g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(0, H * i / 3); g.lineTo(W, H * i / 3); g.stroke(); }
  g.beginPath(); vals.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)));
  g.strokeStyle = color; g.lineWidth = 2.5; g.stroke();
  g.lineTo(X(vals.length - 1), H); g.lineTo(X(0), H); g.closePath(); g.globalAlpha = 0.15; g.fillStyle = color; g.fill(); g.globalAlpha = 1;
  g.beginPath(); g.arc(X(vals.length - 1), Y(vals[vals.length - 1]), 4, 0, 7); g.fillStyle = color; g.fill();
}
export function renderKPIs() {
  const m = metrics(Sim); const hist = Sim.hist.slice(-72);
  KPI.forEach(k => {
    const el = $('#k_' + k.k); const v = m[k.k]; const s = k.st(v, m);
    el.className = 'kpi ' + s; el.querySelector('.val').innerHTML = `${k.fmt(v)}<small>${k.unit}</small>`; el.querySelector('.s').textContent = k.sub(m);
    spark(el.querySelector('canvas'), [...hist.map(h => h[k.k]), v], s === 'crit' ? tok('--crit') : s === 'warn' ? tok('--warn') : tok('--accent'));
  });
  const el = $('#k_today'); el.querySelector('.val').innerHTML = `${Sim.movesToday.toLocaleString()}<small>≈ ${Math.round(Sim.movesToday * 1.62).toLocaleString()} TEU</small>`;
  el.querySelector('.s').textContent = 'since 00:00';
  spark(el.querySelector('canvas'), [...hist.map(h => h.movesHr), m.movesHr], tok('--sea'));
  // crane chips
  const chips = $('#craneChips');
  if (!chips.children.length) chips.innerHTML = Sim.cranes.map(c => `<button class="chip" data-c="${c.id}">${c.id.slice(2)}</button>`).join('');
  Sim.cranes.forEach((c, i) => { const el = chips.children[i]; el.dataset.s = c.status; el.classList.toggle('starve', !!c.vessel && c.starve > 0.5); el.title = `${c.id}: ${c.status}`; });
  const busy = Sim.trucks.filter(x => x.state !== 'idle').length;
  $('#fleetTxt').textContent = `Trucks ${busy}/${Sim.trucks.length} busy`;
  $('#gateTxt').textContent = `Ext. inside ${Sim.gate.visits.length}`;
  $('#clock').innerHTML = `${fmtDay(Sim.t)} · ${fmtTime(Sim.t)}<small>${speed ? speed + '×' : 'paused'}</small>`;
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  // KPI tiles
  css = getComputedStyle(document.documentElement);
  tok = n => css.getPropertyValue(n).trim();
  KPI = [
    { k: 'gmph', lab: 'Crane productivity', unit: 'mph', fmt: v => v.toFixed(1), sub: m => `${m.movesHr} moves last hour`, st: v => v < 18 ? 'crit' : v < 23 ? 'warn' : '' },
    { k: 'occ', lab: 'Berth occupancy', unit: '%', fmt: v => Math.round(v * 100), sub: m => `${Math.round(m.occ * BERTHS.length)} of ${BERTHS.length} berths`, st: () => '' },
    { k: 'yard', lab: 'Yard utilisation', unit: '%', fmt: v => (v * 100).toFixed(1), sub: () => `${(BLK_CAP * BLOCK_X.length * BLOCK_Z.length).toLocaleString()} slot capacity`, st: v => v > 0.84 ? 'crit' : v > 0.78 ? 'warn' : '' },
    { k: 'turn', lab: 'Truck turnaround', unit: 'min', fmt: v => v.toFixed(0), sub: m => `gate queue ${m.gateQ}`, st: v => v > 75 ? 'crit' : v > 55 ? 'warn' : '' },
    { k: 'anchored', lab: 'Vessels at anchorage', unit: '', fmt: v => v, sub: m => m.anchored ? `longest wait ${m.maxWait.toFixed(1)} h` : 'no berth waiting', st: (v, m) => m.maxWait > 6 ? 'crit' : m.maxWait > 3 ? 'warn' : '' },
  ];
  $('#kpis').innerHTML = KPI.map(k => `<div class="kpi" id="k_${k.k}"><div class="lab"><span>${k.lab}</span><span class="s"></span></div><div class="val"></div><canvas width="208" height="60"></canvas></div>`).join('') +
    `<div class="kpi" id="k_today"><div class="lab"><span>Moves today</span><span class="s"></span></div><div class="val"></div><canvas width="208" height="60"></canvas></div>`;
  $('#craneChips').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) select({ kind: 'crane', id: b.dataset.c }, true); });
}
