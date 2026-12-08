/* Real CCTV feeds: uploaded image or live source, calibrated and projected into 3D */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { LOC, store } from '../core/locations';
import { scene } from '../scene/renderer';
import { CAM_TYPES, buildCamGfx, cams } from '../cctv/cctv-planning';
import { blobStore } from '../storage/blob-store';
import { layers } from '../scene/layers';
import { renderLiveBits } from '../selection/inspector';

export let CAMS_KEY, LENS_DEFAULT, SRC_KINDS, camCal, projGroup, projGeo, PROJ_VS, PROJ_FS, lensCam, mediaAspect, hlsLib, bust, mjpegTick;

export function poseLens(c?, lc?, aspect?, vfovDeg?) {
  const yaw = c.yaw * Math.PI / 180, tilt = c.tilt * Math.PI / 180;
  lc.position.set(c.x, c.h, c.z);
  lc.lookAt(c.x + Math.cos(yaw) * Math.cos(tilt), c.h - Math.sin(tilt), c.z + Math.sin(yaw) * Math.cos(tilt));
  lc.aspect = aspect; lc.fov = vfovDeg ?? 2 * Math.atan(Math.tan(c.lfov * Math.PI / 360) / aspect) * 180 / Math.PI;
  lc.updateProjectionMatrix(); lc.updateMatrixWorld();
}
export function updateProjection(c?) {
  const L = c.live; if (!L || !L.mesh) return;
  L.aspect = mediaAspect(L.el) || L.aspect || 16 / 9;
  poseLens(c, lensCam, L.aspect);
  const u = L.mat.uniforms;
  u.pv.value.multiplyMatrices(lensCam.projectionMatrix, lensCam.matrixWorldInverse);
  u.cpos.value.set(c.x, c.h, c.z); u.opacity.value = c.op;
  const R = Math.min(420, c.h / Math.tan(Math.max(2, c.tilt - c.lfov / 3) * Math.PI / 180) + 40);
  u.range.value = R; L.mesh.scale.set(R * 2, R * 2, 1); L.mesh.position.set(c.x, 0.5, c.z);
}
// Build the GPU side once the media can be read; cross-origin feeds without CORS still preview in the panel
export function attachTexture(c?) {
  const L = c.live; if (!L || L.mesh || !L.webgl) return;
  // Images go through a canvas at their natural size: three.js sizes an <img> texture by its on-screen size, which breaks once it is shown in the panel
  let tex;
  if (L.el.tagName === 'VIDEO') tex = new THREE.VideoTexture(L.el);
  else { L.cv = document.createElement('canvas'); tex = new THREE.CanvasTexture(L.cv); }
  tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, pv: { value: new THREE.Matrix4() }, cpos: { value: new THREE.Vector3() }, opacity: { value: 1 }, range: { value: 100 } }, vertexShader: PROJ_VS, fragmentShader: PROJ_FS, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(projGeo, mat); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.visible = layers.proj; projGroup.add(mesh);
  Object.assign(L, { tex, mat, mesh }); refreshImgTex(L); updateProjection(c);
}
export function refreshImgTex(L?) {
  if (!L || !L.cv || !L.tex) return;
  const w = L.el.naturalWidth, h = L.el.naturalHeight; if (!w || !h) return;
  if (L.cv.width !== w || L.cv.height !== h) {
    L.cv.width = w; L.cv.height = h; L.tex.dispose();
    L.tex = new THREE.CanvasTexture(L.cv); L.tex.minFilter = THREE.LinearFilter; L.tex.generateMipmaps = false; L.mat.uniforms.map.value = L.tex;
  }
  try { L.cv.getContext('2d').drawImage(L.el, 0, 0, w, h); L.tex.needsUpdate = true; } catch (e) { /* cross-origin frame */ }
}
export function stopCamSource(c?) {
  const L = c.live; if (!L) return;
  clearInterval(L.timer); if (L.hls) L.hls.destroy();
  if (L.el.tagName === 'VIDEO') { L.el.pause(); L.el.removeAttribute('src'); L.el.load(); } else L.el.src = '';
  if (L.blobUrl) URL.revokeObjectURL(L.blobUrl);
  if (L.mesh) { projGroup.remove(L.mesh); L.mat.dispose(); L.tex.dispose(); }
  L.el.remove(); c.live = null;
}
export function loadHls() { return hlsLib || (hlsLib = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'; s.onload = () => res((window as any).Hls); s.onerror = () => rej(new Error('Could not load the HLS player')); document.head.appendChild(s); })); }
export async function startCamSource(c?) {
  stopCamSource(c);
  const s = c.src; if (!s || s.kind === 'none') { renderLiveBits(); return; }
  if (s.kind !== 'upload' && !s.url) { renderLiveBits(); return; }
  // Dahua sources go through the local proxy (server/proxy.js), which adds digest auth and CORS
  const kind = s.kind === 'dahua' ? 'snapshot' : s.kind === 'dahuaLive' ? 'mjpeg' : s.kind;
  const url = s.kind === 'dahua' ? 'api/dahua/' + encodeURIComponent(s.url) + '/snapshot' : s.kind === 'dahuaLive' ? 'api/go2rtc/api/stream.mjpeg?src=' + encodeURIComponent(s.url) : s.url;
  const isVid = kind === 'hls' || kind === 'video';
  const el: any = document.createElement(isVid ? 'video' : 'img');
  el.className = 'feed';
  const L: any = c.live = { el, kind, url, status: 'connecting', webgl: true, last: 0, aspect: 16 / 9 };
  const ok = () => { if (c.live !== L) return; L.status = 'live'; L.last = L.lastOk = Date.now(); L.err = ''; attachTexture(c); refreshImgTex(L); updateProjection(c); renderLiveBits(); };
  const fail = msg => { if (c.live !== L) return; L.status = 'error'; L.err = msg; renderLiveBits(); };
  if (isVid) {
    Object.assign(el, { muted: true, autoplay: true, playsInline: true, loop: kind === 'video', crossOrigin: 'anonymous' });
    el.addEventListener('loadeddata', ok); el.addEventListener('timeupdate', () => { L.last = Date.now(); });
    el.addEventListener('error', () => fail('The video could not be played. Check the URL and that the server allows cross-origin (CORS) access.'));
    if (kind === 'hls' && !el.canPlayType('application/vnd.apple.mpegurl')) {
      try { const Hls = await loadHls(); if (c.live !== L) return; L.hls = new Hls(); L.hls.loadSource(url); L.hls.attachMedia(el); L.hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) fail('HLS stream error: ' + d.details); }); }
      catch (e) { fail(e.message); }
    } else el.src = url;
    el.play().catch(() => {});
  } else {
    el.crossOrigin = 'anonymous';
    el.onload = ok;
    el.onerror = () => {
      if (L.webgl && kind !== 'upload') { L.webgl = false; el.removeAttribute('crossorigin'); el.src = kind === 'snapshot' ? bust(url) : url; L.note = 'Showing in the panel only: the server does not allow cross-origin (CORS) access, so it cannot be projected into 3D.'; return; }
      fail(kind === 'upload' ? 'The saved image could not be read.' : s.kind === 'dahua' ? 'No snapshot from the camera. Check that the local proxy is running (node server/proxy.js) and the camera ID, address and login in server/config.json.' : s.kind === 'dahuaLive' ? 'No video from go2rtc. Check that go2rtc is running, has a stream with this name, and that the local proxy is running.' : 'No image from that URL. Check it opens in a browser tab on this computer.');
    };
    if (kind === 'upload') {
      const b = await blobStore.get('cam:' + LOC.id + ':' + c.id); if (c.live !== L) return;
      if (!b) { fail('No image uploaded yet.'); return; }
      L.blobUrl = URL.createObjectURL(b); el.src = L.blobUrl;
    } else if (kind === 'snapshot') {
      el.src = bust(url);
      L.timer = setInterval(() => { el.src = bust(url); }, Math.max(1, +s.every || 5) * 1000);
    } else el.src = url;   // MJPEG: the browser keeps the <img> updating
  }
  renderLiveBits();
}
export function tickFeeds(dt?) {
  mjpegTick += dt; if (mjpegTick < 0.12) return; mjpegTick = 0;
  for (const c of cams) { const L = c.live; if (L && L.tex && L.kind === 'mjpeg' && L.el.complete) { refreshImgTex(L); L.last = Date.now(); } }
}
export function saveCams() { if (TW.camsLoaded) store.set(CAMS_KEY, JSON.stringify(cams.map(c => ({ id: c.id, name: c.name || '', type: c.type, x: +(+c.x).toFixed(1), z: +(+c.z).toFixed(1), yaw: +(+c.yaw).toFixed(1), h: c.h, tilt: c.tilt, lfov: c.lfov, op: c.op, src: c.src })))); }
export function loadCams() {
  let a = null; try { a = JSON.parse(store.get(CAMS_KEY)); } catch (e) {}
  if (!Array.isArray(a) || !a.length) return false;
  for (const s of a) { if (!CAM_TYPES[s.type]) continue; const c = camCal({ ...s }); cams.push(c); buildCamGfx(c); const n = +String(c.id).split('-').pop(); if (n > TW.camSeq) TW.camSeq = n; }
  return true;
}
export function dropCamImage(c?) { stopCamSource(c); if (c.src && c.src.kind === 'upload') blobStore.del('cam:' + LOC.id + ':' + c.id); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Real CCTV feeds: each camera can show an uploaded image or a live source, calibrated and projected into 3D ================= */
  CAMS_KEY = 'vai-twin.cams.' + LOC.id;
  LENS_DEFAULT = { BUL: { tilt: 18, lfov: 60 }, PAN: { tilt: 25, lfov: 100 }, FSH: { tilt: 70, lfov: 110 } };
  SRC_KINDS = { none: 'No feed', upload: 'Uploaded image', snapshot: 'Snapshot URL (polled)', mjpeg: 'MJPEG stream URL', hls: 'HLS stream (.m3u8)', video: 'Video URL (mp4/webm)', dahua: 'Dahua snapshot (local proxy)', dahuaLive: 'Dahua live video (go2rtc)' };
  camCal = c => { const d = LENS_DEFAULT[c.type]; c.h ??= 14; c.tilt ??= d.tilt; c.lfov ??= d.lfov; c.op ??= 0.9; c.src ??= { kind: c.img ? 'upload' : 'none', url: '', every: 5 }; return c; };
  projGroup = new THREE.Group(); scene.add(projGroup);
  projGeo = new THREE.PlaneGeometry(1, 1);
  PROJ_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  PROJ_FS = 'uniform sampler2D map; uniform mat4 pv; uniform vec3 cpos; uniform float opacity; uniform float range; varying vec3 vW;' +
    'void main(){ vec4 c = pv * vec4(vW,1.0); if (c.w <= 0.0) discard; vec3 n = c.xyz / c.w; if (abs(n.x) > 1.0 || abs(n.y) > 1.0) discard;' +
    ' vec2 uv = n.xy * 0.5 + 0.5; float e = smoothstep(0.0, 0.04, min(min(uv.x, 1.0-uv.x), min(uv.y, 1.0-uv.y)));' +
    ' float d = distance(vW.xz, cpos.xz); float f = 1.0 - smoothstep(range * 0.8, range, d);' +
    ' gl_FragColor = vec4(texture2D(map, uv).rgb, opacity * e * f); }';
  lensCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 2000);
  mediaAspect = el => el.tagName === 'VIDEO' ? (el.videoWidth && el.videoWidth / el.videoHeight) : (el.naturalWidth && el.naturalWidth / el.naturalHeight);
  hlsLib = null;
  bust = u => u + (u.includes('?') ? '&' : '?') + '_t=' + Date.now();
  // MJPEG frames arrive inside one <img>; re-upload them to the GPU a few times a second
  mjpegTick = 0;
  TW.camsLoaded = false;
}
