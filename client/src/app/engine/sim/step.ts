/* Simulation step */
import { BLK_CAP, GATE_LANE_X, GX, OFFGATE, gateIn, gateOut } from '../core/layout';
import { bById, berthOf, cById, rng, spawnSchedule, vById } from './sim-state';
import { pathLen, route, travel } from './routing';
import { activeCranes, assignCranes, chooseBlock, faultCrane, releaseCrane, sendToPool, sendToYard } from './operations';
import { evalAlerts, sample, yardUtil } from './metrics';

export function step(S?, p?, dt?) {
  S.t += dt; const t = S.t;
  const day = Math.floor(t / 86400); if (day !== S.day) { S.day = day; S.movesToday = 0; }
  spawnSchedule(S, p);

  // ---- vessels
  let aslot = 0;
  for (const v of S.vessels) {
    if (v.state === 'scheduled' && t >= v.eta) { v.state = 'anchored'; v.arr = t; }
    if (v.state === 'anchored') {
      v.aslot = aslot++;
      const b = S.berths.find(b => !b.vessel);
      if (b && aslot === 1) { b.vessel = v.id; v.berth = b.id; v.state = 'berthing'; v.p0 = t; v.p1 = t + 3600; v.wait = t - v.arr; S.waitLog.push({ t, h: v.wait / 3600 }); aslot--; }
    } else if (v.state === 'berthing' && t >= v.p1) { v.state = 'working'; v.berthedAt = t; v.nextAssign = 0; }
    else if (v.state === 'working') {
      if (t >= v.nextAssign) { assignCranes(S, p, v); v.nextAssign = t + 60; }
      if (v.disDone >= v.discharge && v.loadDone >= v.load) {
        v.state = 'departing'; v.p0 = t; v.p1 = t + 2700; v.completedAt = t;
        for (const c of S.cranes) if (c.vessel === v.id) releaseCrane(S, c);
      }
    } else if (v.state === 'departing' && t >= v.p1) { v.state = 'gone'; v.dep = t; const b = berthOf(S, v); if (b) b.vessel = null; }
  }
  if (S.vessels.length > 40) S.vessels = S.vessels.filter(v => !(v.state === 'gone' && t - v.dep > 30 * 3600));

  // ---- quay cranes
  for (const c of S.cranes) {
    if (c.status === 'fault') { if (t >= c.faultUntil) c.status = c.vessel ? 'travel' : 'idle'; else continue; }
    if (!c.vessel) { c.status = 'idle'; c.starve *= (1 - dt / 1800); continue; }
    const dx = c.targetX - c.x;
    if (Math.abs(dx) > 0.5 && !c.busy) { c.x += Math.sign(dx) * Math.min(Math.abs(dx), 0.75 * dt); c.status = 'travel'; continue; }
    c.status = 'work';
    const v = vById(S, c.vessel);
    let starving = false;
    if (c.busy) {
      if (t >= c.busyUntil) {
        const tr = S.trucks.find(x => x.id === c.truck);
        if (c.moveType === 'dis') { v.disIP--; v.disDone++; if (tr) tr.loaded = true; } else { v.loadIP--; v.loadDone++; if (tr) tr.loaded = false; }
        c.moves++; S.moveLog.push(t); S.movesToday++; S.totalMoves++;
        c.busy = false; c.truck = null;
        if (tr) {
          const loadLeft = v.load - v.loadDone - v.loadIP;
          if (tr.loaded || loadLeft > 0) sendToYard(S, tr, c);
          else if (v.discharge - v.disDone - v.disIP > 0) { tr.state = 'atQuay'; tr.qArr = t; }
          else sendToPool(S, tr);
        }
      }
    }
    if (!c.busy) {
      const disLeft = v.discharge - v.disDone - v.disIP, loadLeft = v.load - v.loadDone - v.loadIP;
      let tr = null, best = 1e12;
      for (const x of S.trucks) if (x.state === 'atQuay' && x.crane === c.id && x.qArr < best) { best = x.qArr; tr = x; }
      if (tr) {
        if (tr.loaded && loadLeft > 0) { c.moveType = 'load'; v.loadIP++; }
        else if (!tr.loaded && disLeft > 0) { c.moveType = 'dis'; v.disIP++; }
        else { tr.loaded || loadLeft > 0 ? sendToYard(S, tr, c) : sendToPool(S, tr); tr = null; }
        if (tr) { c.busy = true; c.busyStart = t; c.busyUntil = t + (3600 / p.craneRate) * (0.8 + rng(S) * 0.4); c.truck = tr.id; tr.state = 'lifting'; }
      } else if (disLeft > 0 || loadLeft > 0) starving = true;
    }
    c.starve = c.starve * (1 - dt / 1800) + (starving ? dt / 1800 : 0);
    if (rng(S) < dt * 0.03 / 3600) faultCrane(S, c);
  }

  // ---- terminal trucks
  const act = activeCranes(S).filter(c => { const v = vById(S, c.vessel); return v && (v.discharge - v.disDone - v.disIP > 0 || v.load - v.loadDone - v.loadIP > 0); });
  for (const tr of S.trucks) {
    switch (tr.state) {
      case 'idle':
        if (tr.retire) { tr.gone = true; break; }
        if (act.length) {
          let best = null, bn = 1e9;
          for (const c of act) { const n = S.trucks.reduce((a, x) => a + (x.crane === c.id), 0) + Math.abs(c.x - tr.loc.x) / 4000; if (n < bn) { bn = n; best = c; } }
          tr.crane = best.id; travel(S, tr, { k: 'q', x: best.targetX }); tr.state = 'toQuay';
        }
        break;
      case 'toPool': if (t >= tr.t1) { tr.state = 'idle'; tr.path = null; } break;
      case 'toQuay':
        if (t >= tr.t1) {
          const c = cById(S, tr.crane);
          if (c && c.vessel && !tr.retire) { tr.state = 'atQuay'; tr.qArr = t; tr.loc = { k: 'q', x: c.targetX }; tr.path = null; }
          else sendToPool(S, tr);
        }
        break;
      case 'atQuay': { const c = cById(S, tr.crane); if (!c || !c.vessel || tr.retire) sendToPool(S, tr); break; }
      case 'toYard':
        if (t >= tr.t1) { tr.state = 'atYard'; tr.path = null; const b = bById(S, tr.block); const u = b.fill / BLK_CAP; tr.t1 = t + (60 + rng(S) * 60) * (1 + Math.max(0, u - 0.8) * 3); }
        break;
      case 'atYard':
        if (t >= tr.t1) {
          const b = bById(S, tr.block);
          if (tr.loaded) { b.fill = Math.min(BLK_CAP, b.fill + 1); tr.loaded = false; }
          const c = cById(S, tr.crane);
          if (!c || !c.vessel || tr.retire) { sendToPool(S, tr); break; }
          // rebalance: leave an over-served crane for the most under-served one
          let cc = c, lo = null, loN = 1e9; const cnt = id => S.trucks.reduce((a, x) => a + (x.crane === id), 0);
          for (const a of act) { const n = cnt(a.id); if (n < loN) { loN = n; lo = a; } }
          if (lo && lo !== c && cnt(c.id) - loN >= 2) { tr.crane = lo.id; cc = lo; }
          const v = vById(S, cc.vessel);
          if (v.load - v.loadDone - v.loadIP > 0) {
            const pb = b.fill > 2 ? b : chooseBlock(S, false, cc.x);
            pb.fill--; tr.loaded = true;
          }
          travel(S, tr, { k: 'q', x: cc.targetX }); tr.state = 'toQuay';
        }
        break;
    }
  }
  if (S.trucks.some(x => x.gone)) S.trucks = S.trucks.filter(x => !x.gone);

  // ---- gate and external trucks
  const G = S.gate, hr = (t / 3600) % 24;
  const diurnal = 0.35 + 0.85 * Math.exp(-(((hr - 10.5) / 3) ** 2)) + 0.7 * Math.exp(-(((hr - 16) / 2.6) ** 2));
  const rate = 62 * p.gateDemand * diurnal * (t < G.surgeUntil ? 1.8 : 1);
  G.acc += rate / 3600 * dt * (0.4 + rng(S) * 1.2);
  while (G.acc >= 1) { G.acc -= 1; G.queue.push({ id: 'X' + (++S.xid), arr: t }); }
  for (let i = 0; i < p.gateLanes; i++) {
    if (G.lanes[i] <= t && G.queue.length) {
      const x = G.queue.shift();
      G.lanes[i] = t + 150 + rng(S) * 160;
      const util = yardUtil(S);
      const pick = rng(S) < 0.5 + (util - 0.66) * 2.2;
      const b = chooseBlock(S, !pick, OFFGATE ? GX : GATE_LANE_X(i));
      const loc = gateIn(i);
      const tgt = { k: 'b', x: b.cx + (rng(S) - 0.5) * 70, z: b.az };
      const path = route(loc, tgt);
      x.lane = i; x.inAt = G.lanes[i]; x.block = b.id; x.pick = pick; x.state = 'in'; x.path = path; x.t0 = G.lanes[i]; x.t1 = G.lanes[i] + pathLen(path) / 6 + 4; x.tgt = tgt;
      G.visits.push(x);
    }
  }
  for (const x of G.visits) {
    if (x.state === 'in' && t >= x.t1) {
      x.state = 'yard'; const b = bById(S, x.block); const u = b.fill / BLK_CAP;
      x.t1 = t + (900 + rng(S) * 1200) * (1 + Math.max(0, u - 0.75) * 4);
    } else if (x.state === 'yard' && t >= x.t1) {
      const b = bById(S, x.block); if (x.pick) b.fill = Math.max(0, b.fill - 1); else b.fill = Math.min(BLK_CAP, b.fill + 1);
      x.state = 'out'; const back = gateOut(x.lane);
      x.path = route(x.tgt, back); x.t0 = t; x.t1 = t + pathLen(x.path) / 6 + 60;
    } else if (x.state === 'out' && t >= x.t1) { x.state = 'done'; S.turnLog.push({ t, m: (t - x.arr) / 60 }); }
  }
  if (G.visits.length && G.visits[0].state === 'done') G.visits = G.visits.filter(x => x.state !== 'done');

  // ---- sampling
  if (t >= S.nextSample) { S.nextSample = t + 600; sample(S); }
  if (t >= S.nextAlert) { S.nextAlert = t + 60; evalAlerts(S, p); }
}

export function init() {}
