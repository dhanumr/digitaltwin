/* What-if controls, forecast and scenarios */
import { $ } from '../core/dom-utils';
import { DEFAULT_P, P } from '../core/layout';
import { newVessel, reschedule, syncFleet } from '../sim/sim-state';
import { faultCrane } from '../sim/operations';
import { evalAlerts } from '../sim/metrics';
import { fmtTime } from '../core/time-format';
import { Sim } from '../sim/warmup';
import { forecast } from '../sim/forecast';
import { VIEWS, flyTo } from '../scene/camera-views';
import { pct } from '../selection/inspector';
import { renderAlerts } from './alerts';

export let W;

export function syncControls() { W.forEach(([k, id, f]) => { $('#' + id).value = P[k]; $('#o_' + id.slice(2)).textContent = f(P[k]); }); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  // What-if controls
  W = [['trucks', 'w_trucks', v => v + ' trucks'], ['cranesPerVessel', 'w_cpv', v => v + ' cranes'], ['craneRate', 'w_rate', v => v + ' mph'], ['arrivalHrs', 'w_arr', v => 'every ' + v + ' h'], ['gateLanes', 'w_lanes', v => v + ' lanes'], ['gateDemand', 'w_gate', v => Math.round(v * 100) + '%']];
  W.forEach(([k, id, f]) => $('#' + id).addEventListener('input', e => {
    P[k] = +e.target.value; $('#o_' + id.slice(2)).textContent = f(P[k]);
    if (k === 'trucks') syncFleet(Sim, P);
    if (k === 'arrivalHrs') reschedule(Sim, P);
    if (k === 'cranesPerVessel') Sim.vessels.forEach(v => v.nextAssign = 0);
  }));
  $('#resetP').addEventListener('click', () => { const arr = P.arrivalHrs; Object.assign(P, DEFAULT_P); syncControls(); syncFleet(Sim, P); if (arr !== P.arrivalHrs) reschedule(Sim, P); Sim.vessels.forEach(v => v.nextAssign = 0); $('#fcOut').innerHTML = ''; });
  $('#runFc').addEventListener('click', () => {
    const btn = $('#runFc'); btn.textContent = 'Running…'; btn.disabled = true;
    setTimeout(() => {
      const t0 = performance.now();
      const base = forecast({ ...DEFAULT_P }), mine = forecast({ ...P });
      const rows: any[] = [['Container moves', 'moves', v => v.toLocaleString(), 1], ['Avg berth occupancy', 'occ', v => pct(v), 0], ['Avg anchorage wait', 'wait', v => v.toFixed(1) + ' h', -1], ['Crane time waiting for trucks', 'starve', v => pct(v), -1], ['Avg truck turnaround', 'turn', v => v.toFixed(0) + ' min', -1], ['Peak gate queue', 'peakQ', v => v, -1], ['Peak yard utilisation', 'yardPeak', v => (v * 100).toFixed(1) + '%', -1]];
      const same = W.every(([k]) => P[k] === DEFAULT_P[k]);
      $('#fcOut').innerHTML = `<h2>Next 24 h from ${fmtTime(Sim.t)}</h2><table class="list fc"><tr><th></th><th>Plan</th><th>Your settings</th></tr>` + rows.map(([l, k, f, dir]) => {
        const d = mine[k] - base[k]; const rel = Math.abs(d) / Math.max(1e-6, Math.abs(base[k]));
        const cls = !dir || rel < 0.02 ? '' : (d > 0) === (dir > 0) ? 'better' : 'worse';
        return `<tr><td>${l}</td><td>${f(base[k])}</td><td class="${cls}">${f(mine[k])}</td></tr>`;
      }).join('') + `</table><p class="note" style="margin-top:6px">${same ? 'Your settings match the plan; adjust the sliders above to compare.' : 'Green is better than plan, red is worse.'} Both runs start from the current live state with the same random seed. Computed in ${Math.round(performance.now() - t0)} ms.</p>`;
      btn.textContent = 'Run 24 h forecast'; btn.disabled = false;
    }, 30);
  });
  $('#sc_bunch').addEventListener('click', () => {
    for (let i = 0; i < 3; i++) { const v = newVessel(Sim, Sim.t + 600 + i * 1200); Sim.vessels.push(v); }
    Sim.vessels.sort((a, b) => a.eta - b.eta); flyTo(...VIEWS.anchor);
  });
  $('#sc_crane').addEventListener('click', () => {
    const pool = Sim.cranes.filter(c => c.status !== 'fault').sort((a, b) => (b.vessel ? 1 : 0) - (a.vessel ? 1 : 0));
    pool.slice(0, 2).forEach(c => faultCrane(Sim, c, 'Scenario: hoist motor failure', 150)); evalAlerts(Sim, P); renderAlerts(); flyTo(...VIEWS.quay);
  });
  $('#sc_gate').addEventListener('click', () => { Sim.gate.surgeUntil = Sim.t + 4 * 3600; flyTo(...VIEWS.gate); });
}
