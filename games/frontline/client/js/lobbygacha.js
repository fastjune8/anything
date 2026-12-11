// 상점의 "스킨 뽑기" 탭 (빠칭코식 릴 3개). 값·확률·천장·피버는 shared/gacha.js, 결과는 서버가 정한다 — 여기서는 받은 결과를 릴로 보여 주고 요청만 한다
import { SHOP_SKINS, RARITY } from '/shared/shop.js';
import { GACHA, POOLS } from '/shared/gacha.js';
import { WEAPONS } from '/shared/weapons.js';
import { lobby, net } from './state.js';
import { swatchOf } from './swatch.js';
import { el } from './menu/dom.js';

const num = n => Number(n || 0).toLocaleString('ko-KR');
const TIER = Object.fromEntries(GACHA.tiers.map(t => [t.id, t]));
const SYMBOLS = GACHA.tiers.filter(t => t.id !== 'miss').map(t => t.id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const nameOf = s => (s.paint ? `${WEAPONS.find(w => w.id === s.weapon).name} · ${s.name}` : s.name);
const any = () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];

let waiting = false;      // 응답을 기다리는 중
let spinning = false;     // 릴이 도는 중
let skip = false;         // 남은 연출 건너뛰기
let showList = false;     // 확률표의 스킨 목록 펼침
let timer = null;
let host = null;

// 기계는 한 번만 만든다: 상점이 다시 그려져도 돌던 릴이 끊기지 않게
const reels = [0, 1, 2].map(() => el('span', { class: 'reel' }));
const msg = el('p', { class: 'gmsg', 'aria-live': 'assertive', text: '같은 그림 3개를 맞추세요' });
const feverTag = el('b', { class: 'gfever', text: '' });
const machine = el('div', { class: 'gmachine', onclick: () => { if (spinning) skip = true; } },
  feverTag, el('div', { class: 'greels' }, ...reels), msg);
const toOdds = el('button', { type: 'button', class: 'glist', text: '확률 보기 ▾', onclick: () => foot.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }) });
const buttons = el('div', { class: 'gbtns' }), pityText = el('p', { class: 'gpity' });
const results = el('div', { class: 'gresult' }), foot = el('div', { class: 'gfoot' });
const head = el('div', { class: 'ghead' }, el('h3', { text: '스킨 뽑기' }), el('p', { text: '게임에서 번 코인으로만 돌립니다. ★ 표시 스킨은 뽑기에서만 나옵니다' }));

const show = (reel, tier) => { reel.textContent = TIER[tier].symbol; reel.dataset.t = tier; };
reels.forEach((r, i) => show(r, SYMBOLS[(i * 2) % SYMBOLS.length]));

// 릴이 멈출 그림. 당첨은 셋이 같다. 꽝은 아무 그림이나 뽑되 셋이 같지만 않게 (아깝게 보이도록 꾸미지 않는다)
function faces(r) {
  if (r.tier !== 'miss') return [r.tier, r.tier, r.tier];
  const f = [any(), any(), any()];
  while (f[0] === f[1] && f[1] === f[2]) f[2] = any();
  return f;
}
const wait = ms => new Promise(done => setTimeout(done, ms));
async function spinOne(r, fast) {
  const f = faces(r), reach = f[0] === f[1];
  machine.classList.remove('win', 'big', 'reach');
  machine.classList.toggle('fever', r.inFever);
  const stops = fast ? [220, 340, reach ? 760 : 460] : [650, 1050, reach ? 2200 : 1450];
  const start = performance.now(), done = [false, false, false];
  while (!done[2] && !skip && !calm.matches) {
    const t = performance.now() - start;
    reels.forEach((reel, i) => {
      if (done[i]) return;
      if (t >= stops[i]) { done[i] = true; show(reel, f[i]); reel.classList.remove('roll'); if (i === 1 && reach) { machine.classList.add('reach'); msg.textContent = '리치!'; } } else { show(reel, any()); reel.classList.add('roll'); }
    });
    await wait(70);
  }
  reels.forEach((reel, i) => { reel.classList.remove('roll'); show(reel, f[i]); });
  machine.classList.remove('reach');
}
function tell(r) {
  const s = r.id && SHOP_SKINS.get(r.id);
  msg.textContent = r.tier === 'miss' ? '꽝' : r.tier === 'coin' ? `◆ ${num(r.coins)} 당첨!` : r.dup ? `${nameOf(s)} · 중복 ◆ ${num(r.refund)} 환급` : `${nameOf(s)} 획득!`;
  if (r.tier !== 'miss') machine.classList.add('win');
  if (['epic', 'legendary', 'mythic'].includes(r.tier)) machine.classList.add('big');
  feverTag.textContent = r.fever ? `FEVER · 꽝 없이 ${r.fever}번` : '';
  if (s) results.prepend(card(r));
}
async function play(list) {
  spinning = true; skip = false; results.replaceChildren(); repaint();
  const fast = list.length > 1;
  for (const r of list) {
    msg.textContent = '…';
    await spinOne(r, fast);
    tell(r);
    if (!skip && !calm.matches && r !== list[list.length - 1]) await wait(r.tier === 'miss' ? 180 : 650);
  }
  if (list.length > 1) {
    const skins = list.filter(r => r.id).length, miss = list.filter(r => r.tier === 'miss').length, coins = list.reduce((n, r) => n + (r.coins || 0) + (r.refund || 0), 0);
    msg.textContent = `${list.length}번 결과 — 스킨 ${skins} · 꽝 ${miss}${coins ? ` · ◆ ${num(coins)} 돌려받음` : ''}`;
  }
  machine.classList.toggle('fever', list[list.length - 1].fever > 0);
  spinning = false; repaint();
}

