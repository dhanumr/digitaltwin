/* Yard and crane operations */
import { BLK_CAP, POOL_SPOT } from '../core/layout';
import { berthOf, rng, vById, vDone } from './sim-state';
import { travel } from './routing';

export function chooseBlock(S?, drop?, qx?) {
  let best = null, bs = 1e9;
  for (const b of S.blocks) {
    if (!drop && b.fill < 3) continue;
    const u = b.fill / BLK_CAP; if (drop && u > 0.97) continue;
    const s = (drop ? u : -u) + Math.abs(b.cx - qx) / 1400 + (b.cz - 95) / 2500 + rng(S) * 0.12;
    if (s < bs) { bs = s; best = b; }
  }
  return best || S.blocks[0];
}

export function sendToPool(S?, tr?) {
  if (tr.loaded) { const b = chooseBlock(S, true, tr.loc.x); b.fill = Math.min(BLK_CAP, b.fill + 1); tr.loaded = false; }
  tr.crane = null; const sp = POOL_SPOT(tr.spot); travel(S, tr, { k: 'p', x: sp.x, z: sp.z }); tr.state = 'toPool';
}
export function sendToYard(S?, tr?, c?) { const b = chooseBlock(S, tr.loaded, c.x); tr.block = b.id; travel(S, tr, { k: 'b', x: b.cx + (rng(S) - 0.5) * 70, z: b.az }); tr.state = 'toYard'; }

export function activeCranes(S?) { return S.cranes.filter(c => c.vessel && c.status !== 'fault'); }

export function assignCranes(S?, p?, v?) {
  const b = berthOf(S, v);
  const mine = S.cranes.filter(c => c.vessel === v.id);
  const remaining = v.moves - vDone(v);
  const want = Math.min(p.cranesPerVessel, Math.max(1, Math.ceil(remaining / 70)));
  let changed = false;
  if (mine.length > want) {
    for (const c of mine.filter(c => !c.busy).slice(0, mine.length - want)) releaseCrane(S, c);
    changed = true;
  } else if (mine.length < want) {
    const free = S.cranes.filter(c => !c.vessel && c.status !== 'fault' && Math.abs(c.x - b.x) < 520).sort((a, c) => Math.abs(a.x - b.x) - Math.abs(c.x - b.x));
    for (const c of free.slice(0, want - mine.length)) { c.vessel = v.id; c.status = 'travel'; c.starve = 0; changed = true; }
  }
  if (changed) {
    const crew = S.cranes.filter(c => c.vessel === v.id).sort((a, c) => a.x - c.x);
    crew.forEach((c, k) => { c.targetX = b.x - v.loa * 0.42 + v.loa * 0.84 * (k + 0.5) / crew.length; });
  }
}
export function releaseCrane(S?, c?) {
  if (c.busy) cancelMove(S, c);
  c.vessel = null; c.status = c.status === 'fault' ? 'fault' : 'idle';
  for (const t of S.trucks) if (t.crane === c.id && (t.state === 'atQuay' || t.state === 'lifting')) sendToPool(S, t);
  for (const t of S.trucks) if (t.crane === c.id) t.crane = null;
}
export function cancelMove(S?, c?) {
  const v = vById(S, c.vessel);
  if (v) { if (c.moveType === 'dis') v.disIP--; else v.loadIP--; }
  const tr = S.trucks.find(t => t.id === c.truck); if (tr && tr.state === 'lifting') tr.state = 'atQuay';
  c.busy = false; c.truck = null;
}
export function faultCrane(S?, c?, why?, mins?) {
  if (c.busy) cancelMove(S, c);
  c.status = 'fault'; c.faultUntil = S.t + (mins || (30 + rng(S) * 70)) * 60; c.faultWhy = why || ['Spreader twistlock sensor', 'Hoist brake overheat', 'Trolley drive trip', 'Gantry anemometer limit'][Math.floor(rng(S) * 4)];
}

export function init() {}
