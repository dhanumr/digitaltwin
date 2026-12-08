/* Boot the simulation with a warm-up so history and berths are realistic */
import { LOC, hashSeed } from '../core/locations';
import { P } from '../core/layout';
import { makeSim, spawnSchedule } from './sim-state';
import { step } from './step';

export let Sim;

export function warmup() { while (Sim.t < 9.5 * 3600) step(Sim, P, 2); /* start mid-morning, in daylight */ Sim.alertLog = Sim.alertLog.slice(0, 6); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Boot the simulation with a warm-up so history and berths are realistic ================= */
  Sim = makeSim(LOC.id === 'penang' ? 20261130 : hashSeed(LOC.id), -20 * 3600);
  spawnSchedule(Sim, P);
}
