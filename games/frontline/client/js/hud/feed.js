// 킬피드와 알림 줄 (오른쪽 위)
import { WEAPONS } from '/shared/weapons.js';
import { $, esc } from '../util.js';
import { nameOf, sideOf, gunImage } from './common.js';

const HOW_ICON = { head: '◎', normal: '✕', fall: '⤓', melee: '⚔', blast: '✸', bleed: '♦', burn: '♨', env: '☢' };
const HOW_NAME = { head: '헤드샷', normal: '처치', fall: '낙사', melee: '근접', blast: '폭발', bleed: '출혈', burn: '화상', env: '환경' };
const feedEl = $('feed');
export function killFeed(k, v, wi, how, assists = []) {
  const row = document.createElement('div'); row.className = 'kf';
  const w = WEAPONS[wi];
  // 어시스트: 처치자 옆에 이름 둘까지, 더 있으면 수로. 내가 도왔으면 항상 내 이름이 보이게 앞에 둔다
  const helpers = [...assists].sort((a, b) => (sideOf(b) === 'me') - (sideOf(a) === 'me'));
  const assist = k >= 0 && helpers.length ? `<span class="as" title="어시스트">+ ${helpers.slice(0, 2).map(id => `<span class="${sideOf(id)}">${esc(nameOf(id))}</span>`).join(', ')}${helpers.length > 2 ? ` 외 ${helpers.length - 2}` : ''}</span>` : '';
  const killer = k >= 0 ? `<span class="${sideOf(k)}">${esc(nameOf(k))}</span>${assist}` : '';
  row.innerHTML = `${killer}${w && k >= 0 ? `<img class="wi" src="${gunImage(w.id)}" alt="${esc(w.name)}" title="${esc(w.name)}">` : ''}<b class="how ${how}" title="${HOW_NAME[how] || ''}">${HOW_ICON[how] || '✕'}</b><span class="${sideOf(v)}">${esc(nameOf(v))}</span>`;
  feedEl.prepend(row);
  while (feedEl.children.length > 5) feedEl.lastChild.remove();
  setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 400); }, 6000);
}
export function feedNote(html) {
  const row = document.createElement('div'); row.className = 'kf note'; row.innerHTML = html;
  feedEl.prepend(row); setTimeout(() => row.remove(), 4000);
}

