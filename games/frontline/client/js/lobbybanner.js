// 프로필 배너: 그림 그리기 · 상점의 배너 탭 (사기·달기).
//   배너가 무엇인지(목록·값·얻는 길)는 shared/banners.js, 얻고 다는 것의 판정은 서버(server/lobby/economy.js)가 한다. 여기서는 보여 주고 요청만 한다.
import { BANNERS, EMBLEMS, FREE_BANNERS, ownsBanner, shopBanners, equippedBanner } from '/shared/banners.js';
import { RARITY } from '/shared/shop.js';
import { TIERS, MAX_LEVEL } from '/shared/pass.js';
import { lobby, net } from './state.js';
import { esc } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const num = n => Number(n || 0).toLocaleString('ko-KR');
let armed = null, armTimer = null;
const disarm = () => { armed = null; clearTimeout(armTimer); };

// 배너 한 장의 그림. extra = 덧붙일 클래스 (pennant 등)
export function bannerEl(id, extra = '') {
  const b = BANNERS.get(id) || BANNERS.get(FREE_BANNERS[0]), a = b.art, d = document.createElement('div');
  d.className = `bn bn-${a.pattern}${a.fx ? ` fx-${a.fx}` : ''}${extra ? ` ${extra}` : ''}`;
  d.dataset.banner = b.id;
  d.style.cssText = `--b1:${a.bg[0]};--b2:${a.bg[1]};--ink:${a.ink};--glow:${a.glow}`;
  if (a.emblem) {
    const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'em'); svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', EMBLEMS[a.emblem]); svg.append(path); d.append(svg);
  }
  return d;
}

// 이 배너를 배틀패스 어디서 주는가 → '배틀패스 Lv 10 · 무료'
function passSource(id) {
  for (let l = 1; l <= MAX_LEVEL; l++) for (const track of ['free', 'premium']) if (TIERS[l - 1][track]?.type === 'banner' && TIERS[l - 1][track].id === id) return `배틀패스 Lv ${l} · ${track === 'free' ? '무료' : '프리미엄'}`;
  return '배틀패스 보상';
}

function button(b, owned, cur) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'buy'; btn.dataset.banner = b.id;
  const coins = lobby.me ? lobby.me.coins : 0;
  if (owned) {
    const on = cur === b.id;
    btn.classList.add('equip'); btn.disabled = on; btn.textContent = on ? '장착 중' : '장착';
    btn.onclick = () => { btn.disabled = true; net.send({ t: 'bequip', id: b.id }); };
  } else if (!b.price) {
    btn.disabled = true; btn.textContent = passSource(b.id);
  } else if (coins < b.price) {
    btn.classList.add('poor'); btn.disabled = true; btn.textContent = `◆ ${num(b.price)} · 코인 부족`;
  } else {
    btn.textContent = armed === b.id ? '한 번 더 눌러 구매' : `◆ ${num(b.price)} 구매`;
    if (armed === b.id) btn.classList.add('armed');
    btn.onclick = () => {
      if (armed === b.id) { disarm(); btn.disabled = true; net.send({ t: 'bbuy', id: b.id }); return; }
      disarm(); armed = b.id; armTimer = setTimeout(() => { armed = null; renderCurrent(); }, 3000); renderCurrent();
    };
  }
  return btn;
}

let boxNow = null;
const renderCurrent = () => { if (boxNow) renderBannerShop(boxNow); };
// 상점의 배너 탭: 기본 · 코인으로 사는 것(싼 순) · 배틀패스 전용
export function renderBannerShop(box) {
  boxNow = box;
  if (!lobby.me) { box.innerHTML = '<p class="dim">불러오는 중…</p>'; return; }
  const have = lobby.me.banners || [], cur = equippedBanner(have, lobby.me.banner);
  const head = document.createElement('div'); head.className = 'shelfhead';
  head.textContent = `프로필 배너 · 내 파티 자리에 걸립니다 · 가진 ${new Set([...FREE_BANNERS, ...have]).size} / ${BANNERS.size}`;
  const grid = document.createElement('div'); grid.className = 'bngrid';
  const season = [...BANNERS.values()].filter(b => b.season);
  for (const b of [...[...BANNERS.values()].filter(x => x.free), ...shopBanners(), ...season]) {
    const owned = ownsBanner(have, b.id), r = RARITY[b.rarity], card = document.createElement('div');
    card.className = `bncard${cur === b.id ? ' on' : ''}`;
    const label = document.createElement('div'); label.innerHTML = `<b>${esc(b.name)}</b>`;
    const sm = document.createElement('div'); sm.className = 'sm'; sm.innerHTML = `<span style="color:${r.color}">${r.name}</span><span>${owned ? '보유 중' : b.season ? '패스 전용' : ''}</span>`;
    card.title = b.desc || b.name;
    card.append(bannerEl(b.id, 'pennant'), label, sm, button(b, owned, cur));
    grid.append(card);
  }
  box.replaceChildren(head, grid);
}
export const resetBannerShop = disarm;
