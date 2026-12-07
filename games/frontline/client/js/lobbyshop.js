// 로비의 상점 화면: 오늘의 상품(추천 1 + 목록) · 내 스킨 · 총에 입혀 보기 · 구매 · 장착.
//   "무기 도색" 탭은 무기를 골라 그 무기 전용 색을 산다 (항상 판다). 모양까지 바꾸는 신화 스킨은 "오늘의 상품" 맨 앞에 항상 있다.
//   값·진열·소유는 서버가 정한다 (shared/shop.js, server/lobby/accounts.js). 여기서는 보여 주고 요청만 한다.
import { WEAPONS } from '/shared/weapons.js';
import { SHOP_SKINS, RARITY, ownsSkin, paintsFor, MODEL_SKINS } from '/shared/shop.js';
import { lobby, net } from './state.js';
import { loadout, gunSkin, setGunSkin } from './loadout.js';
import { weaponArt, skinColors } from './lobbyart.js';
import { createGunView } from './lobbyview.js';
import { swatchOf } from './swatch.js';
import { renderStore, trialButton, canUse, onTrial, hoursLeft } from './lobbystore.js';
import { track } from './analytics.js';
import { $, esc } from './util.js';

let tab = 'today';        // today | paint | mine | store
let paintGunId = null;    // 도색 탭에서 보고 있는 무기 (없으면 주무기)
let picked = null;        // 크게 보고 있는 스킨 (없으면 오늘의 추천)
let armed = null;         // 한 번 누른 구매 단추 (한 번 더 누르면 산다)
let armTimer = null;
let view = null, view3d = true;

const gunOf = id => WEAPONS.find(w => w.id === id);
const primary = () => gunOf(loadout.wire[0].id);
// 미리보기·장착 대상: 도색은 그 무기, 나머지 스킨은 주무기
const targetOf = s => (s && s.weapon ? gunOf(s.weapon) : primary());
const owned = id => ownsSkin(lobby.me && lobby.me.owned, id);
const coins = () => (lobby.me ? lobby.me.coins : 0);
const num = n => Number(n || 0).toLocaleString('ko-KR');

function disarm() { armed = null; clearTimeout(armTimer); }

// 상품 하나의 단추: 구매(두 번 눌러 확정) · 코인 부족 · 장착
function actionButton(s, big) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = `buy${big ? ' big' : ''}`; b.dataset.skin = s.id;
  const key = `${big ? 'f' : 'c'}:${s.id}`;
  if (canUse(s.id) && !(big && !owned(s.id) && gunSkin.choice[targetOf(s).id] === s.id)) { // 체험 중이면 장착한 뒤에는 큰 단추가 구매로 돌아온다
    const w = targetOf(s), on = gunSkin.choice[w.id] === s.id;
    b.classList.add('equip'); b.disabled = on;
    b.textContent = `${on ? '장착 중' : big ? `${w.name}에 장착` : '장착'}${onTrial(s.id) && !owned(s.id) ? ` · 체험 ${hoursLeft(s.id)}시간` : ''}`;
    b.onclick = () => { picked = s.id; setGunSkin(w.id, s.id); };
  } else if (!s.price) {
    b.disabled = true; b.textContent = '특별 상품 전용';
  } else if (coins() < s.price) {
    b.classList.add('poor'); b.disabled = true; b.textContent = `◆ ${num(s.price)} · 코인 부족`;
  } else {
    b.textContent = armed === key ? '한 번 더 눌러 구매' : `◆ ${num(s.price)} 구매`;
    if (armed === key) b.classList.add('armed');
    b.onclick = () => {
      if (armed === key) { disarm(); net.send({ t: 'buy', id: s.id }); } else { disarm(); armed = key; picked = s.id; armTimer = setTimeout(() => { armed = null; renderShop(); }, 3000); }
      renderShop();
    };
  }
  return b;
}

function renderFeature(s, isFeatured) {
  const box = $('shopFeat');
  box.hidden = !s;
  if (!s) return;
  const w = targetOf(s), r = RARITY[s.rarity];
  $('featTag').textContent = isFeatured ? '오늘의 추천' : '미리보기';
  $('featName').textContent = s.name;
  $('featRar').textContent = r.name; $('featRar').style.color = r.color;
  $('featKind').textContent = s.weapon ? `${s.paint ? '무기 도색' : '전용 스킨'} · ${w.name} 전용` : `무기 스킨 · 모든 무기에 사용 · 지금 보는 총: ${w.name}`;
  $('shopStage').style.setProperty('--glow', `${s.colors.core}38`);
  let ok = false;
  if (view3d && !$('pgShop').hidden) {
    try { view = view || createGunView($('shopCanvas'), $('shopStage')); view.show(w.id, s.id); ok = true; } catch (e) { console.warn('상점 3D 미리보기를 쓸 수 없어 그림으로 대신합니다', e); view3d = false; }
  }
  $('shopArt').innerHTML = ok ? '' : weaponArt(w.id, skinColors(s.id));
  $('featBuy').replaceChildren(...[actionButton(s, true), trialButton(s)].filter(Boolean));
}

