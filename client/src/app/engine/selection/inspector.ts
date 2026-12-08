/* Selection and inspector */
import { TW } from '../core/shared-state';
import { $, clamp } from '../core/dom-utils';
import { LOC } from '../core/locations';
import { BAYS, BLK_CAP, GATE_LANES, GX, GZC, P, ROWS, TIERS, WD } from '../core/layout';
import { bById, cById, vById, vDone } from '../sim/sim-state';
import { faultCrane } from '../sim/operations';
import { evalAlerts, metrics } from '../sim/metrics';
import { fmtDT, fmtTime } from '../core/time-format';
import { Sim } from '../sim/warmup';
import { vesselGfx } from '../scene/vessels';
import { CAM_TYPES, buildCamGfx, cams } from '../cctv/cctv-planning';
import { blobStore, shrinkImage } from '../storage/blob-store';
import { SRC_KINDS, saveCams, startCamSource, updateProjection } from '../cameras/camera-feeds';
import { ANT_KINDS, ants, coverage, saveAnts, scheduleCoverage, simTelemetry } from '../antennas/antennas';
import { VIEWS, flyTo, flyToPoint } from '../scene/camera-views';
import { applyLayers } from '../scene/layers';
import { enterThrough, exitThrough, through } from '../cameras/look-through';
import { showTab } from '../panels/tabs-and-controls';
import { renderAlerts } from '../panels/alerts';
import { moveDevice, openDevDlg, removeDevice } from '../devices/device-manager';
import { camKey, renderHealthLine } from '../devices/device-health';
import { renderCamEvents } from '../cameras/camera-events';
import { setAntApi } from '../antennas/antenna-seed';

export let pct, esc, selCam, selAnt, SRC_HELP, calSaveTimer;

