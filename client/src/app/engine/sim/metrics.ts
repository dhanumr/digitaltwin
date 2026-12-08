/* Metrics, KPI history and alerts */
import { BLK_CAP } from '../core/layout';
import { fmtTime } from '../core/time-format';
import { Sim } from './warmup';
import { clock, monitored } from '../devices/device-health';

export function yardUtil(S?) { let f = 0; for (const b of S.blocks) f += b.fill; return f / (S.blocks.length * BLK_CAP); }
export function metrics(S?) {
  const t = S.t;
  while (S.moveLog.length && S.moveLog[0] < t - 3600) S.moveLog.shift();
  while (S.turnLog.length && S.turnLog[0].t < t - 3600) S.turnLog.shift();
  const working = S.cranes.filter(c => c.vessel && c.status === 'work').length;
  const assigned = S.cranes.filter(c => c.vessel).length;
  const gmph = assigned ? S.moveLog.length / Math.max(1, assigned) : 0;
  const occ = S.berths.filter(b => b.vessel).length / S.berths.length;
  const anchored = S.vessels.filter(v => v.state === 'anchored');
  const maxWait = anchored.reduce((a, v) => Math.max(a, (t - v.arr) / 3600), 0);
  const turn = S.turnLog.length ? S.turnLog.reduce((a, x) => a + x.m, 0) / S.turnLog.length : 0;
  return { t, gmph, movesHr: S.moveLog.length, occ, yard: yardUtil(S), gateQ: S.gate.queue.length, turn, anchored: anchored.length, maxWait, working, assigned };
}
export function sample(S?) { const m = metrics(S); S.hist.push(m); if (S.hist.length > 145) S.hist.shift(); }

export function evalAlerts(S?, p?) {
  const want: any = {}, t = S.t;
  for (const c of S.cranes) {
    if (c.status === 'fault') want['f' + c.id] = { sev: 'crit', title: `${c.id} out of service`, detail: `${c.faultWhy}. Maintenance ETA ${fmtTime(c.faultUntil)}.`, focus: { kind: 'crane', id: c.id } };
    else if (c.vessel && c.starve > 0.5) want['s' + c.id] = { sev: 'warn', title: `Truck starvation at ${c.id}`, detail: `Crane waited for trucks ${Math.round(c.starve * 100)}% of the last 30 min. Add prime movers or rebalance.`, focus: { kind: 'crane', id: c.id } };
  }
  const q = S.gate.queue.length;
  if (q > 18) want.gate = { sev: q > 40 ? 'crit' : 'warn', title: `Gate queue ${q} trucks`, detail: `In-gate lanes saturated (${p.gateLanes} open). Consider opening more lanes or pre-advising slots.`, focus: { kind: 'gate' } };
  for (const b of S.blocks) if (b.fill / BLK_CAP > 0.92) want['b' + b.id] = { sev: 'warn', title: `Block ${b.id} at ${Math.round(b.fill / BLK_CAP * 100)}%`, detail: 'Stacking density high; rehandles and RTG cycle times will climb.', focus: { kind: 'block', id: b.id } };
  if (S === Sim) for (const d of monitored()) {
    const st = d.st, seen = st.lastSeen ? ` Last seen ${clock(st.lastSeen)}.` : '';
    if (st.state === 'offline') want['d' + d.o.id] = { sev: 'crit', title: `${d.name} offline`, detail: `${st.detail || 'Not responding'}.${seen}`, focus: { kind: d.kind, id: d.o.id } };
    else if (st.state === 'degraded') want['d' + d.o.id] = { sev: 'warn', title: `${d.name} degraded`, detail: `${st.detail || ''}.${seen}`, focus: { kind: d.kind, id: d.o.id } };
  }
  const yu = yardUtil(S); if (yu > 0.84) want.yard = { sev: 'crit', title: `Yard utilisation ${Math.round(yu * 100)}%`, detail: 'Above the 84% working limit. Expect slower truck turnaround.', focus: { kind: 'view', id: 'yard' } };
  for (const v of S.vessels) if (v.state === 'anchored' && t - v.arr > 3 * 3600) want['w' + v.id] = { sev: 'warn', title: `${v.name} waiting ${((t - v.arr) / 3600).toFixed(1)} h`, detail: 'At anchorage with no free berth.', focus: { kind: 'vessel', id: v.id } };
  for (const k in want) if (!S.alerts[k]) { S.alerts[k] = { ...want[k], key: k, since: t }; S.alertLog.unshift({ ...want[k], key: k, t, cleared: false }); }
  for (const k in S.alerts) {
    if (!want[k]) { const a = S.alerts[k]; S.alertLog.unshift({ ...a, t, cleared: true, title: a.title.replace(' out of service', ' back in service').replace(/ \d+ trucks| \d+%| waiting [\d.]+ h/, '') + (a.title.includes('out of service') ? '' : ' cleared') }); delete S.alerts[k]; }
    else { S.alerts[k].title = want[k].title; S.alerts[k].detail = want[k].detail; S.alerts[k].sev = want[k].sev; }
  }
  if (S.alertLog.length > 60) S.alertLog.length = 60;
}

export function init() {}
