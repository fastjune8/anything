// 로비 플레이 화면 — 모드 선택 · 게임 시작 · 커스텀 방
import { MODES } from '/shared/modes.js';
import { MAP_IDS, getMap } from '/shared/maps/index.js';
import { lobby, net, game } from '../state.js';
import { $, esc, MODE_CFG, setMode } from '../util.js';
import { mapLabel, el, modeLabel, setPage } from './ui.js';
import { openDrawer } from './social.js';

const modeMeta = m => { const t = /(\d+)\s*대\s*(\d+)/.exec(m.name); return `${t ? `${t[1]} 대 ${t[2]} · ` : ''}${m.minutes}분 · ${mapLabel(m)}`; };
export function renderModes() {
  const box = $('modes'); box.replaceChildren();
  for (const m of Object.values(MODES)) {
    const on = m.id === MODE_CFG.id; // 고른 모드만 규칙 한 줄이 더 보인다
    const b = el('button', `mode${on ? ' on' : ''}`, `<b>${esc(modeLabel(m))}</b><small>${esc(modeMeta(m))}</small>${on ? `<span class="md">${esc(m.desc)}</span>` : ''}`);
    b.type = 'button'; b.onclick = () => { setMode(m.id); showModes(false); renderModes(); };
    box.append(b);
  }
  const cur = MODES[MODE_CFG.id];
  $('modeName').textContent = modeLabel(cur); $('modeSub').textContent = modeMeta(cur);
  const p = lobby.party, leader = !p || p.leader === (lobby.me && lobby.me.id);
  $('join').disabled = !net.open || !leader;
  $('joinText').textContent = leader ? '게임 시작' : '대기 중';
  $('joinSub').textContent = !leader ? '파티장이 매칭을 시작합니다' : p && p.members.length > 1 ? `파티 ${p.members.length}명으로 빠른 매칭` : '빠른 매칭 · 빈자리는 봇이 채웁니다';
}
function showModes(on) { $('modePop').hidden = !on; $('modeBtn').setAttribute('aria-expanded', String(on)); }
function showCustom(on) { $('customBox').hidden = !on; if (on) { showModes(false); openDrawer(false); net.send({ t: 'rooms' }); } }
export function renderRooms() {
  const box = $('roomList'); box.replaceChildren();
  $('roomEmpty').hidden = lobby.rooms.length > 0;
  for (const r of lobby.rooms) {
    const row = el('div', 'room', `<b>${esc(r.name)}${r.locked ? ' 🔒' : ''}</b><span>${esc(MODES[r.mode] ? MODES[r.mode].name : r.mode)} · ${esc(getMap(r.map).name)} · ${r.humans}/${r.max}명 · ${r.minutes}분</span><code>${r.code}</code>`);
    row.onclick = () => { $('codeIn').value = r.code; if (r.locked) $('passIn').focus(); else net.send({ t: 'rjoin', code: r.code }); };
    box.append(row);
  }
}
// ───── 버튼 ─────
$('join').onclick = () => { if (!game.joined) net.send({ t: 'qm', mode: MODE_CFG.id }); };
$('modeBtn').onclick = () => showModes($('modePop').hidden);
$('customOpen').onclick = () => showCustom(true);
$('customClose').onclick = () => showCustom(false);
$('passCard').onclick = () => setPage('pass');
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('menu').hidden) { showModes(false); showCustom(false); openDrawer(false); } });
$('menu').addEventListener('pointerdown', e => { if (!$('modePop').hidden && !e.target.closest('.startbox')) showModes(false); });
$('codeJoin').onclick = () => net.send({ t: 'rjoin', code: $('codeIn').value.trim().toUpperCase(), pass: $('passIn').value });
$('roomRefresh').onclick = () => net.send({ t: 'rooms' });
{
  const modeSel = $('cMode'), mapSel = $('cMap');
  for (const m of Object.values(MODES)) { const o = el('option'); o.value = m.id; o.textContent = modeLabel(m); modeSel.append(o); }
  { const o = el('option'); o.value = ''; o.textContent = '랜덤'; o.title = '경기마다 맵 풀에서 무작위'; mapSel.append(o); } // 기본값: 맵 풀에서 경기마다 무작위 (shared/maps/rotation.js)
  for (const id of MAP_IDS) { const o = el('option'); o.value = id; o.textContent = getMap(id).name; mapSel.append(o); }
  mapSel.value = '';
}
$('createForm').onsubmit = e => {
  e.preventDefault();
  net.send({ t: 'rcreate', name: $('cName').value, mode: $('cMode').value, map: $('cMap').value, minutes: Number($('cMin').value), max: Number($('cMax').value), pass: $('cPass').value, bots: $('cBots').checked });
};
for (const id of ['codeIn', 'passIn', 'cName', 'cPass']) $(id).addEventListener('keydown', e => e.stopPropagation());
