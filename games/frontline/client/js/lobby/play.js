// 로비 화면 — 모드 선택 · 빠른 매칭 · 커스텀 방
import { MODES } from '/shared/modes.js';
import { MAP_IDS, getMap } from '/shared/maps/index.js';
import { lobby, net, game } from '../state.js';
import { $, esc, MODE_CFG, setMode } from '../util.js';
import { mapLabel, el, modeLabel } from './ui.js';

const modeMeta = m => { const t = /(\d+)\s*대\s*(\d+)/.exec(m.name); return `${t ? `${t[1]} 대 ${t[2]} · ` : ''}${m.minutes}분 · ${mapLabel(m)}`; };
export function renderModes() {
  const box = $('modes'); box.replaceChildren();
  for (const m of Object.values(MODES)) {
    const on = m.id === MODE_CFG.id; // 고른 모드만 규칙 한 줄이 더 보인다
    const b = el('button', `mode${on ? ' on' : ''}`, `<b>${esc(modeLabel(m))}</b><small>${esc(modeMeta(m))}</small>${on ? `<span class="md">${esc(m.desc)}</span>` : ''}`);
    b.type = 'button'; b.onclick = () => { setMode(m.id); renderModes(); };
    box.append(b);
  }
  const p = lobby.party, leader = !p || p.leader === (lobby.me && lobby.me.id);
  $('join').disabled = !net.open || !leader;
  $('join').textContent = !leader ? '파티장이 매칭을 시작합니다' : p && p.members.length > 1 ? `파티 ${p.members.length}명으로 빠른 매칭` : '빠른 매칭';
}
export function renderRooms() {
  const box = $('roomList'); box.replaceChildren();
  $('roomEmpty').hidden = lobby.rooms.length > 0;
  for (const r of lobby.rooms) {
    const row = el('div', 'room', `<b>${esc(r.name)}${r.locked ? ' 🔒' : ''}</b><span>${esc(MODES[r.mode] ? MODES[r.mode].name : r.mode)} · ${esc(getMap(r.map).name)} · ${r.humans}/${r.max}명 · ${r.minutes}분</span><code>${r.code}</code>`);
    row.onclick = () => { $('codeIn').value = r.code; if (r.locked) $('passIn').focus(); else net.send({ t: 'rjoin', code: r.code }); };
    box.append(row);
  }
}
function setPlayTab(t) {
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === t);
  $('paneQuick').hidden = t !== 'quick'; $('paneCustom').hidden = t !== 'custom';
  if (t === 'custom') net.send({ t: 'rooms' });
}

// ───── 버튼 ─────
$('join').onclick = () => { if (!game.joined) net.send({ t: 'qm', mode: MODE_CFG.id }); };
for (const b of $('tabs').children) b.onclick = () => setPlayTab(b.dataset.tab);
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
