// 로비 화면 — 친구 · 로비/파티 채팅
import { MODES } from '/shared/modes.js';
import { lobby, net } from '../state.js';
import { $, esc } from '../util.js';
import { openPlayer } from '../menu/players.js';
import { el } from './ui.js';

let chatTab = 'lobby';
const menu = () => $('frMenu');
const closeMenu = () => { menu().hidden = true; };
// 친구를 우클릭하면 메뉴가 열린다: 파티에 초대하기(접속 중일 때) · 친구 삭제
function openMenu(f, x, y) {
  const m = menu(); m.replaceChildren();
  const item = (text, fn, cls = '') => { const b = el('button', cls, esc(text)); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.onclick = () => { closeMenu(); fn(); }; m.append(b); };
  if (f.status !== 'offline') item('파티에 초대하기', () => net.send({ t: 'pinv', id: f.id }), 'pri');
  item('친구 삭제', () => { if (confirm(`${f.name} 을(를) 친구에서 삭제할까요?`)) net.send({ t: 'fr-', id: f.id }); });
  m.hidden = false;
  const r = $('pgPlay').getBoundingClientRect();
  m.style.left = `${Math.max(4, Math.min(x - r.left, r.width - m.offsetWidth - 4))}px`; m.style.top = `${Math.max(4, Math.min(y - r.top, r.height - m.offsetHeight - 4))}px`;
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#frMenu')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
const statusClass = s => (s === 'offline' ? 'off' : s === 'lobby' ? 'on' : 'busy');
const statusText = s => (s === 'offline' ? '오프라인' : s === 'lobby' ? '로비' : s === 'queue' ? '매칭 중' : s && s.startsWith('match:') ? `경기 중 (${(MODES[s.slice(6)] || {}).name || ''})` : '');
export function renderFriends() {
  const box = $('friendList'); box.replaceChildren();
  for (const f of lobby.inc) {
    const row = el('div', 'fr req', `<div class="tx"><b>${esc(f.name)}</b><small>#${f.tag} · 친구 요청</small></div>`);
    const ok = el('button', 'btn sm pri', '수락'); ok.type = 'button'; ok.onclick = () => net.send({ t: 'fra', id: f.id, ok: true });
    const no = el('button', 'btn sm', '거절'); no.type = 'button'; no.onclick = () => net.send({ t: 'fra', id: f.id, ok: false });
    row.append(ok, no); box.append(row);
  }
  const list = [...lobby.friends].sort((a, b) => (a.status === 'offline') - (b.status === 'offline') || a.name.localeCompare(b.name));
  for (const f of list) {
    const row = el('div', 'fr', `<span class="av">${esc(f.name.slice(0, 1))}<i class="st ${statusClass(f.status)}"></i></span><div class="tx"><b>${esc(f.name)}</b><small>#${f.tag} · Lv.${f.level} · ${esc(statusText(f.status))}</small></div>`);
    row.tabIndex = 0; row.title = '우클릭: 파티 초대 · 삭제';
    row.addEventListener('contextmenu', e => { e.preventDefault(); openMenu(f, e.clientX, e.clientY); });
    row.addEventListener('keydown', e => { if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); const r = row.getBoundingClientRect(); openMenu(f, r.right - 20, r.bottom); } });
    box.append(row);
  }
  if (!list.length && !lobby.inc.length) box.append(el('p', 'dim small', '친구 코드(이름#숫자)로 친구를 추가하세요'));
  $('frOn').textContent = $('sbarOn').textContent = String(list.filter(f => f.status !== 'offline').length);
}
export function renderChat() {
  for (const b of $('chatTabs').children) b.classList.toggle('on', b.dataset.ch === chatTab);
  const log = $('lobbyLog'); log.replaceChildren();
  for (const m of lobby.chat[chatTab] || []) { const d = el('div'); const b = el('b', 'who-link'); b.textContent = m.name; b.title = '음소거 · 신고'; b.onclick = () => openPlayer(m.from, String(m.name)); d.append(b, document.createTextNode(` ${m.text}`)); log.append(d); }
  log.scrollTop = log.scrollHeight;
}
$('frAdd').onsubmit = e => { e.preventDefault(); const v = $('frTag').value.trim(); if (v) net.send({ t: 'fr+', tag: v }); $('frTag').value = ''; };
for (const b of $('chatTabs').children) b.onclick = () => { chatTab = b.dataset.ch; renderChat(); };
$('lobbyChat').onsubmit = e => { e.preventDefault(); const v = $('lobbyChatIn').value.trim(); if (v) net.send({ t: 'chat', ch: chatTab, text: v }); $('lobbyChatIn').value = ''; };
$('lobbyChatIn').addEventListener('keydown', e => e.stopPropagation());
$('frTag').addEventListener('keydown', e => e.stopPropagation());

// 친구창: 평소엔 얇게 접혀 있고 띠를 누르면 펼쳐진다 (펼친 상태는 기억한다)
{
  const page = $('pgPlay'), bar = $('sbar'), KEY = 'frontier.social.open';
  const set = on => { page.classList.toggle('sopen', on); bar.setAttribute('aria-expanded', String(on)); try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 저장 못 해도 동작에는 지장 없다 */ } };
  let saved = false; try { saved = localStorage.getItem(KEY) === '1'; } catch { /* 무시 */ }
  set(saved);
  bar.addEventListener('click', () => set(!page.classList.contains('sopen')));
}
