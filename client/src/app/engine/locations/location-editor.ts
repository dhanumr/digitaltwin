/* Location switcher and editor */
import { $ } from '../core/dom-utils';
import { ACTIVE_KEY, DEFAULT_LOCS, LIMITS, LOC, LOCS, cleanLoc, saveLocs, store } from '../core/locations';
import { BERTHS, BLOCK_X, BLOCK_Z, GATE_LANES } from '../core/layout';

export let locSel, dlg, editing;

export function openLoc(id?) { store.set(ACTIVE_KEY, id); $('#loading').textContent = 'Loading location…'; $('#loading').hidden = false; setTimeout(() => location.reload(), 30); }
export function showLocDlg(loc?) {
  editing = loc; const src = loc || { ...DEFAULT_LOCS[0], name: '' };
  $('#locDlgTitle').textContent = loc ? 'Edit location' : 'Add location';
  $('#f_name').value = src.name; for (const k in LIMITS) $('#f_' + k).value = src[k]; $('#f_offshore').checked = !!src.offshore;
  $('#locDelete').hidden = !loc || LOCS.length < 2;
  dlg.showModal(); $('#f_name').focus();
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Location switcher and editor ================= */
  $('#siteSub').textContent = `${LOC.name} · operations digital twin · ${BERTHS.length} berth${BERTHS.length > 1 ? 's' : ''} · ${LOC.cranes} quay cranes · ${BLOCK_X.length * BLOCK_Z.length} yard blocks`;
  document.title = `VAI-TWIN · ${LOC.name}`;
  $('#w_lanes').max = GATE_LANES;
  locSel = $('#locSel');
  LOCS.forEach(l => { const o = document.createElement('option'); o.value = l.id; o.textContent = l.name; locSel.appendChild(o); });
  locSel.value = LOC.id;
  locSel.addEventListener('change', () => openLoc(locSel.value));
  dlg = $('#locDlg'); editing = null;
  $('#locAdd').addEventListener('click', () => showLocDlg(null));
  $('#locEdit').addEventListener('click', () => showLocDlg(LOC));
  $('#locCancel').addEventListener('click', () => dlg.close());
  $('#locForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = { name: $('#f_name').value.trim(), offshore: $('#f_offshore').checked }; for (const k in LIMITS) v[k] = $('#f_' + k).value;
    if (!v.name) return;
    const loc = cleanLoc({ ...v, id: editing ? editing.id : undefined });
    const i = LOCS.findIndex(l => l.id === loc.id);
    if (i >= 0) LOCS[i] = loc; else LOCS.push(loc);
    saveLocs(LOCS); dlg.close(); openLoc(loc.id);
  });
  $('#locDelete').addEventListener('click', () => {
    if (!editing || LOCS.length < 2 || !confirm(`Remove "${editing.name}" from your locations?`)) return;
    const rest = LOCS.filter(l => l.id !== editing.id); saveLocs(rest); dlg.close(); openLoc(rest[0].id);
  });
}
