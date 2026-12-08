/* 3D renderer, camera, controls and lights */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { $ } from '../core/dom-utils';
import { HALF, SCALE } from '../core/layout';

export let canvas, stage, renderer, scene, cam, controls, hemi, sun, M, box;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= 3D scene ================= */
  canvas = $('#c'), stage = $('#stage');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0e1a20, 1200 * SCALE, 4200 * SCALE);
  cam = new THREE.PerspectiveCamera(42, 1, 2, 8000);
  controls = new OrbitControls(cam, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 40; controls.maxDistance = 2600 * SCALE;
  controls.screenSpacePanning = false;

  hemi = new THREE.HemisphereLight(0xbfd8e6, 0x2a2a22, 0.6); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff1dc, 1.2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -(HALF + 100), right: HALF + 100, top: 520, bottom: -520, near: 10, far: 2600 * SCALE });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target); sun.target.position.set(0, 0, 120);

  M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0.1, ...o });
  box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
}
