/* AutoCAD drawings: DXF (or DWG via the local server) turned into a 3D model */
import * as THREE from 'three';
import { TW } from '../core/shared-state';
import { $ } from '../core/dom-utils';
import { LOC, store } from '../core/locations';
import { scene } from '../scene/renderer';
import { blobStore } from '../storage/blob-store';
import { VIEWS, flyTo } from '../scene/camera-views';
import { applyLayers, layers } from '../scene/layers';
import { esc } from '../selection/inspector';
import { importPdf } from './pdf-import';

export let polyArea, CAD_KEY, CAD_UNITS, CAD_TYPES, CAD_DEF_H, ACI, cad, cadScale, cadDlg, pdfLib;

/* ================= AutoCAD drawings: DXF (or DWG via the local server) turned into a 3D model of the location ================= */
// Minimal ASCII DXF reader: layers, units and the entities that describe site outlines
export function parseDxf(text?) {
  const L = text.split(/\r\n|\r|\n/), P = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (!isNaN(c)) P.push([c, L[i + 1].trim()]); }
  if (!P.length || !P.some(([c, v]) => c === 0 && v === 'SECTION')) throw new Error('This is not a text (ASCII) DXF file. In AutoCAD use Save As > DXF (ASCII).');
  let units = 0, section = null; const layerInfo = {}, ents = []; let inserts = 0, skipped = 0;
  const readEnt = i => { const codes = []; let j = i + 1; while (j < P.length && P[j][0] !== 0) codes.push(P[j++]); return { codes, next: j }; };
  const get = (codes, c, d?) => { const f = codes.find(x => x[0] === c); return f ? f[1] : d; };
  const num = (codes, c, d = 0) => +get(codes, c, d);
  let i = 0;
  while (i < P.length) {
    const [c, v] = P[i];
    if (c === 0 && v === 'SECTION') { section = (P[i + 1] || [])[1]; i += 2; continue; }
    if (c === 0 && v === 'ENDSEC') { section = null; i++; continue; }
    if (section === 'HEADER' && c === 9 && v === '$INSUNITS') { units = +(P[i + 1] || [0, 0])[1]; i += 2; continue; }
    if (section === 'TABLES' && c === 0 && v === 'LAYER') { const { codes, next } = readEnt(i); const n = get(codes, 2); if (n) layerInfo[n] = { color: Math.abs(num(codes, 62, 7)) }; i = next; continue; }
    if (section === 'ENTITIES' && c === 0) {
      const type = v, { codes, next } = readEnt(i), layer = get(codes, 8, '0');
      if (type === 'LINE') ents.push({ layer, pts: [[num(codes, 10), num(codes, 20)], [num(codes, 11), num(codes, 21)]], closed: false });
      else if (type === 'LWPOLYLINE') {
        const pts = []; let last = null;
        for (const [cc, vv] of codes) { if (cc === 10) { last = [+vv, 0, 0]; pts.push(last); } else if (cc === 20 && last) last[1] = +vv; else if (cc === 42 && last) last[2] = +vv; }
        ents.push({ layer, raw: pts, closed: (num(codes, 70) & 1) === 1 });
      } else if (type === 'POLYLINE') {
        const closed = (num(codes, 70) & 1) === 1, raw = []; let j = next;
        while (j < P.length && !(P[j][0] === 0 && P[j][1] === 'SEQEND')) { if (P[j][0] === 0 && P[j][1] === 'VERTEX') { const r = readEnt(j); raw.push([num(r.codes, 10), num(r.codes, 20), num(r.codes, 42)]); j = r.next; } else j++; }
        ents.push({ layer, raw, closed }); i = j + 1; continue;
      } else if (type === 'CIRCLE' || type === 'ARC') {
        const cx = num(codes, 10), cy = num(codes, 20), r = num(codes, 40);
        let a0 = 0, a1 = Math.PI * 2; if (type === 'ARC') { a0 = num(codes, 50) * Math.PI / 180; a1 = num(codes, 51) * Math.PI / 180; if (a1 <= a0) a1 += Math.PI * 2; }
        const n = Math.max(8, Math.ceil((a1 - a0) / (Math.PI / 24))), pts = [];
        for (let k = 0; k <= n - (type === 'CIRCLE' ? 1 : 0); k++) { const a = a0 + (a1 - a0) * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        ents.push({ layer, pts, closed: type === 'CIRCLE' });
      } else if (type === 'INSERT') inserts++;
      else if (!['TEXT', 'MTEXT', 'DIMENSION', 'ATTRIB', 'ATTDEF', 'POINT', 'VIEWPORT'].includes(type)) skipped++;
      i = next; continue;
    }
    i++;
  }
  // expand polyline bulges (arcs) into points
  for (const e of ents) if (e.raw) {
    const pts = [], R = e.raw, n = R.length;
    for (let k = 0; k < n; k++) {
      const [x1, y1, b] = R[k]; pts.push([x1, y1]);
      const nxt = k + 1 < n ? R[k + 1] : e.closed ? R[0] : null;
      if (nxt && Math.abs(b) > 1e-9) pts.push(...bulgePts(x1, y1, nxt[0], nxt[1], b));
    }
    e.pts = pts; delete e.raw;
  }
  const layers = {};
  for (const e of ents) { const l = layers[e.layer] || (layers[e.layer] = { n: 0, closed: 0, color: (layerInfo[e.layer] || {}).color || 7 }); l.n++; if (e.closed && e.pts.length > 2) l.closed++; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of ents) for (const [x, y] of e.pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!ents.length) throw new Error('No lines, polylines, arcs or circles found in the drawing' + (inserts ? ` (it has ${inserts} block references; explode them in AutoCAD first)` : ''));
  return finishCadData({ ents, layers, units, inserts, skipped, bbox: [x0, y0, x1, y1] });
}
// Real drawings often draw outlines as separate line segments: chain them (per layer) into polylines and close loops
export function joinSegments(ents?, bbox?) {
  const tol = Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) * 0.0004 || 1e-6;
  const key = p => Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol);
  const out = [], byLayer = new Map();
  for (const e of ents) { if (e.closed || e.pts.length < 2) { out.push(e); continue; } (byLayer.get(e.layer) || byLayer.set(e.layer, []).get(e.layer)).push(e); }
  for (const [layer, open] of byLayer) {
    if (open.length > 60000) { out.push(...open); continue; }
    const ends = new Map(), used = new Set();
    const add = (k, v) => (ends.get(k) || ends.set(k, []).get(k)).push(v);
    open.forEach((e, i) => { add(key(e.pts[0]), { i, atStart: true }); add(key(e.pts[e.pts.length - 1]), { i, atStart: false }); });
    const take = k => { for (const c of ends.get(k) || []) if (!used.has(c.i)) { used.add(c.i); const pts = open[c.i].pts; return c.atStart ? pts : pts.slice().reverse(); } return null; };
    for (let i = 0; i < open.length; i++) {
      if (used.has(i)) continue; used.add(i);
      let chain = open[i].pts.slice(), guard = 0;
      while (guard++ < 100000 && key(chain[chain.length - 1]) !== key(chain[0])) { const nx = take(key(chain[chain.length - 1])); if (!nx) break; chain.push(...nx.slice(1)); }
      if (key(chain[chain.length - 1]) !== key(chain[0])) while (guard++ < 200000) { const nx = take(key(chain[0])); if (!nx) break; chain = nx.slice().reverse().concat(chain.slice(1)); if (key(chain[chain.length - 1]) === key(chain[0])) break; }
      const closed = chain.length > 3 && key(chain[0]) === key(chain[chain.length - 1]);
      if (closed) chain.pop();
      out.push({ layer, pts: chain, closed });
    }
  }
  return out;
}
export function finishCadData(d?) {
  d.ents = joinSegments(d.ents, d.bbox); d.joined = true;
  const layers = {};
  for (const e of d.ents) { const l = layers[e.layer] || (layers[e.layer] = { n: 0, closed: 0, color: (d.layers[e.layer] || {}).color || 7 }); l.n++; if (e.closed && e.pts.length > 2) l.closed++; }
  d.layers = layers; return d;
}
export function bulgePts(x1?, y1?, x2?, y2?, b?) {
  const th = 4 * Math.atan(b), dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy); if (!d) return [];
  const r = d / (2 * Math.sin(th / 2)), h = r * Math.cos(th / 2), cx = (x1 + x2) / 2 - dy / d * h, cy = (y1 + y2) / 2 + dx / d * h;
  const a1 = Math.atan2(y1 - cy, x1 - cx), n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 18))), out = [];
  for (let k = 1; k < n; k++) { const a = a1 + th * k / n; out.push([cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a)]); }
  return out;
}
export function guessLayer(name?) {
  const n = name.toUpperCase();
  if (/BLD|BUILD|BLDG|OFFICE|WARE|SHED|GATEHOUSE|ROOF|STRUCT/.test(n)) return 'building';
  if (/YARD|STACK|BLOCK|CONT|RTG|REEFER/.test(n)) return 'yard';
  if (/QUAY|WHARF|BERTH|APRON|PAVE|DECK|SLAB/.test(n)) return 'quay';
  if (/ROAD|LANE|MARK|KERB|CURB|TRACK|RAIL|PARK/.test(n)) return 'road';
  if (/FENCE|WALL|BARRIER|GATE/.test(n)) return 'wall';
  if (/TEXT|DIM|ANNO|TITLE|GRID|HATCH|DEFPOINT|VIEWPORT/.test(n)) return 'ignore';
  return 'auto';
}
export function saveCad() { store.set(CAD_KEY, JSON.stringify(cad.p)); }
export function buildCad() {
  const G = cad.group; G.children.slice().forEach(o => { G.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); });
  const traced = (cad.p.traced || []).map(t => ({ layer: t.layer, pts: t.pts, closed: true, world: true }));
  if (!cad.data && !traced.length) { renderCadUI(); return; }
  const d = cad.data || { ents: [], layers: {}, bbox: [0, 0, 1, 1] }, s = cad.data ? cadScale() : 1, [bx0, by0, bx1, by1] = d.bbox, cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
  const rot = cad.p.rot * Math.PI / 180, cr = Math.cos(rot), sr = Math.sin(rot), fl = cad.p.mirror ? 1 : -1;   // drawing Y (north) -> world -z unless mirrored
  const W = ([x, y]) => { const u = (x - cx) * s, v = (y - cy) * s * fl; return [cad.p.x + u * cr - v * sr, cad.p.z + u * sr + v * cr]; };   // drawing -> world (x, z)
  const byLayer = {};
  for (const e of d.ents.concat(traced)) (byLayer[e.layer] || (byLayer[e.layer] = [])).push(e);
  let shapes = 0;
  for (const [layer, list] of Object.entries<any>(byLayer)) {
    const m = cad.p.map[layer] || (cad.p.map[layer] = { type: guessLayer(layer), h: CAD_DEF_H[guessLayer(layer)] });
    if (m.type === 'ignore') continue;
    const colr = m.type === 'building' || m.type === 'auto' ? 0xd3d6d2 : m.type === 'yard' ? 0xc9822c : m.type === 'quay' ? 0x8a9396 : ACI[(d.layers[layer] || {}).color] || 0xd8dcd8;
    const linePos = [], solid = [];
    for (const e of list) {
      const pts = e.world ? e.pts : e.pts.map(W);
      let kind = m.type;
      if (kind === 'auto' && e.closed && pts.length > 2) { const A = polyArea(pts); kind = A < 6 ? 'lines' : A > 25000 ? 'quay' : 'building'; e._autoH = A < 60 ? 3 : A < 600 ? 6 : A < 4000 ? 10 : 14; }
      const area = e.closed && pts.length > 2 && ['building', 'yard', 'quay'].includes(kind);
      if (area && shapes < 8000) { solid.push([pts, kind, m.type === 'auto' ? (+m.h || e._autoH) : +m.h]); shapes++; }
      else for (let k = 1; k < pts.length + (e.closed ? 1 : 0); k++) { const a = pts[k - 1], b = pts[k % pts.length]; linePos.push(a[0], 0, a[1], b[0], 0, b[1]); }
    }
    if (solid.length) {
      const mat = new THREE.MeshStandardMaterial({ color: colr, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide, transparent: m.type === 'quay', opacity: m.type === 'quay' ? 0.85 : 1 });
      const flatMat = new THREE.MeshStandardMaterial({ color: 0x8a9396, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
      for (const [pts, kind, hh] of solid) {
        const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
        const h = kind === 'quay' ? 0 : Math.max(0, hh || 0);
        const geo = h > 0.05 ? new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
        const mesh = new THREE.Mesh(geo, m.type === 'auto' && kind === 'quay' ? flatMat : mat); mesh.rotation.x = -Math.PI / 2; mesh.position.y = h > 0.05 ? 0.02 : 0.35;
        mesh.castShadow = h > 0.05; mesh.receiveShadow = true; G.add(mesh);
      }
    }
    if (linePos.length) {
      const y = m.type === 'wall' ? Math.max(0.5, +m.h || 2.4) : 0.45;
      if (m.type === 'wall') {   // a thin vertical ribbon along each segment
        const geo = new THREE.BufferGeometry(), pos = [];
        for (let k = 0; k < linePos.length; k += 6) { const [ax, , az, bx, , bz] = linePos.slice(k, k + 6); pos.push(ax, 0, az, bx, 0, bz, bx, y, bz, ax, 0, az, bx, y, bz, ax, y, az); }
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
        G.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colr, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })));
      } else {
        for (let k = 1; k < linePos.length; k += 3) linePos[k] = y;
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
        G.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: m.type === 'road' ? 0xf0d778 : colr, transparent: true, opacity: 0.9 })));
      }
    }
  }
  G.visible = layers.cad;
  renderCadUI();
}
export async function loadCadText(text?, name?, fresh?) {
  const data = parseDxf(text);
  cad.data = data; cad.name = name;
  if (fresh) Object.assign(cad.p, { units: 0, scale: 1, x: 0, z: 175, rot: 0, mirror: false, map: {} });
  for (const l of Object.keys(data.layers)) if (!cad.p.map[l]) { const t = guessLayer(l); cad.p.map[l] = { type: t, h: CAD_DEF_H[t] }; }
  if (fresh) autoTurn();
  buildCad();
}
// New drawing: turn it (in 90° steps) so its quay layer faces the water, like the built-in model
export function autoTurn() {
  const d = cad.data, [x0, y0, x1, y1] = d.bbox, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let sx = 0, sy = 0, n = 0;
  for (const e of d.ents) if ((cad.p.map[e.layer] || {}).type === 'quay') for (const [x, y] of e.pts) { sx += x - cx; sy += y - cy; n++; }
  if (!n || Math.hypot(sx, sy) < 1e-6) return;
  const vx = sx / n, vz = -sy / n, ang = Math.atan2(vz, vx);            // where the quay sits after the default mapping
  cad.p.rot = Math.round(((-Math.PI / 2 - ang) * 180 / Math.PI) / 90) * 90;
  cad.p.rot = ((cad.p.rot + 540) % 360) - 180;
}
export function renderCadUI() {
  const nt = (cad.p.traced || []).length, has = !!cad.data || nt > 0; $('#cadCtl').hidden = !has; $('#cadHint').hidden = has;
  if (!has) return;
  if (!cad.data) { $('#cadInfo').textContent = `${nt} traced outline${nt > 1 ? 's' : ''} (no drawing loaded)`; return; }
  const d = cad.data, s = cadScale(), w = (d.bbox[2] - d.bbox[0]) * s, h = (d.bbox[3] - d.bbox[1]) * s;
  $('#cadInfo').textContent = `${cad.name} · ${d.ents.length.toLocaleString()} shapes on ${Object.keys(d.layers).length} ${d.fromPdf && !d.pdfLayers ? 'colour groups (the PDF has no layers)' : 'layers'} · ${w.toFixed(0)} × ${h.toFixed(0)} m` + (nt ? ` · ${nt} traced` : '')
    + (d.inserts ? ` · ${d.inserts} block references not drawn (explode them in AutoCAD to include)` : '')
    + (d.fromPdf && !cad.p.calibrated ? ' · Scale not calibrated yet: use Calibrate scale on a known distance.' : '');
  $('#cad_units').value = String(cad.p.units || 0); $('#cad_flip').checked = !!cad.p.mirror; $('#cad_hide').checked = !!cad.p.hideBuiltin;
  for (const k of ['scale', 'x', 'z', 'rot']) { $('#cad_' + k).value = k === 'scale' ? Math.log10(cad.p.scale) : cad.p[k]; $('#cado_' + k).textContent = k === 'scale' ? '×' + (+cad.p[k]).toPrecision(3) + (cad.p.calibrated ? ' ✓' : '') : k === 'rot' ? cad.p[k] + '°' : cad.p[k] + ' m'; }
}
export async function clearCad() { cad.data = null; buildCad(); await blobStore.del('cad:' + LOC.id); renderCadUI(); }
export function applyBuiltin() { TW.builtinShown = !(cad.p.hideBuiltin && (cad.data || (cad.p.traced || []).length)); applyLayers(); }
// fly to a tilted view that frames the drawing
export function viewCad() {
  const b = new THREE.Box3().setFromObject(cad.group); if (b.isEmpty()) return;
  const c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3()), r = Math.max(sz.x, sz.z, 200);
  flyTo([c.x - r * 0.55, r * 0.55, c.z - r * 0.75], [c.x, 0, c.z]);
}
export function openCadLayers() {
  const lay = { ...(cad.data ? cad.data.layers : {}) };
  for (const t of cad.p.traced || []) { const l = lay[t.layer] || (lay[t.layer] = { n: 0, closed: 0, color: 30 }); l.n++; l.closed++; }
  if (!Object.keys(lay).length) return;
  const rows = Object.entries<any>(lay).sort((a, b) => b[1].n - a[1].n);
  $('#cadRows').innerHTML = rows.map(([name, l]) => { const m = cad.p.map[name]; return `<tr data-l="${esc(name)}"><td><span class="sw" style="background:#${(ACI[l.color] || 0xd8dcd8).toString(16).padStart(6, '0')}"></span>${esc(name)}</td><td class="num">${l.n}${l.closed ? ` <span class="muted">(${l.closed} closed)</span>` : ''}</td>
    <td><select data-k="type">${Object.entries(CAD_TYPES).map(([k, v]) => `<option value="${k}"${k === m.type ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td><input data-k="h" type="number" min="0" max="300" step="0.1" value="${m.h}" style="width:70px"></td></tr>`; }).join('');
  cadDlg.showModal();
}
export function loadPdfJs() { return pdfLib || (pdfLib = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'; s.onload = () => { (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'; res((window as any).pdfjsLib); }; s.onerror = () => rej(new Error('Could not load the PDF reader')); document.head.appendChild(s); })); }
export async function pdfToImage(file?, pageNo = 1) {
  const lib = await loadPdfJs(), doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise, page = await doc.getPage(Math.min(pageNo, doc.numPages));
  const v1 = page.getViewport({ scale: 1 }), k = Math.min(4, 4096 / Math.max(v1.width, v1.height)), vp = page.getViewport({ scale: k });
  const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('Could not render the PDF')), 'image/png'));
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  polyArea = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return Math.abs(a / 2); };

  CAD_KEY = 'vai-twin.cad.' + LOC.id;
  CAD_UNITS = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };
  CAD_TYPES = { auto: 'Auto (raise closed outlines by size)', building: 'Building (extrude)', yard: 'Yard block (extrude)', quay: 'Quay / paved area (flat)', road: 'Road / marking (lines)', wall: 'Fence / wall', lines: 'Lines only', ignore: 'Ignore' };
  CAD_DEF_H = { auto: 0, building: 12, yard: 2.6, quay: 0, road: 0, wall: 2.4, lines: 0, ignore: 0 };
  ACI = { 1: 0xe05050, 2: 0xe0d050, 3: 0x50c050, 4: 0x50c8d0, 5: 0x5070e0, 6: 0xc050c0, 7: 0xd8dcd8, 8: 0x7a7f80, 9: 0xb4b8b8 };
  cad = { data: null, name: '', group: new THREE.Group(), p: { units: 0, scale: 1, x: 0, z: 175, rot: 0, mirror: false, map: {} } };
  scene.add(cad.group);
  try { Object.assign(cad.p, JSON.parse(store.get(CAD_KEY) || '{}')); } catch (e) {}
  cadScale = () => (cad.data.mpu && !cad.p.units ? cad.data.mpu : cad.p.units ? CAD_UNITS[cad.p.units] || 1 : CAD_UNITS[cad.data.units] || (Math.max(cad.data.bbox[2] - cad.data.bbox[0], cad.data.bbox[3] - cad.data.bbox[1]) > 5000 ? 0.001 : 1)) * cad.p.scale;

  // ---- file input: DXF directly, DWG through the local server
  $('#cadFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; e.target.value = '';
    const msg = $('#cadMsg'); msg.className = 'status'; msg.textContent = 'Reading ' + f.name + '…';
    try {
      let text, name = f.name;
      if (/\.dwg$/i.test(f.name)) {
        msg.textContent = 'Converting DWG to DXF on this computer…';
        const r = await fetch('api/cad/convert', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(f.name) }, body: f });
        if (r.status === 404 || r.status === 405) throw new Error('DWG needs the local server (node server/proxy.js). Or save the drawing as DXF in AutoCAD.');
        if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Conversion failed (HTTP ' + r.status + ')'); }
        text = await r.text(); name = f.name.replace(/\.dwg$/i, '.dxf');
      } else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const r = await importPdf(f, msg);
        if (r.raster) { msg.className = 'status ok'; msg.textContent = 'This PDF has no vector outlines (it is scanned or an image), so it is now the site image. Line it up under Site image, then use Trace outline to draw buildings and blocks.'; flyTo(...VIEWS.plan); return; }
        Object.assign(cad.p, { units: 0, scale: 1, x: 0, z: 175, rot: 0, mirror: false, map: {}, calibrated: false, hideBuiltin: true, v: 2 });
        cad.data = r.data; cad.name = r.name;
        for (const l of Object.keys(r.data.layers)) { const t = guessLayer(l); cad.p.map[l] = { type: t, h: CAD_DEF_H[t] }; }
        autoTurn(); buildCad();
        await blobStore.set('cad:' + LOC.id, { name: r.name, data: r.data }); saveCad();
        msg.className = 'status ok'; msg.textContent = `Read ${r.data.ents.length} outlines (${r.closed} closed) from the PDF. Set the layer types, then use Calibrate scale on a known distance.`;
        applyBuiltin(); viewCad(); openCadLayers(); return;
      } else if (/\.dxf$/i.test(f.name)) text = await f.text();
      else throw new Error('Choose a .pdf or .dxf file (or .dwg with the local server).');
      await loadCadText(text, name, true);
      await blobStore.set('cad:' + LOC.id, { name, text }); saveCad();
      msg.className = 'status ok'; msg.textContent = 'Drawing loaded. Check the layer types and heights, then line it up with the site.';
      cad.p.hideBuiltin = true; cad.p.v = 2; saveCad(); applyBuiltin(); viewCad(); openCadLayers();
    } catch (ex) { msg.className = 'status err'; msg.textContent = ex.message; }
  });
  $('#cadClear').addEventListener('click', () => { if (confirm('Remove the CAD drawing and traced outlines from this location?')) { cad.p.traced = []; saveCad(); clearCad().then(applyBuiltin); $('#cadMsg').textContent = ''; } });
  for (const k of ['scale', 'x', 'z', 'rot']) $('#cad_' + k).addEventListener('input', e => { cad.p[k] = k === 'scale' ? Math.pow(10, +e.target.value) : +e.target.value; renderCadUI(); clearTimeout(cad.t); cad.t = setTimeout(() => { buildCad(); saveCad(); }, 120); });
  $('#cad_units').addEventListener('change', e => { cad.p.units = +e.target.value; buildCad(); saveCad(); });
  $('#cad_flip').addEventListener('change', e => { cad.p.mirror = e.target.checked; buildCad(); saveCad(); });
  $('#cad_hide').addEventListener('change', e => { cad.p.hideBuiltin = e.target.checked; saveCad(); applyBuiltin(); });
  $('#cadFit').addEventListener('click', () => { cad.p.x = 0; cad.p.z = 175; cad.p.rot = 0; cad.p.scale = 1; buildCad(); saveCad(); flyTo(...VIEWS.plan); });

  // ---- layer mapping dialog
  cadDlg = $('#cadDlg');
  $('#cadLayers').addEventListener('click', openCadLayers);
  $('#cadRows').addEventListener('change', e => {
    const tr = e.target.closest('tr'), m = cad.p.map[tr.dataset.l], k = e.target.dataset.k;
    if (k === 'type') { m.type = e.target.value; if (!(+m.h) || m.h === CAD_DEF_H[m.type]) { m.h = CAD_DEF_H[m.type]; tr.querySelector('[data-k=h]').value = m.h; } }
    else m.h = Math.max(0, +e.target.value || 0);
  });
  $('#cadApply').addEventListener('click', () => { buildCad(); saveCad(); cadDlg.close(); viewCad(); });
  $('#cadDlgClose').addEventListener('click', () => cadDlg.close());

  // ---- restore this location's drawing
  setTimeout(async () => { const c = await blobStore.get('cad:' + LOC.id); if (c && c.text) { try { await loadCadText(c.text, c.name); } catch (e) {} } else if (c && c.data) { cad.data = c.data.joined ? c.data : finishCadData(c.data); cad.name = c.name; }
    if (cad.data && (cad.p.v || 0) < 2) {
      // saved before outlines were joined: switch plain-line layers to Auto, hide the simulation, keep the upgraded data
      for (const [l, m] of Object.entries<any>(cad.p.map)) if (m.type === 'lines') { const t = guessLayer(l); cad.p.map[l] = { type: t, h: CAD_DEF_H[t] }; }
      cad.p.hideBuiltin = true; cad.p.v = 2; saveCad();
      if (c && c.data) await blobStore.set('cad:' + LOC.id, { name: c.name, data: cad.data });
      const msg = $('#cadMsg'); msg.className = 'status ok'; msg.textContent = 'Your drawing was upgraded: joined outlines are now raised in 3D. Check Layers & heights.';
      setTimeout(viewCad, 600);
    }
    buildCad(); renderCadUI(); applyBuiltin(); }, 0);

  // ---- PDF drawings as a flat underlay: render page 1 and use it as the site image
  pdfLib = null;
}