function renderLeft() {
  const sh = lobby.shop;
  if (!sh) { $('shopLeft').textContent = ''; return; }
  const ms = Math.max(0, sh.until - Date.now()), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60;
  $('shopLeft').textContent = `${h}시간 ${m}분 뒤 갱신`;
  $('shopLeft').title = '매일 오전 9시에 목록이 바뀝니다';
  const mine = lobby.me ? [...lobby.me.owned, ...Object.keys(lobby.trialEnds || {}).filter(onTrial)].filter(id => SHOP_SKINS.has(id)).length : 0;
  $('shopMine').textContent = `보유 ${mine}`;
}

// 도색 탭의 무기 고르기 줄
function renderGunPick(cur) {
  const box = $('shopGuns');
  box.hidden = tab !== 'paint';
  box.replaceChildren();
  if (box.hidden) return;
  for (const w of WEAPONS) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.gun = w.id; b.textContent = w.name; b.className = w.id === cur ? 'on' : '';
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(w.id === cur));
    b.onclick = () => { paintGunId = w.id; picked = null; disarm(); $('shopCards').scrollTop = 0; renderShop(); };
    box.append(b);
  }
}

// 지금 탭에 늘어놓을 상품과, 크게 보여 줄 것
function shelf(sh) {
  if (tab === 'paint') {
    const gun = paintGunId || primary().id, ids = paintsFor(gun).map(s => s.id);
    return { gun, ids, first: ids.includes(gunSkin.choice[gun]) ? gunSkin.choice[gun] : ids[0] };
  }
  if (tab === 'mine') { const ids = [...lobby.me.owned, ...Object.keys(lobby.trialEnds || {}).filter(onTrial)].filter(id => SHOP_SKINS.has(id)); return { ids, first: ids[0] || sh.featured }; }
  return { ids: [...MODEL_SKINS.map(s => s.id), ...sh.list], first: sh.featured }; // 모델 스킨은 항상 맨 앞
}

export function renderShop() {
  const sh = lobby.shop;
  for (const b of $('shopTabs').querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
  renderLeft();
  const store = tab === 'store';
  $('shopBody').hidden = store; $('storeBox').hidden = !store;
  if (store) { renderStore($('storeBox'), renderShop); return; }
  const list = $('shopCards'), top = list.scrollTop; list.replaceChildren();
  list.classList.toggle('many', tab === 'paint');
  if (!sh || !lobby.me) { $('shelfHead').textContent = ''; renderGunPick(null); renderFeature(null); list.innerHTML = '<p class="dim">상점 목록을 불러오는 중…</p>'; return; }
  const { gun, ids, first } = shelf(sh);
  renderGunPick(gun);
  $('shelfHead').textContent = `${tab === 'paint' ? `무기 도색 · ${gunOf(gun).name}` : tab === 'mine' ? '내 스킨' : '오늘의 상품'} · ${ids.length}`;
  const shown = SHOP_SKINS.get(picked) || SHOP_SKINS.get(first) || SHOP_SKINS.get(sh.featured);
  renderFeature(shown, tab === 'today' && shown.id === sh.featured);
  for (const id of ids) {
    const s = SHOP_SKINS.get(id);
    if (!s) continue;
    const r = RARITY[s.rarity], card = document.createElement('div');
    const kind = s.paint ? (tab === 'paint' ? '도색' : `${gunOf(s.weapon).name} 도색`) : s.weapon ? `${gunOf(s.weapon).name} 전용` : '무기 스킨';
    card.className = `scard r-${s.rarity}${shown && shown.id === id ? ' on' : ''}`; card.dataset.skin = id;
    const sw = swatchOf(s);
    card.innerHTML = `<button type="button" class="look" aria-label="${esc(s.name)} 미리보기"><i class="${sw.cls}" style="${sw.style}"></i></button><div><b>${esc(s.name)}</b><div class="sm"><span>${owned(id) ? '보유 중' : onTrial(id) ? '체험 중' : esc(kind)}</span><span style="color:${r.color}">${r.name}</span></div></div>`;
    card.querySelector('.look').onclick = () => { picked = id; disarm(); renderShop(); };
    card.append(actionButton(s, false));
    list.append(card);
  }
  if (!list.children.length) list.innerHTML = '<p class="dim">아직 산 스킨이 없습니다. 경기를 하면 코인을 받습니다.</p>';
  list.scrollTop = top;
}

// 상점 화면을 열 때: 목록이 지났으면 다시 받는다
export function openShop() {
  net.send({ t: 'shop' }); // 목록 · 상품 상태(관심·남은 광고)를 새로
  disarm(); renderShop();
}

for (const b of $('shopTabs').querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; picked = null; disarm(); if (tab === 'store') track('store_opened'); renderShop(); };
setInterval(() => { if ($('pgShop').hidden || !$('pgShop').offsetParent) return; if (lobby.shop && Date.now() >= lobby.shop.until) { picked = null; net.send({ t: 'shop' }); } renderLeft(); }, 15000);