export function selPos() {
  if (!TW.sel) return null;
  if (TW.sel.kind === 'vessel') { const gx = vesselGfx.get(TW.sel.id); const v = vById(Sim, TW.sel.id); return gx && v ? [gx.g.position.x, gx.g.position.z, v.loa * 0.58] : null; }
  if (TW.sel.kind === 'crane') { const c = cById(Sim, TW.sel.id); return c ? [c.x, 14 - WD, 26] : null; }
  if (TW.sel.kind === 'block') { const b = bById(Sim, TW.sel.id); return [b.cx, b.cz, 64]; }
  if (TW.sel.kind === 'cam') { const c = cams.find(c => c.id === TW.sel.id); return c ? [c.x, c.z, 9] : null; }
  if (TW.sel.kind === 'ant') { const a = ants.find(a => a.id === TW.sel.id); return a ? [a.x, a.z, 10] : null; }
  if (TW.sel.kind === 'gate') return [GX, GZC, 80];
  return null;
}
export function select(s?, fly?) {
  TW.sel = s; renderInspector(true);
  if (s) showTab('insp');
  if (s && fly) { const p = selPos(); if (p) flyToPoint(p[0], p[1], s.kind === 'vessel' ? 320 : s.kind === 'block' ? 200 : 160); }
}
export function focus(f?) {
  if (!f) return;
  if (f.kind === 'view') { flyTo(...VIEWS[f.id]); return; }
  if (f.kind === 'gate') { flyTo(...VIEWS.gate); TW.sel = { kind: 'gate' }; renderInspector(true); showTab('insp'); return; }
  select(f, true);
}
export function renderInspector(force?) {
  const body = $('#inspBody'); $('#inspEmpty').hidden = !!TW.sel;
  if (!TW.sel) { body.innerHTML = ''; return; }
  if (!force && $('#p_insp').hidden) return;
  if (!force && TW.sel.kind === 'cam') { renderLiveBits(); renderHealthLine(); return; }
  if (!force && TW.sel.kind === 'ant') { renderAntTele(); renderHealthLine(); return; }
  const t = Sim.t; let h = '';
  if (TW.sel.kind === 'vessel') {
    const v = vById(Sim, TW.sel.id); if (!v) { TW.sel = null; return renderInspector(true); }
    const crew = Sim.cranes.filter(c => c.vessel === v.id);
    const rateNow = crew.length * P.craneRate * 0.8;
    const etc = v.state === 'working' && rateNow ? t + (v.moves - vDone(v)) / rateNow * 3600 : null;
    h = `<div><h3>${v.name}</h3><div class="sub">${v.svc} · Voy ${v.voy} · LOA ${v.loa} m · Beam ${v.beam} m</div></div>
      <div><span class="pill ${v.state === 'working' ? 'acc' : v.state === 'anchored' ? 'warn' : 'info'}">${v.state}</span> ${v.berth ? `<span class="pill">${v.berth}</span>` : ''}</div>
      <div><div class="bar"><i style="width:${v.disDone / v.moves * 100}%;background:var(--sea)"></i><i style="width:${v.loadDone / v.moves * 100}%;background:var(--accent)"></i></div>
      <p class="note" style="margin-top:5px">Discharge ${v.disDone}/${v.discharge} · Load ${v.loadDone}/${v.load}</p></div>
      <dl class="kv"><dt>ETA</dt><dd>${fmtDT(v.eta)}</dd>
      ${v.arr != null ? `<dt>Arrived</dt><dd>${fmtDT(v.arr)}</dd>` : ''}
      ${v.berthedAt ? `<dt>All fast</dt><dd>${fmtDT(v.berthedAt)}</dd>` : ''}
      ${v.state === 'anchored' ? `<dt>Waiting</dt><dd>${((t - v.arr) / 3600).toFixed(1)} h</dd>` : v.wait ? `<dt>Anchorage wait</dt><dd>${(v.wait / 3600).toFixed(1)} h</dd>` : ''}
      <dt>Quay cranes</dt><dd>${crew.map(c => c.id).join(' ') || '—'}</dd>
      ${etc ? `<dt>Est. completion</dt><dd>${fmtDT(etc)}</dd>` : ''}
      <dt>Total moves</dt><dd>${v.moves}</dd></dl>`;
  } else if (TW.sel.kind === 'crane') {
    const c = cById(Sim, TW.sel.id); const v = c.vessel ? vById(Sim, c.vessel) : null;
    h = `<div><h3>${c.id}</h3><div class="sub">Ship-to-shore crane · twin-lift · outreach 22 rows</div></div>
      <div><span class="pill ${c.status === 'work' ? 'ok' : c.status === 'fault' ? 'crit' : c.status === 'travel' ? 'info' : ''}">${c.status}</span></div>
      <dl class="kv"><dt>Assigned vessel</dt><dd>${v ? v.name : '—'}</dd><dt>Position</dt><dd>${c.x.toFixed(0)} m</dd>
      <dt>Moves (session)</dt><dd>${c.moves}</dd><dt>Waiting for trucks</dt><dd>${pct(c.starve)} of last 30 min</dd>
      <dt>Trucks assigned</dt><dd>${Sim.trucks.filter(x => x.crane === c.id).length}</dd>
      ${c.status === 'fault' ? `<dt>Fault</dt><dd>${c.faultWhy}</dd><dt>Back in service</dt><dd>${fmtTime(c.faultUntil)}</dd>` : ''}</dl>
      <div class="btnrow">${c.status === 'fault' ? `<button class="btn" data-act="repair">Mark repaired</button>` : `<button class="btn danger" data-act="fault">Inject breakdown</button>`}</div>`;
  } else if (TW.sel.kind === 'block') {
    const b = bById(Sim, TW.sel.id); const u = b.fill / BLK_CAP; const ext = Sim.gate.visits.filter(x => x.block === b.id && x.state === 'yard').length; const itv = Sim.trucks.filter(x => x.block === b.id && x.state === 'atYard').length;
    h = `<div><h3>Block ${b.id}</h3><div class="sub">${BAYS} bays × ${ROWS} rows × ${TIERS} tiers · RTG-${b.id}</div></div>
      <div><div class="bar"><i style="width:${u * 100}%;background:${u < 0.7 ? 'var(--ok)' : u < 0.85 ? 'var(--warn)' : 'var(--crit)'}"></i></div><p class="note" style="margin-top:5px">${b.fill} of ${BLK_CAP} slots (${pct(u)})</p></div>
      <dl class="kv"><dt>Terminal trucks at block</dt><dd>${itv}</dd><dt>External trucks at block</dt><dd>${ext}</dd><dt>Est. rehandle rate</dt><dd>${(8 + Math.max(0, u - 0.6) * 60).toFixed(0)}%</dd></dl>`;
  } else if (TW.sel.kind === 'cam') {
    const c = cams.find(c => c.id === TW.sel.id); if (!c) { TW.sel = null; return renderInspector(true); }
    const T = CAM_TYPES[c.type], sk = c.src.kind;
    const cal = (k, lab, min, max, step, fmt) => `<div class="ctl"><label for="cal_${k}">${lab}</label><output id="calo_${k}">${fmt(c[k])}</output><input type="range" id="cal_${k}" data-cal="${k}" min="${min}" max="${max}" step="${step}" value="${k === 'yaw' ? ((c.yaw + 540) % 360) - 180 : c[k]}"></div>`;
    h = `<div><h3>${esc(c.name || c.id)}</h3><div class="sub">${c.name ? c.id + ' · ' : ''}${T.name} · FOV ${T.fov}° · range ${T.range} m</div></div>
      <div id="devHealthLine"></div>
      <div id="camEvLine"></div>
      <dl class="kv"><dt>Position</dt><dd>${c.x.toFixed(0)}, ${c.z.toFixed(0)} m</dd><dt>Area covered</dt><dd>${((coverage.perCam[c.id] || 0) * 36).toLocaleString()} m²</dd><dt>Terminal coverage</dt><dd>${(coverage.pct * 100).toFixed(1)}%</dd></dl>
      <h2>Live feed</h2>
      <label class="field">Source<select id="cs_kind">${Object.entries(SRC_KINDS).map(([k, v]) => `<option value="${k}"${k === sk ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field" id="cs_urlRow"><span id="cs_urlLab">URL</span><input id="cs_url" value="${esc(c.src.url)}" spellcheck="false"></label>
      <label class="field" id="cs_everyRow">Refresh every (seconds)<input type="number" id="cs_every" min="1" max="300" value="${esc(c.src.every || 5)}"></label>
      <div class="btnrow"><label class="btn" id="cs_fileRow" style="cursor:pointer">Choose image…<input type="file" id="cs_file" accept="image/*" hidden></label><button class="btn primary" id="cs_apply" data-act="feedApply">Connect</button></div>
      <p class="note" id="cs_help"></p>
      <div class="status" id="liveStatus"></div>
      <div class="feedbox" id="feedBox"></div>
      <h2>Calibration</h2>
      <p class="note">Match the 3D model to the real view: open the camera view, then adjust these until quay edges and stacks line up.</p>
      ${cal('yaw', 'Heading', -180, 180, 0.5, v => Math.round(((v % 360) + 360) % 360) + '°')}
      ${cal('h', 'Mounting height', 2, 80, 0.5, v => v + ' m')}
      ${cal('tilt', 'Tilt down', 0, 90, 0.5, v => v + '°')}
      ${cal('lfov', 'Lens field of view', 15, 140, 0.5, v => v + '°')}
      ${cal('op', 'Feed opacity in 3D', 0, 1, 0.05, v => Math.round(v * 100) + '%')}
      <div class="btnrow"><button class="btn primary" data-act="through">View through camera</button><button class="btn" data-act="move">Move on map</button><button class="btn" data-act="editdev">Edit device</button><button class="btn danger" data-act="rmcam">Remove camera</button></div>`;
  } else if (TW.sel.kind === 'ant') {
    const a = ants.find(a => a.id === TW.sel.id); if (!a) { TW.sel = null; return renderInspector(true); }
    h = `<div><h3>${esc(a.name)}</h3><div class="sub">${ANT_KINDS[a.kind]} · ${a.id}</div></div>
      <div id="devHealthLine"></div>
      <div id="antTele"></div>
      <h2>Connection</h2>
      <label class="field">Name<input id="an_name" maxlength="40" value="${esc(a.name)}"></label>
      <label class="field">Type<select id="an_kind">${Object.entries(ANT_KINDS).map(([k, v]) => `<option value="${k}"${k === a.kind ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field">Data source<select id="an_mode"><option value="sim"${a.mode === 'sim' ? ' selected' : ''}>Simulated</option><option value="mimosa"${a.mode === 'mimosa' ? ' selected' : ''}>Mimosa radio (local proxy)</option><option value="url"${a.mode === 'url' ? ' selected' : ''}>Custom status URL (JSON)</option></select></label>
      <label class="field" id="an_refRow"><span id="an_refLab">Mimosa ID in server/config.json</span><input id="an_ref" value="${esc(a.ref)}" spellcheck="false"></label>
      <label class="field" id="an_everyRow">Poll every (seconds)<input type="number" id="an_every" min="3" max="600" value="${esc(a.every)}"></label>
      <div class="btnrow"><button class="btn primary" data-act="antSave">Save</button><button class="btn" data-act="move">Move on map</button><button class="btn" data-act="editdev">Edit device</button><button class="btn danger" data-act="rmant">Remove antenna</button></div>`;
  } else if (TW.sel.kind === 'gate') {
    const m = metrics(Sim);
    h = `<div><h3>In-gate complex</h3><div class="sub">${P.gateLanes} of ${GATE_LANES} lanes open · OCR + RFID</div></div>
      <dl class="kv"><dt>Queue outside</dt><dd>${Sim.gate.queue.length} trucks</dd><dt>External trucks inside</dt><dd>${Sim.gate.visits.length}</dd><dt>Avg turnaround (1 h)</dt><dd>${m.turn.toFixed(0)} min</dd></dl>`;
  }
  body.innerHTML = h;
  if (TW.sel.kind === 'cam') { updateSrcRows(); renderLiveBits(); renderCamEvents(); }
  if (TW.sel.kind === 'ant') { updateAntRows(); renderAntTele(); }
  renderHealthLine();
}
export function updateSrcRows() {
  const k = $('#cs_kind'); if (!k) return; const v = k.value;
  $('#cs_urlRow').hidden = v === 'none' || v === 'upload'; $('#cs_everyRow').hidden = !(v === 'snapshot' || v === 'dahua');
  $('#cs_fileRow').hidden = v !== 'upload'; $('#cs_apply').hidden = v === 'upload';
  $('#cs_urlLab').textContent = v === 'dahua' ? 'Dahua camera ID' : v === 'dahuaLive' ? 'go2rtc stream name' : 'URL';
  $('#cs_url').placeholder = v === 'dahua' || v === 'dahuaLive' ? 'e.g. gate1' : 'https://…';
  $('#cs_help').textContent = SRC_HELP[v];
}
export function renderLiveBits() {
  const c = selCam(); const st = $('#liveStatus'), box = $('#feedBox');
  if (!c || !st) return;
  const L = c.live;
  if (!L) { st.className = 'status'; st.textContent = c.src.kind === 'none' ? 'No feed connected.' : 'Not connected. Press Connect.'; box.innerHTML = '<div class="muted">No image</div>'; return; }
  if (L.status === 'error') { st.className = 'status err'; st.textContent = L.err; }
  else if (L.status === 'connecting') { st.className = 'status warn'; st.textContent = 'Connecting…'; }
  else { st.className = 'status ' + (L.webgl ? 'ok' : 'warn'); st.textContent = (L.kind === 'upload' ? 'Image loaded' : 'Live') + (L.last && L.kind !== 'upload' ? ' · last frame ' + new Date(L.last).toLocaleTimeString() : '') + (L.webgl ? ' · projected into 3D' : '') + (L.note ? '. ' + L.note : ''); }
  if (!(through && through.c === c) && L.el.parentElement !== box) { box.innerHTML = ''; box.appendChild(L.el); }
}
export function updateAntRows() {
  const m = $('#an_mode'); if (!m) return;
  $('#an_refRow').hidden = m.value === 'sim'; $('#an_everyRow').hidden = m.value === 'sim';
  $('#an_refLab').textContent = m.value === 'mimosa' ? 'Mimosa ID in server/config.json' : 'Status URL (returns JSON)';
}
export function renderAntTele() {
  const a = selAnt(), el = $('#antTele'); if (!a || !el) return; const t = a.tm || {};
  const src = a.mode === 'mimosa' ? 'Mimosa via local proxy' : a.mode === 'url' ? 'Status URL' : 'Simulated';
  el.innerHTML = `<div style="margin-bottom:8px"><span class="pill ${t.online ? (t.signal != null && t.signal < -75 ? 'warn' : 'ok') : 'crit'}">${t.online ? 'online' : 'offline'}</span> <span class="pill">${src}</span></div>
    <dl class="kv"><dt>Signal</dt><dd>${t.signal != null ? t.signal.toFixed(0) + ' dBm' : '—'}</dd>
    ${t.snr != null ? `<dt>SNR</dt><dd>${t.snr.toFixed(0)} dB</dd>` : ''}
    <dt>Clients / peers</dt><dd>${t.clients ?? '—'}</dd><dt>Throughput</dt><dd>${t.mbps != null ? t.mbps.toFixed(0) + ' Mbps' : '—'}</dd>
    ${t.uptime != null ? `<dt>Uptime</dt><dd>${(t.uptime / 86400).toFixed(1)} days</dd>` : ''}
    <dt>Updated</dt><dd>${t.at ? new Date(t.at).toLocaleTimeString() : '—'}</dd></dl>
    ${t.err ? `<p class="status err" style="margin-top:6px">${esc(t.err)}</p>` : ''}`;
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Selection & inspector ================= */
  TW.sel = null;
  pct = x => Math.round(x * 100) + '%';
  esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  selCam = () => TW.sel && TW.sel.kind === 'cam' ? cams.find(c => c.id === TW.sel.id) : null;
  selAnt = () => TW.sel && TW.sel.kind === 'ant' ? ants.find(a => a.id === TW.sel.id) : null;
  SRC_HELP = {
    none: 'Pick a source to show this camera\'s real view.',
    upload: 'Upload a still from this camera. It is kept in this browser.',
    snapshot: 'Any URL that returns a JPEG, fetched again on the interval.',
    mjpeg: 'A motion-JPEG stream URL, for example from go2rtc: http://localhost:1984/api/stream.mjpeg?src=gate1',
    hls: 'An .m3u8 playlist URL, for example from MediaMTX or go2rtc.',
    video: 'A direct .mp4 or .webm URL.',
    dahua: 'The camera ID from server/config.json. The local proxy fetches snapshot.cgi with the camera\'s login.',
    dahuaLive: 'The stream name in go2rtc (pointing at the camera\'s RTSP URL). Needs go2rtc running and the local proxy.',
  };
  calSaveTimer = 0;
  $('#inspBody').addEventListener('click', e => {
    const a = e.target.closest('[data-act]'); if (!a || !TW.sel) return;
    if (a.dataset.act === 'fault') faultCrane(Sim, cById(Sim, TW.sel.id), 'Manual breakdown (scenario)', 60);
    if (a.dataset.act === 'repair') cById(Sim, TW.sel.id).faultUntil = Sim.t;
    if (a.dataset.act === 'rmcam') { if (through) exitThrough(); removeDevice('cam', selCam()); return; }
    if (a.dataset.act === 'rmant') { removeDevice('ant', selAnt()); return; }
    if (a.dataset.act === 'through') { const c = selCam(); if (c) enterThrough(c); return; }
    if (a.dataset.act === 'testobs') { const c = selCam(); if (c && camKey(c)) fetch('api/obs/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: camKey(c) }) }); return; }
    if (a.dataset.act === 'move') { moveDevice(selCam() || selAnt()); return; }
    if (a.dataset.act === 'editdev') { const c = selCam(), an = selAnt(); if (c) openDevDlg('cam', c); else if (an) openDevDlg('ant', an); return; }
    if (a.dataset.act === 'feedApply') {
      const c = selCam(); if (!c) return;
      c.src = { kind: $('#cs_kind').value, url: $('#cs_url').value.trim(), every: clamp(+$('#cs_every').value || 5, 1, 300) };
      saveCams(); startCamSource(c); return;
    }
    if (a.dataset.act === 'antSave') {
      const an = selAnt(); if (!an) return;
      an.name = $('#an_name').value.trim() || an.id; an.kind = $('#an_kind').value; an.mode = $('#an_mode').value; an.ref = $('#an_ref').value.trim();
      an.every = clamp(+$('#an_every').value || 15, 3, 600); setAntApi(an); an.lastPoll = 0; an.tm = an.api ? { source: 'api', online: false, err: 'Connecting…', at: 0 } : simTelemetry(an, true);
      saveAnts(); renderInspector(true); return;
    }
    evalAlerts(Sim, P); renderInspector(true); renderAlerts();
  });
  $('#inspBody').addEventListener('change', async e => {
    if (e.target.id === 'cs_kind') {
      const c = selCam(); updateSrcRows();
      if (c && e.target.value === 'none') { c.src = { ...c.src, kind: 'none' }; saveCams(); startCamSource(c); }
      if (c && e.target.value === 'upload' && c.src.kind !== 'upload') $('#cs_file').click();
    }
    if (e.target.id === 'an_mode') updateAntRows();
    if (e.target.id === 'cs_file' && e.target.files[0]) {
      const c = selCam(); if (!c) return;
      try { const b = await shrinkImage(e.target.files[0], 2048); await blobStore.set('cam:' + LOC.id + ':' + c.id, b); c.src = { ...c.src, kind: 'upload' }; saveCams(); startCamSource(c); }
      catch (err) { const st = $('#liveStatus'); if (st) { st.className = 'status err'; st.textContent = err.message; } }
    }
  });
  $('#inspBody').addEventListener('input', e => {
    const k = e.target.dataset.cal; if (!k) return; const c = selCam(); if (!c) return;
    c[k] = +e.target.value;
    const fmt = { yaw: v => Math.round(((v % 360) + 360) % 360) + '°', h: v => v + ' m', tilt: v => v + '°', lfov: v => v + '°', op: v => Math.round(v * 100) + '%' }[k];
    $('#calo_' + k).textContent = fmt(c[k]);
    if (k === 'yaw') { buildCamGfx(c); applyLayers(); scheduleCoverage(); }
    updateProjection(c);
    clearTimeout(calSaveTimer); calSaveTimer = setTimeout(saveCams, 400);
  });
}
