/* Device overview: every camera and antenna across all locations */
import { $ } from '../core/dom-utils';
import { LOC, LOCS, store } from '../core/locations';
import { cams } from '../cctv/cctv-planning';
import { ANT_KINDS, ants } from '../antennas/antennas';
import { esc, select } from '../selection/inspector';
import { openLoc } from '../locations/location-editor';
import { SRC_SHORT, checkProxy, proxyDevices } from './device-manager';
import { saveFile } from '../cameras/real-view-capture';
import { ST_COL, ST_TXT, antKey, camKey, clock, devHealth, deviceStatus, healthConn, proxyStatus } from './device-health';

export let ovDlg, ovSort, ST_ORDER, readJson, stPill;

export function allDevices() {
  const out = [];
  for (const l of LOCS) {
    const here = l.id === LOC.id;
    const cs = here ? cams : readJson('vai-twin.cams.' + l.id), as = here ? ants : readJson('vai-twin.ants.' + l.id);
    for (const c of cs) {
      if (!c.src || c.src.kind === 'none') continue;
      const k = camKey(c), st = here ? deviceStatus(c) : k ? proxyStatus(k) : { state: 'unknown', detail: 'Checked while this location is open' };
      const pd = k ? (proxyDevices.dahua || {})[c.src.url] || {} : {};
      let ip = pd.host || ''; if (!ip && c.src.url && /^https?:/i.test(c.src.url)) { try { ip = new URL(c.src.url).host; } catch (e) {} }
      out.push({ kind: 'cam', id: c.id, loc: l, here, name: c.name || c.id, type: 'Camera', model: (k && devHealth[k] && devHealth[k].model) || (k ? 'Dahua' : SRC_SHORT[c.src.kind]), ip: ip || (c.src.kind === 'upload' ? 'uploaded image' : ''), st, metric: st.latency != null ? st.latency + ' ms' : '' });
    }
    for (const a of as) {
      const k = antKey(a), st = here ? deviceStatus(a) : k ? proxyStatus(k) : a.mode === 'url' ? { state: 'unknown', detail: 'Checked while this location is open' } : { state: 'sim', detail: 'Simulated' };
      const pm = k ? (proxyDevices.mimosa || {})[a.ref] || {} : {}, live = here && a.tm;
      let ip = pm.host || ''; if (!ip && a.mode === 'url' && a.ref) { try { ip = new URL(a.ref, location.href).host; } catch (e) {} }
      out.push({ kind: 'ant', id: a.id, loc: l, here, name: a.name, type: 'Antenna', model: (a.mode === 'mimosa' ? 'Mimosa · ' : '') + (ANT_KINDS[a.kind] || ''), ip, st,
        metric: [live && live.signal != null && st.state !== 'offline' ? live.signal.toFixed(0) + ' dBm' : '', st.latency != null ? st.latency + ' ms' : ''].filter(Boolean).join(' · ') });
    }
  }
  return out;
}
export function renderOverview() {
  if (!ovDlg.open) return;
  const all = allDevices();
  const cnt = (arr, s) => arr.filter(d => d.st.state === s).length;
  const camN = all.filter(d => d.kind === 'cam').length, antN = all.length - camN;
  const tiles = [['Cameras', camN, ''], ['Antennas', antN, ''], ['Online', cnt(all, 'online'), 'ok'], ['Degraded', cnt(all, 'degraded'), 'warn'], ['Offline', cnt(all, 'offline'), 'crit'], ['Checking', cnt(all, 'unknown'), ''], ['Simulated', cnt(all, 'sim'), 'info']];
  $('#ovTiles').innerHTML = tiles.map(([l, v, c]) => `<div class="ovt ${c}" data-st="${l === 'Checking' ? 'unknown' : l === 'Simulated' ? 'sim' : l.toLowerCase()}"><span>${l}</span><b>${v}</b></div>`).join('');
  $('#ovLocs').innerHTML = `<tr><th>Location</th><th>Cameras</th><th>Antennas</th><th>Online</th><th>Degraded</th><th>Offline</th><th></th></tr>` + LOCS.map(l => {
    const d = all.filter(x => x.loc.id === l.id), real = d.filter(x => x.st.state !== 'sim');
    return `<tr data-loc="${esc(l.id)}"><td><b>${esc(l.name)}</b>${l.id === LOC.id ? ' <span class="pill">open</span>' : ''}</td><td>${d.filter(x => x.kind === 'cam').length}</td><td>${d.filter(x => x.kind === 'ant').length}</td>
      <td class="okc">${cnt(d, 'online')}</td><td class="warnc">${cnt(d, 'degraded') || ''}</td><td class="critc">${cnt(d, 'offline') || ''}</td><td class="muted">${real.length ? Math.round(cnt(d, 'online') / real.length * 100) + '% up' : ''}</td></tr>`;
  }).join('');
  // filters
  const q = $('#ovQ').value.trim().toLowerCase(), fs = $('#ovSt').value, ft = $('#ovType').value, fl = $('#ovLoc').value;
  let rows = all.filter(d => (!fs || d.st.state === fs) && (!ft || d.kind === ft) && (!fl || d.loc.id === fl) && (!q || [d.name, d.ip, d.model, d.loc.name, d.id].join(' ').toLowerCase().includes(q)));
  const key = { name: d => d.name.toLowerCase(), type: d => d.type, loc: d => d.loc.name, status: d => ST_ORDER[d.st.state], ip: d => d.ip, model: d => d.model, seen: d => -(d.st.lastSeen || 0), metric: d => d.st.latency ?? 1e9 }[ovSort.k];
  rows.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * ovSort.dir || a.name.localeCompare(b.name); });
  ovDlg._rows = rows;
  const th = (k, l) => `<th data-sort="${k}" class="sortable">${l}${ovSort.k === k ? (ovSort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  $('#ovTable').innerHTML = `<tr>${th('name', 'Name')}${th('type', 'Type')}${th('loc', 'Location')}${th('status', 'Status')}${th('ip', 'IP / source')}${th('model', 'Model')}${th('seen', 'Last seen')}${th('metric', 'Latency / signal')}</tr>` +
    (rows.length ? rows.map((d, i) => `<tr data-i="${i}" title="${esc(d.st.detail || '')}"><td><b>${esc(d.name)}</b><br><span class="muted">${d.id}</span></td><td>${d.type}</td><td>${esc(d.loc.name)}</td><td>${stPill(d.st)}</td><td class="mono">${esc(d.ip) || '—'}</td><td>${esc(d.model)}</td><td class="mono">${d.st.lastSeen ? clock(d.st.lastSeen) : '—'}</td><td class="mono">${esc(d.metric) || '—'}</td></tr>`).join('')
      : `<tr><td colspan="8" class="muted" style="text-align:center;padding:18px">No devices match.</td></tr>`);
  $('#ovCount').textContent = `${rows.length} of ${all.length} devices · ${healthConn === 'live' ? 'live from the server' : healthConn === 'lost' ? 'server connection lost' : 'server monitor off'} · updated ${new Date().toLocaleTimeString()}`;
}
export function openOverview() {
  $('#ovLoc').innerHTML = '<option value="">All locations</option>' + LOCS.map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
  ovDlg.showModal(); checkProxy().then(renderOverview); renderOverview();
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Device overview: every camera and antenna across all locations ================= */
  ovDlg = $('#ovDlg'); ovSort = { k: 'status', dir: 1 };
  ST_ORDER = { offline: 0, degraded: 1, unknown: 2, online: 3, sim: 4 };
  readJson = k => { try { return JSON.parse(store.get(k)) || []; } catch (e) { return []; } };
  stPill = st => `<span class="pill" style="color:#${ST_COL[st.state].toString(16).padStart(6, '0')};border-color:currentColor">${ST_TXT[st.state]}</span>`;
  $('#ovBtn').addEventListener('click', openOverview);
  $('#hsOverview').addEventListener('click', e => { e.stopPropagation(); openOverview(); });
  $('#ovClose').addEventListener('click', () => ovDlg.close());
  ['#ovQ', '#ovSt', '#ovType', '#ovLoc'].forEach(id => $(id).addEventListener('input', renderOverview));
  $('#ovTiles').addEventListener('click', e => { const t = e.target.closest('[data-st]'); if (!t) return; const v = ['online', 'degraded', 'offline', 'unknown', 'sim'].includes(t.dataset.st) ? t.dataset.st : ''; $('#ovSt').value = $('#ovSt').value === v ? '' : v; if (t.dataset.st === 'cameras') $('#ovType').value = 'cam'; if (t.dataset.st === 'antennas') $('#ovType').value = 'ant'; renderOverview(); });
  $('#ovLocs').addEventListener('click', e => { const r = e.target.closest('[data-loc]'); if (r) { $('#ovLoc').value = $('#ovLoc').value === r.dataset.loc ? '' : r.dataset.loc; renderOverview(); } });
  $('#ovTable').addEventListener('click', e => {
    const s = e.target.closest('[data-sort]'); if (s) { ovSort = { k: s.dataset.sort, dir: ovSort.k === s.dataset.sort ? -ovSort.dir : 1 }; renderOverview(); return; }
    const r = e.target.closest('[data-i]'); if (!r) return; const d = ovDlg._rows[+r.dataset.i];
    ovDlg.close();
    if (d.here) select({ kind: d.kind, id: d.id }, true);
    else { store.set('vai-twin.focus', JSON.stringify({ loc: d.loc.id, kind: d.kind, id: d.id })); openLoc(d.loc.id); }
  });
  $('#ovCsv').addEventListener('click', () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [['Name', 'ID', 'Type', 'Location', 'Status', 'Detail', 'IP / source', 'Model', 'Last seen', 'Latency / signal'].map(q).join(',')]
      .concat((ovDlg._rows || []).map(d => [d.name, d.id, d.type, d.loc.name, ST_TXT[d.st.state], d.st.detail, d.ip, d.model, d.st.lastSeen ? new Date(d.st.lastSeen).toISOString() : '', d.metric].map(q).join(',')));
    saveFile(new Blob([lines.join('\r\n')], { type: 'text/csv' }), `vai-twin-devices-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`);
  });
  // a row clicked for another location: focus the device once that location has loaded
  setTimeout(() => {
    let f = null; try { f = JSON.parse(store.get('vai-twin.focus') || 'null'); } catch (e) {}
    if (!f || f.loc !== LOC.id) return; store.set('vai-twin.focus', 'null');
    setTimeout(() => select({ kind: f.kind, id: f.id }, true), 800);
  }, 0);
}
