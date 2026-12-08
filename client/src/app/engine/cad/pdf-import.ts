/* AutoCAD PDF plots to 3D: vector paths by PDF layer, scale calibration, tracing */
import * as THREE from 'three';
import { $, clamp } from '../core/dom-utils';
import { LOC } from '../core/locations';
import { HALF } from '../core/layout';
import { cam, canvas, controls, scene } from '../scene/renderer';
import { blobStore, shrinkImage } from '../storage/blob-store';
import { placeSite, renderSiteUI, saveSite, setSiteBlob, site } from '../site-image/site-image';
import { VIEWS, flyTo } from '../scene/camera-views';
import { exitThrough, stopPlacing, through } from '../cameras/look-through';
import { startPlace } from '../devices/device-manager';
import { CAD_DEF_H, CAD_TYPES, buildCad, cad, joinSegments, loadPdfJs, pdfToImage, saveCad } from './dxf-import';

export let mulM, calib, calibGeo, calibMat, tracing, traceMat, traceDot;

export async function pdfPages(file?) { const lib = await loadPdfJs(); const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise; return { lib, doc }; }
export async function extractPdfVectors(lib?, doc?, pageNo?) {
  const page = await doc.getPage(pageNo), ops = await page.getOperatorList(), O = lib.OPS;
  let groups = {}; try { const cfg = await doc.getOptionalContentConfig(); groups = (cfg && cfg.getGroups && cfg.getGroups()) || {}; } catch (e) {}
  const hasLayers = Object.keys(groups).length > 0;
  let ctm = [1, 0, 0, 1, 0, 0]; const stack = [], mc = []; let stroke = [0, 0, 0], fill = [0, 0, 0], lastPath = null;
  const ents = [];
  const hex = c => { const k = c.some(v => v > 1) ? 1 : 255; return '#' + c.slice(0, 3).map(v => Math.round(v * k).toString(16).padStart(2, '0')).join(''); };
  const curLayer = () => { for (let i = mc.length - 1; i >= 0; i--) if (mc[i]) return mc[i]; return hasLayers ? '(no layer)' : 'Colour ' + hex(stroke); };
  const T = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
  const bez = (p0, p1, p2, p3, out) => { for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); } };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === O.save) stack.push(ctm.slice());
    else if (fn === O.restore) ctm = stack.pop() || ctm;
    else if (fn === O.transform) ctm = mulM(a, ctm);
    else if (fn === O.paintFormXObjectBegin) { stack.push(ctm.slice()); if (a && a[0]) ctm = mulM(a[0], ctm); }
    else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === O.beginMarkedContentProps) mc.push(a && a[0] === 'OC' && a[1] && a[1].id ? ((groups[a[1].id] || {}).name || a[1].id) : null);
    else if (fn === O.beginMarkedContent) mc.push(null);
    else if (fn === O.endMarkedContent) mc.pop();
    else if (fn === O.setStrokeRGBColor) stroke = Array.from(a);
    else if (fn === O.setFillRGBColor) fill = Array.from(a);
    else if (lastPath && (fn === O.fill || fn === O.eoFill || fn === O.fillStroke || fn === O.eoFillStroke || fn === O.closeFillStroke || fn === O.closeEOFillStroke || fn === O.closeStroke)) {
      for (let k = lastPath[0]; k < lastPath[1]; k++) if (ents[k].pts.length > 2) ents[k].closed = true; lastPath = null;
    } else if (lastPath && fn === O.endPath) { ents.splice(lastPath[0], lastPath[1] - lastPath[0]); lastPath = null; }   // clipping path, not drawn
    else if (fn === O.constructPath) {
      const first = ents.length;
      const [pops, coords] = a, layer = curLayer(); let j = 0, cur = null, start = null, pts = null;
      const flush = closed => { if (pts && pts.length > 1) { const f = pts[0], l = pts[pts.length - 1]; const auto = Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-3; if (auto) pts.pop(); ents.push({ layer, pts, closed: closed || auto }); } pts = null; };
      for (const op of pops) {
        if (op === O.moveTo) { flush(false); cur = T(coords[j++], coords[j++]); start = cur; pts = [cur]; }
        else if (op === O.lineTo) { cur = T(coords[j++], coords[j++]); (pts || (pts = [start || cur])).push(cur); }
        else if (op === O.curveTo) { const p1 = T(coords[j++], coords[j++]), p2 = T(coords[j++], coords[j++]), p3 = T(coords[j++], coords[j++]); bez(cur, p1, p2, p3, pts || (pts = [cur])); cur = p3; }
        else if (op === O.curveTo2) { const p2 = T(coords[j++], coords[j++]), p3 = T(coords[j++], coords[j++]); bez(cur, cur, p2, p3, pts || (pts = [cur])); cur = p3; }
        else if (op === O.curveTo3) { const p1 = T(coords[j++], coords[j++]), p3 = T(coords[j++], coords[j++]); bez(cur, p1, p3, p3, pts || (pts = [cur])); cur = p3; }
        else if (op === O.closePath) { flush(true); cur = start; }
        else if (op === O.rectangle) { flush(false); const x = coords[j++], y = coords[j++], w = coords[j++], h = coords[j++]; ents.push({ layer, pts: [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)], closed: true }); }
      }
      flush(false);
      lastPath = [first, ents.length];
    } else if (fn !== O.setStrokeRGBColor && fn !== O.setFillRGBColor) lastPath = null;
  }
  // drop the sheet border / title-block frame (one outline enclosing nearly the whole page)
  const vp = page.getViewport({ scale: 1 }), pw = vp.width, ph = vp.height;
  const big = e => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of e.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return (x1 - x0) > pw * 0.9 && (y1 - y0) > ph * 0.85; };
  const kept = joinSegments(ents, [0, 0, pw, ph]).filter(e => !big(e));   // join broken outlines first so a segmented sheet border is caught too
  if (!kept.length) return null;
  const layers = {};
  for (const e of kept) { const l = layers[e.layer] || (layers[e.layer] = { n: 0, closed: 0, color: 7 }); l.n++; if (e.closed && e.pts.length > 2) l.closed++; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of kept) for (const [x, y] of e.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // until calibrated, size the drawing to roughly the width of the terminal
  return { ents: kept, layers, units: -1, inserts: 0, skipped: 0, bbox: [x0, y0, x1, y1], mpu: (HALF * 2) / Math.max(1, x1 - x0), fromPdf: true, pdfLayers: hasLayers, joined: true };
}
// Upload handler part for PDFs: pick the page, try vectors, otherwise fall back to an underlay to trace over
export async function importPdf(file?, msg?) {
  const { lib, doc } = await pdfPages(file);
  let pageNo = 1;
  if (doc.numPages > 1) {
    const v = prompt(`This PDF has ${doc.numPages} pages. Which page is the site plan?`, '1'); if (v === null) throw new Error('Cancelled');
    pageNo = clamp(parseInt(v, 10) || 1, 1, doc.numPages);
  }
  msg.textContent = `Reading vector outlines from page ${pageNo}…`;
  const data = await extractPdfVectors(lib, doc, pageNo);
  const closed = data ? data.ents.filter(e => e.closed).length : 0;
  if (!data || data.ents.length < 5) {
    msg.textContent = 'No drawing outlines found (this looks like a scanned or image PDF). Using it as the site image so you can trace over it…';
    const b = await shrinkImage(await pdfToImage(file, pageNo), 4096); await blobStore.set('site:' + LOC.id, b); await setSiteBlob(b); site.p.fromCapture = false; saveSite();
    return { raster: true };
  }
  return { data, name: `${file.name} (page ${pageNo})`, closed };
}
export function calibMarker(x?, z?) { const m = new THREE.Mesh(calibGeo, calibMat); m.position.set(x, 1.5, z); scene.add(m); return m; }
export function traceRedraw() {
  if (tracing.line) { scene.remove(tracing.line); tracing.line.geometry.dispose(); }
  tracing.dots.forEach(d => scene.remove(d)); tracing.dots = [];
  if (!tracing.pts.length) return;
  const g = new THREE.BufferGeometry().setFromPoints(tracing.pts.map(([x, z]) => new THREE.Vector3(x, 1.2, z)));
  tracing.line = new THREE.Line(g, traceMat); scene.add(tracing.line);
  tracing.pts.forEach(([x, z]) => { const d = new THREE.Mesh(calibGeo, traceDot); d.position.set(x, 1.2, z); scene.add(d); tracing.dots.push(d); });
  $('#traceN').textContent = tracing.pts.length + ' point' + (tracing.pts.length === 1 ? '' : 's');
}
export function traceClick(x?, z?) {
  const p = tracing.pts;
  if (p.length > 2 && Math.hypot(p[0][0] - x, p[0][1] - z) < Math.max(4, cam.position.distanceTo(controls.target) / 120)) { traceFinish(); return; }
  p.push([x, z]); traceRedraw();
}
export function traceStop() { if (!tracing) return; if (tracing.line) scene.remove(tracing.line); tracing.dots.forEach(d => scene.remove(d)); tracing = null; $('#traceBar').hidden = true; canvas.style.cursor = ''; }
export function traceFinish() { if (!tracing || tracing.pts.length < 3) return; $('#traceSave').hidden = false; $('#traceDraw').hidden = true; }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= AutoCAD PDF plots -> 3D: vector paths by PDF layer, scale calibration, tracing for scanned sheets ================= */
  mulM = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];

  // ---- scale calibration: click two points, enter the real distance
  calib = null;
  calibGeo = new THREE.SphereGeometry(2.5, 12, 8), calibMat = new THREE.MeshBasicMaterial({ color: 0x57b6c9 });
  $('#cadCalib').addEventListener('click', () => {
    if (!cad.data && !(cad.p.traced || []).length) return;
    calib && calib.marks.forEach(m => scene.remove(m)); calib = { marks: [] };
    startPlace('Calibrate: click the first end of a known distance (for example a scale bar or a quay length)', true, (x1, z1) => {
      calib.marks.push(calibMarker(x1, z1));
      startPlace('Now click the other end', true, (x2, z2) => {
        calib.marks.push(calibMarker(x2, z2));
        setTimeout(() => {
          const d = Math.hypot(x2 - x1, z2 - z1), v = prompt(`Those points are ${d.toFixed(1)} m apart in the model. What is the real distance in metres?`);
          calib.marks.forEach(m => scene.remove(m)); calib = null;
          const real = parseFloat(v); if (!real || real <= 0 || !d) return;
          cad.p.scale *= real / d; cad.p.calibrated = true; buildCad(); saveCad();
          const msg = $('#cadMsg'); msg.className = 'status ok'; msg.textContent = `Scale calibrated: ${real} m. Now move and rotate the drawing to line it up.`;
        }, 30);
      });
    });
  });

  // ---- align the drawing to the aerial photo: two points on the drawing, then the same two points on the photo
  $('#cadAlign').addEventListener('click', () => {
    if (!cad.data && !(cad.p.traced || []).length) return;
    if (!site.mesh) { const msg = $('#cadMsg'); msg.className = 'status warn'; msg.textContent = 'Upload the aerial photo first (Site image), then use Align to photo.'; return; }
    const marks = [], done = () => marks.forEach(m => scene.remove(m));
    const mk = (x, z, col) => { const m = new THREE.Mesh(calibGeo, new THREE.MeshBasicMaterial({ color: col })); m.position.set(x, 2, z); scene.add(m); marks.push(m); };
    site.p.opacity = Math.max(site.p.opacity, 0.9); placeSite(); renderSiteUI();
    startPlace('Align 1/4: click a clear point on the DRAWING (for example a wharf corner)', true, (ax, az) => { mk(ax, az, 0xf0a93c);
      startPlace('Align 2/4: click a second point on the DRAWING, far from the first', true, (bx, bz) => { mk(bx, bz, 0xf0a93c);
        startPlace('Align 3/4: click where the FIRST point is on the PHOTO', true, (cx, cz) => { mk(cx, cz, 0x57b6c9);
          startPlace('Align 4/4: click where the SECOND point is on the PHOTO', true, (dx, dz) => {
            done();
            const v1x = bx - ax, v1z = bz - az, v2x = dx - cx, v2z = dz - cz, l1 = Math.hypot(v1x, v1z), l2 = Math.hypot(v2x, v2z);
            if (l1 < 1 || l2 < 1) return;
            const k = l2 / l1, dt = Math.atan2(v2z, v2x) - Math.atan2(v1z, v1x), c = Math.cos(dt), s2 = Math.sin(dt);
            // new placement: photo point C + rotate/scale(drawing origin - drawing point A)
            const px = cad.p.x - ax, pz = cad.p.z - az;
            cad.p.x = +(cx + k * (px * c - pz * s2)).toFixed(1); cad.p.z = +(cz + k * (px * s2 + pz * c)).toFixed(1);
            cad.p.scale *= k; cad.p.rot = +((((cad.p.rot + dt * 180 / Math.PI) + 540) % 360) - 180).toFixed(2); cad.p.calibrated = true;
            // traced outlines live in world coordinates: move them the same way
            for (const t of cad.p.traced || []) t.pts = t.pts.map(([x, z]) => { const qx = x - ax, qz = z - az; return [+(cx + k * (qx * c - qz * s2)).toFixed(2), +(cz + k * (qx * s2 + qz * c)).toFixed(2)]; });
            buildCad(); saveCad();
            const msg = $('#cadMsg'); msg.className = 'status ok';
            msg.textContent = `Drawing aligned to the photo (scaled ×${k.toFixed(3)}, turned ${(dt * 180 / Math.PI).toFixed(1)}°). Lower the photo opacity to compare them; differences show where the drawing and the site disagree.`;
          });
        });
      });
    });
  });

  // ---- tracing outlines by hand (for scanned plans, or anything the drawing lacks)
  tracing = null;
  traceMat = new THREE.LineBasicMaterial({ color: 0xf0a93c }), traceDot = new THREE.MeshBasicMaterial({ color: 0xf0a93c });
  $('#cadTrace').addEventListener('click', () => {
    if (through) exitThrough(); stopPlacing(); traceStop();
    tracing = { pts: [], dots: [], line: null }; $('#traceBar').hidden = false; $('#traceSave').hidden = true; $('#traceDraw').hidden = false; $('#traceN').textContent = '0 points';
    canvas.style.cursor = 'crosshair'; if (cam.position.y < 400) flyTo(...VIEWS.plan);
  });
  $('#traceUndo').addEventListener('click', () => { if (tracing) { tracing.pts.pop(); traceRedraw(); } });
  $('#traceDone').addEventListener('click', traceFinish);
  $('#traceCancel').addEventListener('click', traceStop);
  $('#traceType').addEventListener('change', e => { $('#traceH').value = CAD_DEF_H[e.target.value]; });
  $('#traceOk').addEventListener('click', () => {
    if (!tracing) return;
    const type = $('#traceType').value, h = Math.max(0, +$('#traceH').value || 0), layer = 'Traced: ' + CAD_TYPES[type].replace(/ \(.*\)/, '');
    (cad.p.traced || (cad.p.traced = [])).push({ layer, pts: tracing.pts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]) });
    const m = cad.p.map[layer] || (cad.p.map[layer] = { type, h }); m.type = type; m.h = h;
    traceStop(); buildCad(); saveCad();
    const msg = $('#cadMsg'); msg.className = 'status ok'; msg.textContent = `Outline added to "${layer}". Trace another, or change its height under Layers & heights.`;
  });
}
