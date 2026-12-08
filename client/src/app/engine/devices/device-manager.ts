/* Device manager: add Dahua cameras and Mimosa antennas per location */
import { TW } from '../core/shared-state';
import { $, clamp } from '../core/dom-utils';
import { LOC, LOCS, store } from '../core/locations';
import { cam, canvas } from '../scene/renderer';
import { addCam, buildCamGfx, cams, removeCam } from '../cctv/cctv-planning';
import { bust, saveCams, startCamSource, updateProjection } from '../cameras/camera-feeds';
import { ANT_KINDS, addAnt, ants, buildAntGfx, parseTelemetry, removeAnt, saveAnts, scheduleCoverage, simTelemetry } from '../antennas/antennas';
import { VIEWS, flyTo } from '../scene/camera-views';
import { applyLayers } from '../scene/layers';
import { esc, renderInspector, select } from '../selection/inspector';
import { exitThrough, through } from '../cameras/look-through';
import { ST_COL, ST_TXT, antKey, camKey, clock, deviceStatus, healthConn, healthEvents } from './device-health';
import { setAntApi } from '../antennas/antenna-seed';

export let proxyUp, proxyDevices, slug, SRC_SHORT, dlgDev, devEdit;

export async function checkProxy() {
  try {
    const r = await fetch('api/devices', { headers: { Accept: 'application/json' } });
    if (r.status === 401) { const j = await r.json().catch(() => null); if (j && j.error === 'Sign in first') { location.href = 'login'; return false; } }
    if (!r.ok) throw new Error(); proxyDevices = await r.json(); proxyUp = true;
  } catch (e) { proxyUp = false; }
  $('#devProxy').textContent = proxyUp
    ? `Local proxy connected · ${Object.keys(proxyDevices.dahua || {}).length} Dahua camera(s) and ${Object.keys(proxyDevices.mimosa || {}).length} Mimosa radio(s) configured. Logins are stored only in server/config.json on this computer.`
    : 'Local proxy not running, so Dahua and Mimosa devices cannot be added here. Start it with "node server/proxy.js" and open http://localhost:8080. Cameras with a direct URL still work.';
  return proxyUp;
}
export function renderDevices() {
  const row = (kind, o, name, sub) => {
    const st = deviceStatus(o) || { state: 'unknown', detail: '' }, col = '#' + ST_COL[st.state].toString(16).padStart(6, '0');
    const extra = [ST_TXT[st.state], st.latency != null ? st.latency + ' ms' : '', st.state !== 'online' && st.lastSeen ? 'last seen ' + clock(st.lastSeen) : ''].filter(Boolean).join(' · ');
    return `<div class="al" data-dev="${kind}" data-id="${o.id}"><span class="sev" style="background:${col}"></span><div><b>${esc(name)}</b><p>${sub}</p><p style="color:${col}">${extra}${st.detail && st.state !== 'online' ? ' · ' + esc(st.detail) : ''}</p></div><time>${o.id}</time></div>`;
  };
  const live = cams.filter(c => c.src && c.src.kind !== 'none');
  $('#devCams').innerHTML = live.length ? live.map(c => row('cam', c, c.name || c.id, `${SRC_SHORT[c.src.kind]}${c.src.url ? ' · ' + esc(c.src.url) : ''}`)).join('')
    : `<div class="empty">No cameras with a feed at ${esc(LOC.name)} yet. Use + Add camera. (${cams.length} planning cameras are on the map.)</div>`;
  $('#devAnts').innerHTML = ants.length ? ants.map(a => row('ant', a, a.name, `${ANT_KINDS[a.kind]} · ${a.mode === 'mimosa' ? 'Mimosa · ' + esc(a.ref) : a.mode === 'url' ? 'Status URL' : 'Simulated'}`)).join('')
    : `<div class="empty">No antennas at ${esc(LOC.name)} yet.</div>`;
  const names = {}; cams.forEach(c => { const k = camKey(c); if (k) names[k] = c.name || c.id; }); ants.forEach(a => { const k = antKey(a); if (k) names[k] = a.name; });
  const ev = healthEvents.filter(e => names[e.key]).slice(0, 40);
  $('#devLog').innerHTML = ev.length ? ev.map(e => `<div><time>${new Date(e.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time><span><b style="color:#${ST_COL[e.to].toString(16).padStart(6, '0')}">${esc(names[e.key])} ${e.from === 'new' ? 'first check: ' + ST_TXT[e.to] : ST_TXT[e.from] + ' → ' + ST_TXT[e.to]}</b>${e.detail ? '<br><span class="muted">' + esc(e.detail) + '</span>' : ''}</span></div>`).join('')
    : `<div class="empty">${healthConn === 'off' ? 'The up/down log needs the local server (node server/proxy.js).' : 'No changes yet. Changes to Dahua and Mimosa devices at this location are listed here.'}</div>`;
}   // { kind: 'cam'|'ant', obj }
export function syncDevRows() {
  const cam = devEdit.kind === 'cam';
  $('#d_camFields').hidden = !cam; $('#d_antFields').hidden = cam;
  const cs = $('#d_csrc').value, as = $('#d_asrc').value;
  $('#d_dahua').hidden = !cam || cs !== 'dahua'; $('#d_urlRow').hidden = !cam || cs === 'dahua' || cs === 'none';
  $('#d_mimosa').hidden = cam || as !== 'mimosa'; $('#d_aurlRow').hidden = cam || as !== 'url';
  const other = $('#d_loc').value !== LOC.id;
  $('#devSave').textContent = devEdit.obj ? 'Save' : other ? 'Save to ' + (LOCS.find(l => l.id === $('#d_loc').value) || {}).name : 'Save and place on map';
  const needsProxy = (cam && cs === 'dahua') || (!cam && as === 'mimosa');
  $('#d_note').textContent = needsProxy
    ? (proxyUp ? 'The login is sent to the local proxy and saved in server/config.json on this computer only. It is never stored in the browser or pushed to GitHub.' : 'The local proxy is not running, so this device cannot be saved yet. Start "node server/proxy.js" and open http://localhost:8080.')
    : other ? 'It will be placed in the middle of that location. Open the location to move and calibrate it.' : '';
}
export async function openDevDlg(kind?, obj?) {
  devEdit = { kind, obj }; await checkProxy();
  $('#devTitle').textContent = (obj ? 'Edit ' : 'Add ') + (kind === 'cam' ? 'camera' : 'antenna');
  $('#d_loc').innerHTML = LOCS.map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join(''); $('#d_loc').value = LOC.id; $('#d_loc').disabled = !!obj;
  $('#d_err').textContent = ''; $('#d_test').textContent = ''; $('#d_pass').value = ''; $('#d_comm').value = '';
  if (kind === 'cam') {
    const c = obj, src = c ? c.src : { kind: 'dahua' }, isD = src.kind === 'dahua' || src.kind === 'dahuaLive';
    const pd = isD ? (proxyDevices.dahua || {})[src.url] || {} : {};
    $('#d_name').value = c ? c.name || c.id : ''; $('#d_lens').value = c ? c.type : 'BUL';
    $('#d_csrc').value = isD ? 'dahua' : src.kind === 'upload' ? 'none' : src.kind;
    $('#d_host').value = pd.host || ''; $('#d_http').value = pd.httpPort || ''; $('#d_user').value = pd.user || 'admin'; $('#d_chan').value = pd.channel || 1;
    $('#d_every').value = src.every || 3; $('#d_live').checked = src.kind === 'dahuaLive' || !!pd.live;
    $('#d_pass').placeholder = pd.hasPass ? 'unchanged' : ''; $('#d_url').value = isD ? '' : src.url || '';
  } else {
    const a = obj, pm = a && a.mode === 'mimosa' ? (proxyDevices.mimosa || {})[a.ref] || {} : {};
    $('#d_name').value = a ? a.name : ''; $('#d_akind').value = a ? a.kind : 'link'; $('#d_asrc').value = a ? a.mode : 'mimosa';
    $('#d_mhost').value = pm.host || ''; $('#d_ifx').value = pm.ifIndex || 1; $('#d_sport').value = pm.snmpPort || ''; $('#d_apoll').value = a ? a.every : 15;
    $('#d_sig').value = pm.signalOid || ''; $('#d_snr').value = pm.snrOid || ''; $('#d_comm').placeholder = pm.hasPass ? 'unchanged' : 'public';
    $('#d_aurl').value = a && a.mode === 'url' ? a.ref : '';
  }
  syncDevRows(); dlgDev.showModal(); $('#d_name').focus();
}
export async function proxyPost(body?) {
  const r = await fetch('api/devices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j.error === 'Sign in first') { location.href = 'login'; throw new Error('Signed out'); }
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
export function createFromSpec(spec?, x?, z?) {
  if (spec.kind === 'cam') {
    const yaw = Math.atan2(175 - z, -x) * 180 / Math.PI;
    const c = addCam(spec.type, x, z, spec.type === 'PAN' ? Math.round(yaw / 15) * 15 : yaw);
    applySpec(c, spec); scheduleCoverage(); applyLayers(); return c;
  }
  const a = addAnt(spec.akind, x, z, spec.name); applySpec(a, spec); applyLayers(); return a;
}
export function applySpec(o?, spec?) {
  if (spec.kind === 'cam') {
    o.name = spec.name; if (o.type !== spec.type) { o.type = spec.type; buildCamGfx(o); scheduleCoverage(); }
    o.src = spec.src; saveCams(); startCamSource(o);
  } else {
    o.name = spec.name; o.kind = spec.akind; o.mode = spec.mode; o.ref = spec.ref; o.every = spec.every;
    setAntApi(o); o.lastPoll = 0; o.tm = o.api ? { source: 'api', online: false, err: 'Connecting…', at: 0 } : simTelemetry(o, true); saveAnts();
  }
  if (TW.sel && TW.sel.id === o.id) renderInspector(true);
}
export function startPlace(text?, fn?, free?) {
  if (typeof fn === 'boolean') [fn, free] = [free, fn];   // startPlace(text, true, fn) for free placement
  if (through) exitThrough();
  TW.placing = 'device'; TW.placeFn = fn; TW.placeFree = !!free; $('#placeTxt').textContent = text; $('#placeBanner').hidden = false; canvas.style.cursor = 'crosshair';
  applyLayers(); if (cam.position.y < 400) flyTo(...VIEWS.plan);
}
export function moveDevice(o?) {
  if (!o) return; const isCam = cams.includes(o);
  startPlace(`Click the new position for ${o.name || o.id}`, (x, z) => {
    o.x = x; o.z = z;
    if (isCam) { buildCamGfx(o); updateProjection(o); scheduleCoverage(); saveCams(); } else { buildAntGfx(o); saveAnts(); }
    applyLayers(); renderInspector(true);
  });
}
export async function removeDevice(kind?, o?) {
  if (!o || !confirm(`Remove ${o.name || o.id}?`)) return;
  const pid = kind === 'cam' ? ((o.src.kind === 'dahua' || o.src.kind === 'dahuaLive') ? ['dahua', o.src.url] : null) : (o.mode === 'mimosa' && o.ref ? ['mimosa', o.ref] : null);
  if (kind === 'cam') removeCam(o.id); else removeAnt(o.id);
  TW.sel = null; renderInspector(true); renderDevices();
  if (pid && proxyUp !== false) fetch(`api/devices/${pid[0]}/${encodeURIComponent(pid[1])}`, { method: 'DELETE' }).catch(() => {});
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Device manager: add Dahua cameras and Mimosa antennas per location ================= */
  proxyUp = null, proxyDevices = { dahua: {}, mimosa: {} };
  slug = s => (String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'device') + '-' + Math.random().toString(36).slice(2, 6);
  SRC_SHORT = { none: 'No feed', upload: 'Uploaded image', snapshot: 'Snapshot URL', mjpeg: 'MJPEG', hls: 'HLS', video: 'Video', dahua: 'Dahua snapshot', dahuaLive: 'Dahua live' };
  $('#p_devices').addEventListener('click', e => {
    const r = e.target.closest('[data-dev]'); if (!r) return;
    select({ kind: r.dataset.dev, id: r.dataset.id }, true);
  });

  // ---- add / edit form
  dlgDev = $('#devDlg'); devEdit = null;
  ['#d_csrc', '#d_asrc', '#d_loc'].forEach(id => $(id).addEventListener('change', syncDevRows));
  $('#devCancel').addEventListener('click', () => dlgDev.close());
  // Check the device from the form before saving it
  $('#devTest').addEventListener('click', async () => {
    const out = $('#d_test'), { kind, obj } = devEdit, btn = $('#devTest');
    const show = (state, text) => { out.className = 'status ' + (state === 'online' ? 'ok' : state === 'degraded' ? 'warn' : 'err'); out.textContent = text; };
    btn.disabled = true; out.className = 'status'; out.textContent = 'Testing…';
    try {
      let body = null, url = null;
      if (kind === 'cam') {
        const cs = $('#d_csrc').value;
        if (cs === 'dahua') body = { type: 'dahua', id: obj && camKey(obj) ? obj.src.url : '', host: $('#d_host').value.trim(), httpPort: $('#d_http').value, user: $('#d_user').value.trim(), pass: $('#d_pass').value };
        else if (cs === 'mjpeg' || cs === 'snapshot') url = $('#d_url').value.trim();
        else { show('degraded', 'This source is checked once it is saved: its status then shows on the map.'); return; }
      } else {
        const as = $('#d_asrc').value;
        if (as === 'mimosa') body = { type: 'mimosa', id: obj && antKey(obj) ? obj.ref : '', host: $('#d_mhost').value.trim(), snmpPort: $('#d_sport').value, community: $('#d_comm').value };
        else if (as === 'url') {
          const r = await fetch($('#d_aurl').value.trim(), { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status);
          const t = parseTelemetry(await r.json()); show(t.online ? 'online' : 'offline', t.online ? `Online · status URL answered${t.signal != null ? ' · ' + t.signal + ' dBm' : ''}` : 'The status URL reports the device down'); return;
        } else { show('degraded', 'Simulated antennas have nothing to test.'); return; }
      }
      if (body) {
        if (!proxyUp) throw new Error('The local server is not running (node server/proxy.js).');
        const r = await fetch('api/devices/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        show(j.state, `${ST_TXT[j.state][0].toUpperCase() + ST_TXT[j.state].slice(1)}${j.latency != null ? ' · ' + j.latency + ' ms' : ''} · ${j.detail}`);
      } else if (url) {
        const ok = await new Promise(res => { const im = new Image(), to = setTimeout(() => { im.src = ''; res(false); }, 8000); im.onload = () => { clearTimeout(to); res(true); }; im.onerror = () => { clearTimeout(to); res(false); }; im.src = $('#d_csrc').value === 'snapshot' ? bust(url) : url; });
        show(ok ? 'online' : 'offline', ok ? 'Online · image received' : 'No image from that URL in 8 s');
      }
    } catch (e) { show('offline', e.message); }
    finally { btn.disabled = false; }
  });
  $('#devAddCam').addEventListener('click', () => openDevDlg('cam', null));
  $('#devAddAnt').addEventListener('click', () => openDevDlg('ant', null));
  $('#devForm').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#d_err'); err.textContent = '';
    const name = $('#d_name').value.trim(); if (!name) { err.textContent = 'Give the device a name.'; return; }
    const locId = $('#d_loc').value, here = locId === LOC.id, { kind, obj } = devEdit;
    $('#devSave').disabled = true;
    try {
      let spec;
      if (kind === 'cam') {
        const cs = $('#d_csrc').value; let src;
        if (cs === 'dahua') {
          if (!proxyUp) throw new Error('Start the local proxy first (node server/proxy.js).');
          const oldId = obj && (obj.src.kind === 'dahua' || obj.src.kind === 'dahuaLive') ? obj.src.url : null;
          const id = oldId || slug(name), live = $('#d_live').checked;
          const res = await proxyPost({ type: 'dahua', id, host: $('#d_host').value.trim(), httpPort: $('#d_http').value, user: $('#d_user').value.trim(), pass: $('#d_pass').value, channel: $('#d_chan').value, live });
          if (live && res.go2rtc && res.go2rtc !== 'registered') alert('Saved. Live video: ' + res.go2rtc + '. The camera will use snapshots until go2rtc is running.');
          src = { kind: live && res.go2rtc === 'registered' ? 'dahuaLive' : 'dahua', url: id, every: clamp(+$('#d_every').value || 3, 1, 300) };
        } else if (cs === 'none') src = obj && obj.src.kind === 'upload' ? obj.src : { kind: 'none', url: '', every: 5 };
        else { const url = $('#d_url').value.trim(); if (!url) throw new Error('Enter the stream or image URL.'); src = { kind: cs, url, every: clamp(+$('#d_every').value || 5, 1, 300) }; }
        spec = { kind: 'cam', name, type: $('#d_lens').value, src };
      } else {
        const as = $('#d_asrc').value; let ref = '';
        if (as === 'mimosa') {
          if (!proxyUp) throw new Error('Start the local proxy first (node server/proxy.js).');
          ref = obj && obj.mode === 'mimosa' && obj.ref ? obj.ref : slug(name);
          await proxyPost({ type: 'mimosa', id: ref, host: $('#d_mhost').value.trim(), community: $('#d_comm').value, ifIndex: $('#d_ifx').value, snmpPort: $('#d_sport').value, signalOid: $('#d_sig').value.trim(), snrOid: $('#d_snr').value.trim() });
        } else if (as === 'url') { ref = $('#d_aurl').value.trim(); if (!ref) throw new Error('Enter the status URL.'); }
        spec = { kind: 'ant', name, akind: $('#d_akind').value, mode: as, ref, every: clamp(+$('#d_apoll').value || 15, 3, 600) };
      }
      dlgDev.close();
      if (obj) applySpec(obj, spec);
      else if (!here) {
        const k = 'vai-twin.pending.' + locId; let q = []; try { q = JSON.parse(store.get(k)) || []; } catch (e2) {}
        q.push(spec); store.set(k, JSON.stringify(q));
        alert(`${name} was added to ${(LOCS.find(l => l.id === locId) || {}).name}. Switch to that location to move and calibrate it.`);
      } else startPlace(`Click the map to place ${name}`, (x, z) => { const o = createFromSpec(spec, x, z); select({ kind: spec.kind, id: o.id }, false); });
      renderDevices();
    } catch (ex) { err.textContent = ex.message; if (!dlgDev.open) { dlgDev.showModal(); } }
    finally { $('#devSave').disabled = false; }
  });
  // devices added to this location from another location's form
  (() => {
    const k = 'vai-twin.pending.' + LOC.id; let q = []; try { q = JSON.parse(store.get(k)) || []; } catch (e) {}
    if (!q.length) return; store.set(k, '[]');
    setTimeout(() => q.forEach((spec, i) => createFromSpec(spec, (i % 5 - 2) * 40, 175 + Math.floor(i / 5) * 30)), 50);
  })();
}
