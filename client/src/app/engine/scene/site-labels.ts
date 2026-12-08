/* Site labels: the zones, main building and gate (Penang) */
import { TW } from '../core/shared-state';
import { LOC } from '../core/locations';
import { BERTHS, BLOCK_X, GX, GZC, HALF, WD, YARD_ZONES, YARD_ZONE_NAMES } from '../core/layout';
import { mkLabel, placeLabel } from './labels';
import { layers } from './layers';

export let siteLabels;

export function syncSiteLabels() { for (const l of siteLabels) placeLabel(l.el, l.x, l.y, l.z, layers.labels && TW.builtinShown); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Site labels: the zones, main building and gate (Penang) ================= */
  siteLabels = [];
  if (LOC.offshore) {
    const add = (text, x, y, z) => { const el = mkLabel('z'); el.textContent = text; siteLabels.push({ el, x, y, z }); };
    add('Zone 1 · Wharf', -HALF + 90, 40, -WD + 20);
    if (YARD_ZONES) { let k = 0; YARD_ZONES.forEach((n, zi) => { add(YARD_ZONE_NAMES[zi].replace('ZONE', 'Zone') + (zi === 0 ? ' · Container Yard (Import / Export)' : ' · Container Yard'), (BLOCK_X[k] + BLOCK_X[k + n - 1]) / 2, 30, 170); k += n; }); }
    add('Administration Building', -HALF + 72, 64, 292);
    add('Gate Complex (In / Out)', GX + 20, 30, GZC);
    add('Main Entrance', GX + 60, 6, 382);
    BERTHS.forEach((b, i) => add('Berth ' + (i + 1), b.x, 58, -WD - 34));
    add('CFS / Empty Depot', 493, 40, 60); add('Maintenance & Workshop', 493, 26, 165); add('Equipment Parking', 493, 12, 262);
  }
}
