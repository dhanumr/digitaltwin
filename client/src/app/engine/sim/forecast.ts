/* Forecast: clone + fast-forward */
import { P } from '../core/layout';
import { reschedule, syncFleet } from './sim-state';
import { step } from './step';
import { yardUtil } from './metrics';
import { Sim } from './warmup';

/* ================= Forecast: clone + fast-forward ================= */
export function forecast(params?, hours = 24) {
  const S = structuredClone(Sim);
  if (params.arrivalHrs !== P.arrivalHrs) reschedule(S, params);
  syncFleet(S, params);
  const m0 = S.totalMoves, w0 = S.waitLog.length; let peakQ = 0, yardPeak = 0, turnSum = 0, turnN = 0, starve = 0, n = 0, occ = 0;
  const end = S.t + hours * 3600;
  let lastTurn = S.turnLog.length ? S.turnLog[S.turnLog.length - 1].t : -1;
  while (S.t < end) {
    step(S, params, 5);
    if (++n % 12 === 0) {
      peakQ = Math.max(peakQ, S.gate.queue.length); yardPeak = Math.max(yardPeak, yardUtil(S));
      for (const x of S.turnLog) if (x.t > lastTurn) { turnSum += x.m; turnN++; lastTurn = x.t; }
      const crew = S.cranes.filter(c => c.vessel); starve += crew.length ? crew.reduce((a, c) => a + c.starve, 0) / crew.length : 0;
      occ += S.berths.filter(b => b.vessel).length / S.berths.length;
    }
  }
  const samples = n / 12; const waits = S.waitLog.slice(w0);
  return { moves: S.totalMoves - m0, wait: waits.length ? waits.reduce((a, x) => a + x.h, 0) / waits.length : 0, peakQ, turn: turnN ? turnSum / turnN : 0, yardPeak, starve: starve / samples, occ: occ / samples, served: waits.length };
}

export function init() {}
