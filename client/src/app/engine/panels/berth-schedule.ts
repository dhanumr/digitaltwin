/* Berth schedule (Gantt) with projection */
import { TW } from '../core/shared-state';
import { $, clamp } from '../core/dom-utils';
import { BERTHS, P } from '../core/layout';
import { vById, vDone } from '../sim/sim-state';
import { fmtDT, fmtDay, fmtTime } from '../core/time-format';
import { Sim } from '../sim/warmup';
import { vesselGfx } from '../scene/vessels';
import { renderInspector, select } from '../selection/inspector';
import { showTab } from './tabs-and-controls';

// Berth schedule (Gantt) with projection
export function projectSchedule() {
  const t = Sim.t, rows = Object.fromEntries(BERTHS.map(b => [b.id, []])), free = {};
  const rate = P.craneRate * 0.78;
  for (const b of Sim.berths) free[b.id] = t;
  for (const v of Sim.vessels) {
    if (v.state === 'gone' && v.berth && v.dep > t - 8 * 3600) rows[v.berth].push({ v, s: v.p0b ?? (v.berthedAt - 3600), e: v.dep, cls: 'done' });
    if (['berthing', 'working', 'departing'].includes(v.state)) {
      const crew = Math.max(1, Sim.cranes.filter(c => c.vessel === v.id && c.status !== 'fault').length || Math.min(P.cranesPerVessel, 3));
      const s = v.state === 'berthing' ? v.p0 : (v.berthedAt - 3600);
      const e = v.state === 'departing' ? v.p1 : t + (v.state === 'berthing' ? v.p1 - t : 0) + (v.moves - vDone(v)) / (crew * rate) * 3600 + 2700;
      v.p0b = s; rows[v.berth].push({ v, s, e, cls: 'live' }); free[v.berth] = e;
    }
  }
  const crewPlan = Math.min(P.cranesPerVessel, 4);
  for (const v of Sim.vessels.filter(v => v.state === 'anchored' || v.state === 'scheduled').sort((a, b) => a.eta - b.eta)) {
    const bid = Object.keys(free).sort((a, b) => free[a] - free[b])[0];
    const s = Math.max(v.state === 'anchored' ? t : v.eta, free[bid]);
    const e = s + 3600 + v.moves / (crewPlan * rate) * 3600 + 2700;
    const waitH = (s - v.eta) / 3600;
    rows[bid].push({ v, s, e, cls: waitH > 1.5 ? 'plan late' : 'plan', wait: waitH, eta: v.eta }); free[bid] = e;
    v.projBerth = bid; v.projWait = waitH; v.projStart = s;
  }
  return rows;
}
export function renderSchedule() {
  if ($('#p_sched').hidden) return;
  const t = Sim.t, w0 = t - 8 * 3600, w1 = t + 40 * 3600, X = x => clamp((x - w0) / (w1 - w0) * 100, 0, 100);
  const rows = projectSchedule();
  let h = '<div class="g-axis">';
  const first = Math.ceil(w0 / 21600) * 21600;
  let grid = '';
  for (let x = first; x < w1; x += 21600) { const hh = fmtTime(x); h += `<span style="left:${X(x)}%">${hh === '00:00' ? fmtDay(x).slice(4) : hh}</span>`; }
  h += '</div>';
  for (const b of BERTHS.map(b => b.id)) {
    h += `<div class="g-row"><b>${b}</b>`;
    for (let x = first; x < w1; x += 21600) h += `<div class="g-grid" style="left:${X(x)}%;top:0"></div>`;
    for (const r of rows[b]) {
      if (r.e < w0 || r.s > w1) continue;
      if (r.wait > 0.2 && r.eta > w0) h += `<div class="g-wait" style="left:${X(r.eta)}%;width:${X(r.s) - X(r.eta)}%" title="Wait ${r.wait.toFixed(1)} h"></div>`;
      h += `<div class="g-bar ${r.cls}" data-v="${r.v.id}" style="left:${X(r.s)}%;width:${Math.max(1, X(r.e) - X(r.s))}%" title="${r.v.name} · ${fmtDT(r.s)} → ${fmtDT(r.e)}">${r.v.name}</div>`;
    }
    h += '</div>';
  }
  h += `<div class="g-now" style="left:calc(34px + (100% - 34px) * ${X(t) / 100})"></div>`;
  $('#gantt').innerHTML = h;
  const up = Sim.vessels.filter(v => ['scheduled', 'anchored', 'berthing', 'working'].includes(v.state)).slice(0, 9);
  $('#lineup').innerHTML = `<tr><th>Vessel</th><th>ETA</th><th>Moves</th><th>Status</th></tr>` + up.map(v => {
    let st;
    if (v.state === 'working') st = `<span class="pill acc">${v.berth} ${Math.round(vDone(v) / v.moves * 100)}%</span>`;
    else if (v.state === 'berthing') st = `<span class="pill info">berthing ${v.berth}</span>`;
    else if (v.state === 'anchored') st = `<span class="pill warn">anchored ${((t - v.arr) / 3600).toFixed(1)} h</span>`;
    else st = v.projWait > 1.5 ? `<span class="pill warn">${v.projBerth} · wait ${v.projWait.toFixed(1)} h</span>` : `<span class="pill">${v.projBerth} on arrival</span>`;
    return `<tr data-v="${v.id}"><td><b style="font-weight:600">${v.name}</b><br><span class="muted">${v.svc} · ${v.loa} m</span></td><td>${fmtDT(v.eta)}</td><td>${v.moves}</td><td>${st}</td></tr>`;
  }).join('');
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  $('#p_sched').addEventListener('click', e => { const r = e.target.closest('[data-v]'); if (!r) return; const id = r.dataset.v; const v = vById(Sim, id); if (!v) return; if (vesselGfx.has(id)) select({ kind: 'vessel', id }, true); else { TW.sel = { kind: 'vessel', id }; renderInspector(true); showTab('insp'); } });
}
