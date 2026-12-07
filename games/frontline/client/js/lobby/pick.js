// 경기 전 무기 선택 (픽창): 게임 시작을 누르면 열리고, 시간이 끝나거나 '준비 완료'를 누르면 매칭을 시작한다.
//   무기·스킬은 여기서 고른다 (보관함은 스킨·외형만). 고른 값은 loadout.js 가 저장하고 서버에도 알린다.
import { WEAPONS } from '/shared/weapons.js';
import { MODES } from '/shared/modes.js';
import { lobby } from '../state.js';
import { loadout, equip, setSkill, skillChoices, onLoadoutChange } from '../loadout.js';
import { MODE_CFG, $, esc } from '../util.js';
import { el, modeLabel } from './ui.js';

const SECONDS = 20;
let go = null, timer = 0, left = 0, slot = 0;
const find = id => WEAPONS.find(w => w.id === id) || {};
const clock = s => `0:${String(s).padStart(2, '0')}`;

function render() {
  if (!go) return;
  for (const s of [0, 1]) { $(`pk${s}`).textContent = find(loadout.wire[s].id).name || ''; $(`pg${s}`).src = `/img/guns/${loadout.wire[s].id}.png`; }
  for (const b of $('pick').querySelectorAll('.pkslots .kt')) b.classList.toggle('on', Number(b.dataset.slot) === slot);
  const cur = loadout.wire[slot], other = loadout.wire[1 - slot], list = $('pkList'), top = list.scrollTop;
  list.replaceChildren();
  for (const w of WEAPONS) {
    const mine = w.id === cur.id, theirs = w.id === other.id;
    const b = el('button', `w${mine ? ' on' : ''}${theirs ? ' other' : ''}`, `<img src="/img/guns/${esc(w.id)}.png" alt=""><b>${esc(w.name)}</b>${theirs ? `<em>${slot ? '주무기' : '보조'}</em>` : ''}`);
    b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(mine));
    b.title = theirs ? `${w.cls} (누르면 주무기·보조무기를 맞바꿈)` : w.cls;
    b.onclick = () => equip(slot, w.id);
    list.append(b);
  }
  list.scrollTop = top;
  const w = find(cur.id);
  $('pkImg').src = `/img/guns/${cur.id}.png`; $('pkCls').textContent = w.cls || ''; $('pkName').textContent = w.name || '';
  $('pkSkillHead').textContent = `스킬 · ${slot ? 'E' : 'Q'}`;
  const box = $('pkSkills'); box.replaceChildren();
  const sks = skillChoices(slot);
  if (!sks.length) box.append(el('p', 'skd', '이 무기는 아직 전용 스킬이 없습니다'));
  for (const s of sks) {
    const kind = s.type === 'active' ? `액티브${s.cd ? ` ${s.secondary && slot === 1 && s.secondary.cd ? s.secondary.cd : s.cd}초` : ''}` : '패시브';
    const b = el('button', `skc${s.id === cur.skill ? ' on' : ''}`, `<span class="skh"><b>${esc(s.name)}</b><small>${kind}</small></span><span class="skdesc">${esc(s.desc)}</span>`);
    b.type = 'button'; b.setAttribute('aria-pressed', String(s.id === cur.skill)); b.onclick = () => setSkill(slot, s.id);
    box.append(b);
  }
}
function close() { clearInterval(timer); timer = 0; go = null; $('pick').hidden = true; }
function finish() { const fn = go; close(); if (fn) fn(); }
function tick() { left -= 1; $('pkTime').textContent = clock(Math.max(0, left)); if (left <= 0) finish(); }

// 매칭·입장을 시작하는 모든 버튼은 이 함수를 거친다 (이미 열려 있으면 무시)
export function withPick(fn) {
  if (go) return;
  go = fn; slot = 0; left = SECONDS;
  const m = MODES[MODE_CFG.id];
  $('pkMode').textContent = m ? modeLabel(m) : '';
  const p = lobby.party, names = p && p.members.length > 1 ? p.members.map(x => x.name) : [lobby.me ? lobby.me.name : ''];
  $('pkTeam').textContent = names.filter(Boolean).join(' · ');
  $('pkTime').textContent = clock(left);
  $('pick').hidden = false; render();
  timer = setInterval(tick, 1000);
  $('pkGo').focus();
}
export const pickOpen = () => !!go;
onLoadoutChange(render);
for (const b of $('pick').querySelectorAll('.pkslots .kt')) b.onclick = () => { slot = Number(b.dataset.slot); render(); };
$('pkGo').onclick = finish;
$('pkCancel').onclick = close;
addEventListener('keydown', e => { if (go && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
