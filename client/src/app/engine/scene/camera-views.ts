/* Camera views */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { GX, GZC, HALF, OFFGATE, SCALE, WD } from '../core/layout';
import { cam, controls } from './renderer';

export let VIEWS;

export function flyTo(pos?, tgt?, dur = 1.3) { TW.tween = { p0: cam.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...tgt), k: 0, dur }; }
export function flyToPoint(x?, z?, dist = 170) { const dir = cam.position.clone().sub(controls.target).setY(0).normalize(); if (!isFinite(dir.x)) dir.set(-0.6, 0, -0.8); flyTo([x + dir.x * dist, dist * 0.75, z + dir.z * dist], [x, 5, z]); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Camera views ================= */
  VIEWS = {
    overview: [[-430 * SCALE, 330 * SCALE, -470 * SCALE - WD * 0.6], [0, 0, 110 - WD * 0.5]],
    quay: [[-120, 95, -230 - WD], [30, 15, 10 - WD]],
    aerial: [[420 * SCALE, 360 * SCALE, 820], [-60, 0, 40 - WD * 0.3]],
    west: [[-790, 150, 110], [-470, 0, 250]],
    sitemap: [[-700, 330, 640], [-300, 0, 120]],   // like the NBCT site map: from the main road, looking out to the berths   // the west end: gate, main building, bike parking, mosque   // from the landside, like the aerial photos
    yard: [[260, 240, -10], [0, 0, 175]],
    gate: OFFGATE ? [[GX + 170, 140, GZC + 230], [GX - 30, 0, GZC]] : [[GX + 190, 120, 470], [GX, 0, 315]],
    anchor: [[-300, 260, -150], [0, 0, -520]],
    plan: [[0, 1150 * SCALE, 60], [0, 0, 175]],
    // presets matching Dhanu's site photos (Dec 8)
    photoAerial: [[HALF * 0.85, 520 * SCALE, 900], [-HALF * 0.15, 0, -WD * 0.4]],
    photoHQ: [[-HALF + 230, 75, 490], [-HALF + 60, 20, 300]],
    photoMosque: [[-HALF - 360, 170, 640], [-HALF - 60, 0, 290]],
  };
  TW.tween = null;
  cam.position.set(...VIEWS.overview[0]); controls.target.set(...VIEWS.overview[1]);
}
