/* Starts the twin: runs each module's start-up code in order, once the page's components are on screen. */
import { init as init0 } from './core/dom-utils';
import { init as init1 } from './core/locations';
import { init as init2 } from './core/layout';
import { init as init3 } from './sim/sim-state';
import { init as init4 } from './sim/routing';
import { init as init5 } from './sim/operations';
import { init as init6 } from './sim/step';
import { init as init7 } from './sim/metrics';
import { init as init8 } from './core/time-format';
import { init as init9 } from './sim/warmup';
import { init as init10 } from './sim/forecast';
import { init as init11 } from './scene/renderer';
import { init as init12 } from './scene/terrain';
import { init as init13 } from './scene/quay';
import { init as init14 } from './scene/buildings';
import { init as init15 } from './scene/penang-landside';
import { init as init16 } from './scene/light-masts';
import { init as init17 } from './scene/penang-site';
import { init as init18 } from './scene/static-scene';
import { init as init19 } from './scene/containers';
import { init as init20 } from './scene/cranes';
import { init as init21 } from './scene/vessels';
import { init as init22 } from './scene/trucks';
import { init as init23 } from './scene/selection-ring';
import { init as init24 } from './cctv/cctv-planning';
import { init as init25 } from './storage/blob-store';
import { init as init26 } from './site-image/site-image';
import { init as init27 } from './cameras/camera-feeds';
import { init as init28 } from './antennas/antennas';
import { init as init29 } from './scene/labels';
import { init as init30 } from './scene/camera-views';
import { init as init31 } from './scene/layers';
import { init as init32 } from './scene/scene-sync';
import { init as init33 } from './selection/inspector';
import { init as init34 } from './cameras/look-through';
import { init as init35 } from './panels/tabs-and-controls';
import { init as init36 } from './panels/kpis';
import { init as init37 } from './panels/berth-schedule';
import { init as init38 } from './panels/alerts';
import { init as init39 } from './panels/what-if';
import { init as init40 } from './locations/location-editor';
import { init as init41 } from './devices/device-manager';
import { init as init42 } from './cameras/real-view-capture';
import { init as init43 } from './devices/device-health';
import { init as init44 } from './cameras/camera-events';
import { init as init45 } from './auth/user-session';
import { init as init46 } from './cad/dxf-import';
import { init as init47 } from './cad/pdf-import';
import { init as init48 } from './devices/device-overview';
import { init as init49 } from './site-image/site-image-controls';
import { init as init50 } from './antennas/antenna-seed';
import { init as init51 } from './scene/site-labels';
import { init as init52 } from './core/main-loop';

let started = false;
export function startTwin(): void {
  if (started) return;
  started = true;
  init0();   // DOM and math helpers
  init1();   // Locations (saved in this browser; each one is its own simulated twin)
  init2();   // Terminal layout (metres; x along quay, z inland, water z<0)
  init3();   // Simulation core: state, vessels, schedule and fleet (pure data, so it can be cloned for forecasts)
  init4();   // Road routing for trucks
  init5();   // Yard and crane operations
  init6();   // Simulation step
  init7();   // Metrics, KPI history and alerts
  init8();   // Time formatting (terminal local time)
  init9();   // Boot the simulation with a warm-up so history and berths are realistic
  init10();   // Forecast: clone + fast-forward
  init11();   // 3D renderer, camera, controls and lights
  init12();   // Water, land, roads and fences
  init13();   // Fender line, offshore wharf and causeways
  init14();   // Buildings and the gate complex
  init15();   // Penang landside details from the aerial photos
  init16();   // Light masts
  init17();   // Penang site features from the NBCT site map
  init18();   // Built-in static scene and land materials
  init19();   // Container stacks and yard heatmap
  init20();   // Quay cranes
  init21();   // Vessels (created on demand)
  init22();   // Trucks: instanced terminal prime movers and external hauliers
  init23();   // Selection ring
  init24();   // CCTV planning layer
  init25();   // Uploaded images: browser storage (IndexedDB, falls back to memory)
  init26();   // Site image: aerial or plan photo under the 3D terminal
  init27();   // Real CCTV feeds: uploaded image or live source, calibrated and projected into 3D
  init28();   // Antennas: wireless APs, radio links, LTE/5G cells
  init29();   // Labels
  init30();   // Camera views
  init31();   // Layers
  init32();   // Per-frame sync of sim to scene
  init33();   // Selection and inspector
  init34();   // Look through a camera to calibrate it against its real image
  init35();   // Tabs, view buttons and speed controls
  init36();   // KPI tiles
  init37();   // Berth schedule (Gantt) with projection
  init38();   // Alerts panel
  init39();   // What-if controls, forecast and scenarios
  init40();   // Location switcher and editor
  init41();   // Device manager: add Dahua cameras and Mimosa antennas per location
  init42();   // Real view capture: stitch every calibrated camera into a top-down image
  init43();   // Device health: live from the local server, shown on the 3D map
  init44();   // Camera input: Dahua smart events become observed objects and feed the simulation
  init45();   // Signed-in user (only when served by the local proxy)
  init46();   // AutoCAD drawings: DXF (or DWG via the local server) turned into a 3D model
  init47();   // AutoCAD PDF plots to 3D: vector paths by PDF layer, scale calibration, tracing
  init48();   // Device overview: every camera and antenna across all locations
  init49();   // Site image controls
  init50();   // Antennas: restore or seed a few examples
  init51();   // Site labels: the zones, main building and gate (Penang)
  init52();   // Main loop
}
