/* Uploaded images: browser storage (IndexedDB, falls back to memory) */
import * as THREE from 'three';
import { renderer } from '../scene/renderer';

export let blobStore;

// Downscale big photos so they fit GPU limits and storage
export function shrinkImage(file?, max = 4096) {
  return new Promise<any>((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      if (k === 1) { URL.revokeObjectURL(url); res(file); return; }
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      cv.toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', 0.9);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Not an image this browser can read')); };
    img.src = url;
  });
}
export function blobTexture(blob?) {
  return new Promise<any>((res, rej) => {
    const url = URL.createObjectURL(blob);
    new THREE.TextureLoader().load(url, t => { t.userData.url = url; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); res(t); }, undefined, () => { URL.revokeObjectURL(url); rej(new Error('Could not load image')); });
  });
}
export function freeTexture(t?) { if (!t) return; if (t.userData.url) URL.revokeObjectURL(t.userData.url); t.dispose(); }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Uploaded images: browser storage (IndexedDB, falls back to memory) ================= */
  blobStore = (() => {
    const mem = {}; let dbP = null;
    const open = () => dbP || (dbP = new Promise((res, rej) => { const r = indexedDB.open('vai-twin', 1); r.onupgradeneeded = () => r.result.createObjectStore('blobs'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const q = fn(d.transaction('blobs', mode).objectStore('blobs')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
    return {
      async get(k) { try { const v = await tx('readonly', s => s.get(k)); return v ?? mem[k]; } catch (e) { return mem[k]; } },
      async set(k, v) { mem[k] = v; try { await tx('readwrite', s => s.put(v, k)); } catch (e) {} },
      async del(k) { delete mem[k]; try { await tx('readwrite', s => s.delete(k)); } catch (e) {} },
    };
  })();
}
