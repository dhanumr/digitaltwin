/* Signed-in user (only when served by the local proxy) */
import { $ } from '../core/dom-utils';
import { esc } from '../selection/inspector';
import { checkProxy } from '../devices/device-manager';
import { startHealthStream } from '../devices/device-health';

export let me, usersDlg, uMsg;

export async function authCall(path?, method = 'GET', body?) {
  const r = await fetch('api/auth/' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== 'password') { location.href = 'login'; throw new Error('Signed out'); }
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
export async function renderUsers() {
  $('#usersAdmin').hidden = !me || me.role !== 'admin'; if ($('#usersAdmin').hidden) return;
  try {
    const list = await authCall('users');
    $('#usersList').innerHTML = list.map(u => `<div class="al" style="cursor:default"><span class="sev" style="background:var(--${u.role === 'admin' ? 'accent' : 'sea'})"></span><div><b>${esc(u.name)}</b><p>${u.role}${u.created ? ' · added ' + esc(u.created.slice(0, 10)) : ''}</p></div>${u.name === me.name ? '<time>you</time>' : `<button type="button" class="btn danger" data-rmuser="${esc(u.name)}">Remove</button>`}</div>`).join('');
  } catch (e) { uMsg(e.message, true); }
}

/** Runs once at start-up, in the same order as the original single-file app. */
export function init() {
  /* ================= Signed-in user (only when served by the local proxy) ================= */
  me = null;
  (async () => {
    try { const r = await fetch('api/auth/me'); const j = await r.json().catch(() => null); if (r.status === 401 && j && j.error === 'Sign in first') { location.href = 'login'; return; } if (!r.ok || !j || !j.name) return; me = j; } catch (e) { return; }
    $('#userBar').hidden = false; $('#userName').textContent = `${me.name} · ${me.role}`;
    startHealthStream(); checkProxy();
  })();
  $('#logoutBtn').addEventListener('click', async () => { try { await authCall('logout', 'POST'); } catch (e) {} location.href = 'login'; });
  usersDlg = $('#usersDlg');
  uMsg = (t, bad) => { const m = $('#u_msg'); m.textContent = t; m.className = 'status ' + (bad ? 'err' : 'ok'); };
  $('#usersBtn').addEventListener('click', async () => { uMsg(''); usersDlg.showModal(); await renderUsers(); });
  $('#usersClose').addEventListener('click', () => usersDlg.close());
  $('#usersList').addEventListener('click', async e => {
    const b = e.target.closest('[data-rmuser]'); if (!b || !confirm(`Remove user ${b.dataset.rmuser}?`)) return;
    try { await authCall('users/' + encodeURIComponent(b.dataset.rmuser), 'DELETE'); uMsg('User removed.'); renderUsers(); } catch (ex) { uMsg(ex.message, true); }
  });
  $('#u_add').addEventListener('click', async () => {
    try { await authCall('users', 'POST', { user: $('#u_name').value.trim(), pass: $('#u_pass').value, role: $('#u_role').value }); uMsg(`Added ${$('#u_name').value.trim()}.`); $('#u_name').value = ''; $('#u_pass').value = ''; renderUsers(); }
    catch (ex) { uMsg(ex.message, true); }
  });
  $('#u_pw').addEventListener('click', async () => {
    try { await authCall('password', 'POST', { current: $('#u_cur').value, next: $('#u_new').value }); uMsg('Password changed.'); $('#u_cur').value = ''; $('#u_new').value = ''; }
    catch (ex) { uMsg(ex.message, true); }
  });
}
