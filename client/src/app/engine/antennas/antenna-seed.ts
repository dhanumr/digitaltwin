/* Antennas: restore or seed a few examples */
import { TW } from '../core/shared-state';
import { BLOCK_X, COL_PITCH, HALF } from '../core/layout';
import { addAnt, ants, loadAnts, saveAnts } from './antennas';

/* ================= Antennas: restore or seed a few examples ================= */
export function setAntApi(a?) { a.mode ??= a.api ? 'url' : 'sim'; a.api = a.mode === 'mimosa' && a.ref ? 'api/mimosa/' + encodeURIComponent(a.ref) + '/status' : a.mode === 'url' ? a.ref : ''; }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  if (!loadAnts()) {
    addAnt('link', -(HALF - 70), 300, 'Admin radio link');
    addAnt('ap', BLOCK_X[0] - COL_PITCH / 2, 170, 'Yard AP west');
    addAnt('ap', BLOCK_X[BLOCK_X.length - 1] + COL_PITCH / 2, 170, 'Yard AP east');
    addAnt('lte', 120, 48, 'Quay LTE cell');
  }
  ants.forEach(a => { a.ref ??= a.mode === 'url' ? a.api : ''; setAntApi(a); }); TW.antsLoaded = true; saveAnts();
}
