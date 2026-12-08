/* Alerts panel */
import { $ } from '../core/dom-utils';
import { fmtTime } from '../core/time-format';
import { Sim } from '../sim/warmup';
import { focus } from '../selection/inspector';

export function renderAlerts() {
  const act = Object.values<any>(Sim.alerts).sort((a, b) => (a.sev === 'crit' ? 0 : 1) - (b.sev === 'crit' ? 0 : 1) || b.since - a.since);
  const nc = act.filter(a => a.sev === 'crit').length;
  const btn = $('#alertBtn'); btn.classList.toggle('has-crit', nc > 0); btn.classList.toggle('has-warn', act.length > 0 && !nc);
  $('#alertTxt').textContent = act.length ? `${act.length} active alert${act.length > 1 ? 's' : ''}` : 'No active alerts';
  const cnt = $('#alertCount'); cnt.hidden = !act.length; cnt.textContent = act.length;
  if ($('#p_alerts').hidden) return;
  $('#alertsActive').innerHTML = act.length ? act.map(a => `<div class="al ${a.sev}" data-k="${a.key}"><span class="sev"></span><div><b>${a.title}</b><p>${a.detail}</p></div><time>${fmtTime(a.since)}</time></div>`).join('') : '<div class="empty">All clear. Alerts appear here for crane faults, truck starvation, gate queues, yard density and berth waits.</div>';
  $('#alertsLog').innerHTML = Sim.alertLog.slice(0, 25).map((a, i) => `<div class="al ${a.cleared ? 'cleared' : a.sev}" data-l="${i}"><span class="sev"></span><div><b>${a.title}</b>${a.cleared ? '' : `<p>${a.detail}</p>`}</div><time>${fmtTime(a.t)}</time></div>`).join('');
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  $('#p_alerts').addEventListener('click', e => {
    const a = e.target.closest('[data-k],[data-l]'); if (!a) return;
    const al = a.dataset.k ? Sim.alerts[a.dataset.k] : Sim.alertLog[+a.dataset.l]; if (al && !al.cleared) focus(al.focus);
  });
}
