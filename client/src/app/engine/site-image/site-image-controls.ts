/* Site image controls */
import { $ } from '../core/dom-utils';
import { LOC } from '../core/locations';
import { blobStore, shrinkImage } from '../storage/blob-store';
import { clearSite, placeSite, renderSiteUI, saveSite, setSiteBlob, site } from './site-image';
import { VIEWS, flyTo } from '../scene/camera-views';
import { pdfToImage } from '../cad/dxf-import';

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Site image controls ================= */
  $('#siteFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; e.target.value = '';
    try { const b = await shrinkImage(/\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? await pdfToImage(f) : f, 4096); await blobStore.set('site:' + LOC.id, b); await setSiteBlob(b); site.p.fromCapture = false; saveSite(); flyTo(...VIEWS.plan); }
    catch (err) { alert('That image could not be used: ' + err.message); }
  });
  $('#siteClear').addEventListener('click', clearSite);
  for (const k of ['width', 'x', 'z', 'rot', 'opacity']) $('#s_' + k).addEventListener('input', e => { site.p[k] = +e.target.value; placeSite(); renderSiteUI(); clearTimeout(site.t); site.t = setTimeout(saveSite, 300); });
  renderSiteUI();
}
