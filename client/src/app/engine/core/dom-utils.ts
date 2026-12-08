/* DOM and math helpers */

export let $, $$, clamp, lerp, smooth;

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
'use strict';
  $ = s => document.querySelector(s);
  $$ = s => [...document.querySelectorAll(s)];
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  lerp = (a, b, k) => a + (b - a) * k;
  smooth = k => k * k * (3 - 2 * k);
}
