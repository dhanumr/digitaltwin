/* Time formatting (terminal local time) */

export let EPOCH, DAYS, MONS;

export function fmtTime(t?) { const d = new Date(EPOCH + t * 1000); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }
export function fmtDay(t?) { const d = new Date(EPOCH + t * 1000); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONS[d.getUTCMonth()]}`; }
export function fmtDT(t?) { return `${fmtDay(t).replace(/^\w+ /, '')} ${fmtTime(t)}`; }

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Time formatting (terminal local time) ================= */
  EPOCH = Date.UTC(2026, 10, 30);
  DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
}
