/* Locations (saved in this browser; each one is its own simulated twin) */
import { clamp } from './dom-utils';

export let DEFAULT_LOCS, LOC_KEY, ACTIVE_KEY, store, LIMITS, LOCS, LOC, hashSeed;

export function cleanLoc(l?) {
  const o: any = { id: String(l.id || ('loc' + Date.now().toString(36))), name: String(l.name || 'Untitled terminal').slice(0, 60) };
  for (const k in LIMITS) o[k] = clamp(Math.round(+l[k] || DEFAULT_LOCS[0][k]), ...LIMITS[k]);
  o.offshore = typeof l.offshore === 'boolean' ? l.offshore : o.id === 'penang';   // Penang: wharf offshore, linked to the yard by causeways
  return o;
}
export function loadLocs() { try { const a = JSON.parse(store.get(LOC_KEY)); if (Array.isArray(a) && a.length) return a.map(cleanLoc); } catch (e) {} return DEFAULT_LOCS.map(cleanLoc); }
export function saveLocs(a?) { store.set(LOC_KEY, JSON.stringify(a)); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Locations (saved in this browser; each one is its own simulated twin) ================= */
  DEFAULT_LOCS = [{ id: 'penang', name: 'Penang Port Terminal', berths: 3, cranes: 12, yardCols: 7, yardRows: 4, gateLanes: 10, trucks: 34, offshore: true }];
  LOC_KEY = 'vai-twin.locations', ACTIVE_KEY = 'vai-twin.active';
  store = {
    get(k) { try { const v = localStorage.getItem(k); if (v != null) return v; } catch (e) {} try { return JSON.parse(window.name || '{}')[k] ?? null; } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} try { const o = JSON.parse(window.name || '{}'); o[k] = v; window.name = JSON.stringify(o); } catch (e) { window.name = JSON.stringify({ [k]: v }); } },
  };
  LIMITS = { berths: [1, 6], cranes: [2, 24], yardCols: [3, 12], yardRows: [1, 4], gateLanes: [2, 10], trucks: [10, 60] };
  LOCS = loadLocs();
  LOC = LOCS.find(l => l.id === store.get(ACTIVE_KEY)) || LOCS[0];
  hashSeed = s => { let h = 20261130; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h | 0; };
}
