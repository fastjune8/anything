// 로비 화면 — 친구 · 로비/파티 채팅
import { MODES } from '/shared/modes.js';
import { lobby, net } from '../state.js';
import { $, esc } from '../util.js';
import { openPlayer } from '../menu/players.js';
import { el } from './ui.js';

let chatTab = 'lobby';
export function openDrawer(on) {
  $('drawer').hidden = !on; $('friendTab').setAttribute('aria-expanded', String(on));
  if (on) { $('customBox').hidden = true; renderChat(); }
}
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
    const row = el('div', 'fr', `<i class="st ${statusClass(f.status)}"></i><div class="tx"><b>${esc(f.name)}</b><small>#${f.tag} · Lv.${f.level} · ${esc(statusText(f.status))}</small></div>`);
    if (f.status !== 'offline') { const inv = el('button', 'btn sm pri', '초대'); inv.type = 'button'; inv.onclick = () => net.send({ t: 'pinv', id: f.id }); row.append(inv); }
    const del = el('button', 'btn sm', '삭제'); del.type = 'button'; del.onclick = () => { if (confirm(`${f.name} 을(를) 친구에서 삭제할까요?`)) net.send({ t: 'fr-', id: f.id }); };
    row.append(del); box.append(row);
  }
  if (!list.length && !lobby.inc.length) box.append(el('p', 'dim small', '친구 코드(이름#숫자)로 친구를 추가하세요'));
  $('frOn').textContent = String(list.filter(f => f.status !== 'offline').length);
  $('frNew').hidden = !lobby.inc.length;
}
export function renderChat() {
  for (const b of $('chatTabs').children) b.classList.toggle('on', b.dataset.ch === chatTab);
  const log = $('lobbyLog'); log.replaceChildren();
  for (const m of lobby.chat[chatTab] || []) { const d = el('div'); const b = el('b', 'who-link'); b.textContent = m.name; b.title = '음소거 · 신고'; b.onclick = () => openPlayer(m.from, String(m.name)); d.append(b, document.createTextNode(` ${m.text}`)); log.append(d); }
  log.scrollTop = log.scrollHeight;
  const last = (lobby.chat[chatTab] || []).at(-1);
  $('chatLast').textContent = last ? `${last.name}: ${last.text}` : '눌러서 열기';
}
$('friendTab').onclick = () => openDrawer($('drawer').hidden);
$('chatOpen').onclick = () => { openDrawer(true); $('lobbyChatIn').focus(); };
$('drawerClose').onclick = () => openDrawer(false);
$('frAdd').onsubmit = e => { e.preventDefault(); const v = $('frTag').value.trim(); if (v) net.send({ t: 'fr+', tag: v }); $('frTag').value = ''; };
for (const b of $('chatTabs').children) b.onclick = () => { chatTab = b.dataset.ch; renderChat(); };
$('lobbyChat').onsubmit = e => { e.preventDefault(); const v = $('lobbyChatIn').value.trim(); if (v) net.send({ t: 'chat', ch: chatTab, text: v }); $('lobbyChatIn').value = ''; };
$('lobbyChatIn').addEventListener('keydown', e => e.stopPropagation());
$('frTag').addEventListener('keydown', e => e.stopPropagation());