export function gachaResult(list) { waiting = false; clearTimeout(timer); play(list); }

function card(r) {
  const s = SHOP_SKINS.get(r.id), rar = RARITY[s.rarity], sw = swatchOf(s);
  return el('div', { class: `gcard pop r-${s.rarity}`, 'data-skin': r.id },
    el('i', { class: sw.cls, style: sw.style }),
    el('b', { text: nameOf(s) }),
    el('span', { text: s.paint ? '도색' : rar.name, style: `color:${rar.color}` }),
    el('small', { class: r.dup ? 'dup' : 'new', text: r.dup ? `중복 · ◆ ${num(r.refund)} 환급` : 'NEW' }));
}

function pullButton(n, price) {
  const coins = lobby.me.coins, poor = coins < price;
  return el('button', {
    type: 'button', class: `buy big${poor ? ' poor' : ''}`, 'data-pull': n, disabled: poor || waiting || spinning,
    text: `${n === 1 ? '돌리기' : `${n}연속`} · ◆ ${num(price)}${poor ? ' · 코인 부족' : ''}`,
    onclick: () => {
      waiting = true; net.send({ t: 'gacha', n });
      timer = setTimeout(() => { waiting = false; repaint(); }, 5000); // 답이 없으면 다시 누를 수 있게
      repaint();
    },
  });
}

function odds(owned) {
  return el('div', { class: 'godds' }, ...GACHA.tiers.map(t => {
    const ids = POOLS.get(t.id), have = ids.filter(id => owned.has(id)).length;
    const note = t.id === 'miss' ? '' : t.id === 'coin' ? `◆ ${num(t.coins)} 지급` : `보유 ${have}/${ids.length} · 중복 환급 ◆ ${num(t.refund)}`;
    return el('div', {},
      el('p', {}, el('b', { text: `${t.symbol} ${t.name}` }), el('span', { text: `${t.rate}%` }), el('small', { text: note })),
      showList && ids.length > 0 && el('p', { class: 'gnames', text: (t.id === 'paint' ? [...new Set(ids.map(id => SHOP_SKINS.get(id).name))].map(n => `${n}(무기별)`) : ids.map(id => `${SHOP_SKINS.get(id).name}${SHOP_SKINS.get(id).gacha ? ' ★' : ''}`)).join(', ') }));
  }));
}

// 코인·확률표 갱신. 릴이 도는 동안에는 결과가 미리 보이지 않게 단추만 잠근다
function repaint() {
  const me = lobby.me;
  if (!me) return;
  buttons.replaceChildren(pullButton(1, GACHA.price), pullButton(10, GACHA.price10));
  if (spinning) { pityText.textContent = '화면을 누르면 건너뜁니다'; return; }
  const state = me.gacha || { epic: 0, legendary: 0, fever: 0 };
  feverTag.textContent = state.fever ? `FEVER · 꽝 없이 ${state.fever}번` : '';
  machine.classList.toggle('fever', state.fever > 0);
  pityText.textContent = `영웅 이상 확정까지 ${GACHA.pity.epic - state.epic}번 · 전설 이상 확정까지 ${GACHA.pity.legendary - state.legendary}번`;
  foot.replaceChildren(
    el('h4', { text: '확률' }), odds(new Set(me.owned)),
    el('small', { text: `같은 등급 안에서는 모두 같은 확률입니다. 영웅 이상이 나오면 다음 ${GACHA.fever}번은 FEVER(꽝·코인 없이 스킨 확정)입니다. ${GACHA.pity.epic}번째까지 영웅 이상이, ${GACHA.pity.legendary}번째까지 전설 이상이 없으면 확정되므로 실제 획득률은 표보다 높습니다.` }),
    el('button', { type: 'button', class: 'glist', text: showList ? '스킨 목록 접기' : '스킨 목록 보기', onclick: () => { showList = !showList; repaint(); } }));
}

export function renderGacha(box) {
  if (host !== box) { host = box; box.replaceChildren(el('div', { class: 'gstage' }, head, machine, buttons, pityText, results, toOdds), foot); }
  repaint();
}
