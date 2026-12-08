/* Terminal layout (metres; x along quay, z inland, water z<0) */
import { LOC } from './locations';

export let BERTHS, WD, QUAY_LANE_Z, MAIN_Z, NORTH_Z, GATE_Z, ZMIN, COL_PITCH, BLK_LEN, BLK_DEP, BAYS, ROWS, TIERS, BLK_CAP, HALF, SCALE, YARD_ZONES, YARD_ZONE_NAMES, BLOCK_X, ZONE_OF, BLOCK_Z, CORRIDORS, nearG, GATE_LANES, CAUSEWAYS, nearCauseway, GATE_PITCH, GATE_LANE_X, OFFGATE, GATE_AX, gateLaneZ, gateIn, gateOut, GX, GZC, POOL_SPOT, VESSEL_NAMES, SERVICES, DEFAULT_P, P;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Terminal layout (metres; x along quay, z inland, water z<0) ================= */
  BERTHS = Array.from({ length: LOC.berths }, (_, i) => ({ id: 'B' + (i + 1), x: (i - (LOC.berths - 1) / 2) * 333, len: 330 }));
  WD = LOC.offshore ? 300 : 0;                       // how far the wharf sits out to sea (0 = quay on the shore)
  QUAY_LANE_Z = 16 - WD, MAIN_Z = 62, NORTH_Z = 272, GATE_Z = 318;
  ZMIN = -WD - 8;                                      // seaward edge of the paved area
  COL_PITCH = 135, BLK_LEN = 110, BLK_DEP = 20;
  BAYS = 8, ROWS = 7, TIERS = 5, BLK_CAP = BAYS * ROWS * TIERS;
  HALF = Math.max(520, LOC.berths * 333 / 2 + 10, LOC.yardCols * COL_PITCH / 2 + 60);   // half-width of the paved terminal
  SCALE = HALF / 520;
  // Penang: the yard is laid out in three zones with wide paved gaps between them, as in the aerial photos
  // Zone 1 is the offshore wharf; onshore, Zone 3 is the central yard behind the main building and Zone 2 the yard to its east
  YARD_ZONES = LOC.offshore && LOC.yardCols >= 4 ? (n => { const a = Math.ceil(n * 0.57); return [a, n - a]; })(LOC.yardCols) : null;
  YARD_ZONE_NAMES = ['ZONE 3', 'ZONE 2'];
  BLOCK_X = (() => {
    if (!YARD_ZONES) return Array.from({ length: LOC.yardCols }, (_, i) => (i - (LOC.yardCols - 1) / 2) * COL_PITCH);
    const pitch = 120, gap = 70, xs = []; let x = 0;
    YARD_ZONES.forEach((n, zi) => { for (let k = 0; k < n; k++) { xs.push(x); x += pitch; } x += gap - (zi === YARD_ZONES.length - 1 ? 0 : 0); });
    const mid = (xs[0] + xs[xs.length - 1]) / 2; return xs.map(v => v - mid);
  })();
  ZONE_OF = i => { if (!YARD_ZONES) return 0; let k = i; for (let z = 0; z < 3; z++) { if (k < YARD_ZONES[z]) return z; k -= YARD_ZONES[z]; } return 2; };
  BLOCK_Z = [95, 145, 195, 245].slice(0, LOC.yardRows);
  CORRIDORS = [LOC.offshore ? BLOCK_X[0] - 67 : -(HALF - 38), ...BLOCK_X.slice(0, -1).map((x, i) => (x + BLOCK_X[i + 1]) / 2), LOC.offshore ? BLOCK_X[BLOCK_X.length - 1] + 67 : HALF - 38];   // Penang: west road runs inside the gate/building strip
  nearG = x => CORRIDORS.reduce((a, g) => Math.abs(g - x) < Math.abs(a - x) ? g : a, CORRIDORS[0]);
  GATE_LANES = LOC.gateLanes;
  CAUSEWAYS = WD ? [-HALF * 0.62, 0, HALF * 0.62].map(Math.round) : [];
  nearCauseway = x => CAUSEWAYS.reduce((a, c) => Math.abs(c - x) < Math.abs(a - x) ? c : a, CAUSEWAYS[0]);
  GATE_PITCH = LOC.offshore ? 12 : 13;
  GATE_LANE_X = i => (LOC.offshore ? -HALF + 128 : 110) + i * GATE_PITCH;   // Penang: just east of the main building, facing the highway (photo)
  // Penang: the gate sits right beside the office at the seaward west corner. Lanes run east-west; trucks arrive
  // along an access road on the west shore from the highway and leave the same way.
  OFFGATE = false, GATE_AX = -524;   // (east-west gate variant, unused) Penang's gate faces the highway as in the photo
  gateLaneZ = i => 290 + i * 6;
  gateIn = i => OFFGATE ? { k: 'g', x: -506, z: gateLaneZ(i) } : { k: 'g', x: GATE_LANE_X(i), z: GATE_Z };
  gateOut = i => OFFGATE ? { k: 'g', x: GATE_AX, z: 362, exit: true } : { k: 'g', x: GATE_LANE_X(i) + 70, z: GATE_Z };
  GX = OFFGATE ? -486 : GATE_LANE_X((LOC.gateLanes - 1) / 2), GZC = OFFGATE ? 317 : 320;
  POOL_SPOT = i => ({ x: (LOC.offshore ? 292 : -462) + (i % 15) * 9, z: 288 + Math.floor(i / 15) * 9 });   // Penang: truck park on the east side, CFS by the office
  VESSEL_NAMES = ['Meridian Star', 'Selat Pioneer', 'Andaman Crest', 'Kestrel Bay', 'Orient Halcyon', 'Coral Vantage', 'Lumen Trader', 'Pacific Ardent', 'Northern Lyra', 'Sunda Express', 'Teak Horizon', 'Monsoon Spirit', 'Azure Harbinger', 'Celadon Wave', 'Iron Heron', 'Bayan Voyager', 'Jade Corsair', 'Straits Endeavour', 'Silver Kingfisher', 'Gulf Sentinel'];
  SERVICES = ['AEX2', 'IAX', 'FEX4', 'CIX', 'SEA3', 'ME1', 'AUS2', 'RSX'];
  DEFAULT_P = { trucks: LOC.trucks, cranesPerVessel: 4, craneRate: 28, arrivalHrs: 9, gateLanes: Math.min(4, GATE_LANES), gateDemand: 1 };
  P = { ...DEFAULT_P };
}
