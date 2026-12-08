/* Road routing for trucks */
import { CAUSEWAYS, MAIN_Z, NORTH_Z, OFFGATE, QUAY_LANE_Z, WD, nearG } from '../core/layout';

export let cwEast, cwWest, QUAY_OUT_Z;

export function exitPts(l?, leaving = true) {
  if (l.k === 'q') {
    if (!WD) return [[l.x, QUAY_LANE_Z], [l.x, MAIN_Z]];
    if (leaving) { const cw = cwWest(l.x); return [[l.x, QUAY_LANE_Z], [l.x, QUAY_OUT_Z], [cw - 5, QUAY_OUT_Z], [cw - 5, MAIN_Z]]; }
    const cw = cwEast(l.x); return [[l.x, QUAY_LANE_Z], [cw + 5, QUAY_LANE_Z], [cw + 5, MAIN_Z]];
  }
  if (l.k === 'b') { const g = nearG(l.x); return [[l.x, l.z], [g, l.z]]; }
  if (OFFGATE) return l.exit ? [[l.x, l.z], [l.x, NORTH_Z]] : [[l.x, l.z], [-430, l.z], [-430, NORTH_Z]];
  const g = nearG(l.x); return [[l.x, l.z], [l.x, NORTH_Z], [g, NORTH_Z]];
}
export function route(a?, b?) {
  const A = exitPts(a, true), B = exitPts(b, false).reverse();
  const ea = A[A.length - 1], eb = B[0];
  let mid = [];
  if (Math.abs(ea[0] - eb[0]) > 0.5) {
    const cm = Math.abs(ea[1] - MAIN_Z) + Math.abs(eb[1] - MAIN_Z), cn = Math.abs(ea[1] - NORTH_Z) + Math.abs(eb[1] - NORTH_Z);
    const zh = cm <= cn ? MAIN_Z : NORTH_Z; mid = [[ea[0], zh], [eb[0], zh]];
  }
  const pts = [...A, ...mid, ...B], out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > 0.5) out.push(p); }
  return out;
}
export function pathLen(p?) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }
export function travel(S?, tr?, to?, speed = 7.5) { tr.path = route(tr.loc, to); tr.t0 = S.t; tr.t1 = S.t + pathLen(tr.path) / speed + 4; tr.loc = to; }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* Road routing: every place exits onto a corridor, corridors join the main quay road or the north road */
  // Offshore wharf (Dhanu's annotated aerial photo): one-way loop. Trucks run east along the main road, go out to the wharf on the
  // causeway east of their crane (inner lane), and come back on the causeway west of it (outer lane), then into the yard.
  cwEast = x => CAUSEWAYS.find(c => c >= x - 1) ?? CAUSEWAYS[CAUSEWAYS.length - 1];
  cwWest = x => [...CAUSEWAYS].reverse().find(c => c <= x + 1) ?? CAUSEWAYS[0];
  QUAY_OUT_Z = QUAY_LANE_Z + 10;
}
