/* Simulation core: state, vessels, schedule and fleet (pure data, so it can be cloned for forecasts) */
import { LOC } from '../core/locations';
import { BERTHS, BLK_CAP, BLOCK_X, BLOCK_Z, HALF, P, POOL_SPOT, SERVICES, VESSEL_NAMES } from '../core/layout';

export let vById, cById, bById, berthOf, vDone;

/* ================= Simulation core (pure data, so it can be cloned for forecasts) ================= */
export function rng(S?) { let t = (S.seed = (S.seed + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

export function makeSim(seed?, startT?) {
  const S = { t: startT, seed, vid: 0, tid: 0, xid: 0, lastEta: startT - 6 * 3600, berths: BERTHS.map(b => ({ id: b.id, x: b.x, len: b.len, vessel: null })),
    vessels: [], cranes: [], trucks: [], blocks: [], gate: { queue: [], lanes: new Array(10).fill(-1e9), visits: [], acc: 0, surgeUntil: -1e9 },
    moveLog: [], turnLog: [], waitLog: [], hist: [], nextSample: startT, nextAlert: startT, alerts: {}, alertLog: [], movesToday: 0, day: Math.floor(startT / 86400), totalMoves: 0 };
  const nC = LOC.cranes, cx0 = -(HALF - 50), cdx = 2 * (HALF - 50) / Math.max(1, nC - 1);
  for (let i = 0; i < nC; i++) S.cranes.push({ id: 'QC' + String(i + 1).padStart(2, '0'), x: cx0 + i * cdx, targetX: cx0 + i * cdx, status: 'idle', vessel: null, busy: false, busyStart: 0, busyUntil: 0, truck: null, moveType: null, starve: 0, faultUntil: 0, moves: 0, faultWhy: '' });
  BLOCK_Z.forEach((cz, r) => BLOCK_X.forEach((cx, c) => S.blocks.push({ id: 'ABCD'[r] + (c + 1), cx, cz, az: cz - 16, fill: Math.round(BLK_CAP * (LOC.offshore ? 0.78 + rng(S) * 0.16 : 0.6 + rng(S) * 0.3)) })));
  syncFleet(S, P);
  return S;
}

export function newVessel(S?, eta?) {
  const loa = Math.round(205 + rng(S) * 120), beam = Math.round(30 + (loa - 205) / 120 * 18);
  const moves = Math.round(loa * 4.6 * (0.6 + rng(S) * 0.6));
  const discharge = Math.round(moves * (0.42 + rng(S) * 0.16));
  const n = S.vid++;
  return { id: 'V' + n, name: VESSEL_NAMES[n % VESSEL_NAMES.length], svc: SERVICES[Math.floor(rng(S) * SERVICES.length)], voy: (240 + n) + (rng(S) < 0.5 ? 'E' : 'W'),
    loa, beam, moves, discharge, load: moves - discharge, disDone: 0, loadDone: 0, disIP: 0, loadIP: 0, fill0: 0.55 + rng(S) * 0.35,
    eta, state: 'scheduled', arr: null, berth: null, p0: 0, p1: 0, berthedAt: null, dep: null, wait: 0, aslot: 0, nextAssign: 0 };
}
export function spawnSchedule(S?, p?) { while (S.lastEta < S.t + 54 * 3600) { S.lastEta += p.arrivalHrs * 3600 * (0.55 + rng(S) * 0.9); S.vessels.push(newVessel(S, S.lastEta)); } }
export function reschedule(S?, p?) {
  S.vessels = S.vessels.filter(v => v.state !== 'scheduled');
  S.lastEta = Math.max(S.t - p.arrivalHrs * 1800, ...S.vessels.map(v => v.eta));
  spawnSchedule(S, p);
}

export function syncFleet(S?, p?) {
  const live = S.trucks.filter(t => !t.retire);
  if (live.length < p.trucks) {
    for (let i = live.length; i < p.trucks; i++) {
      const used = new Set(S.trucks.map(t => t.spot));
      let spot = 0; while (used.has(spot)) spot++;
      const sp = POOL_SPOT(spot);
      S.trucks.push({ id: 'PM' + String(++S.tid).padStart(2, '0'), spot, state: 'idle', crane: null, block: null, loaded: false, path: null, t0: 0, t1: 0, loc: { k: 'p', x: sp.x, z: sp.z }, qArr: 0 });
    }
  } else if (live.length > p.trucks) {
    let n = live.length - p.trucks;
    for (const t of live.slice().reverse()) { if (n <= 0) break; t.retire = true; n--; }
  }
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  vById = (S, id) => S.vessels.find(v => v.id === id);
  cById = (S, id) => S.cranes.find(c => c.id === id);
  bById = (S, id) => S.blocks.find(b => b.id === id);
  berthOf = (S, v) => S.berths.find(b => b.id === v.berth);
  vDone = v => v.disDone + v.loadDone;
}
