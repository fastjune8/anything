// 상점의 "특별 상품" 탭(유료 상품 · 보상 광고) · 광고로 스킨 체험 · 시험/H5 광고 창.
//   서버의 방식(lobby.store.mode): off = 출시 예정, test = 시험 광고, ads = H5 보상형 광고
//   값·지급·남은 횟수는 서버가 정한다 (server/lobby/billing.js). 여기서는 보여 주고 요청만 한다
import { PRODUCTS, ADS, KINDS, BADGES, REGIONS, trialable, won } from '/shared/store.js';
import { SHOP_SKINS, ownsSkin } from '/shared/shop.js';
import { WEAPONS } from '/shared/weapons.js';
import { lobby, net } from './state.js';
import { weaponArt, skinColors } from './lobbyart.js';
import { openSettings } from './menu/settingsmenu.js';
import { track } from './analytics.js';
import { loadAdSense, showRewardedAd } from './adManager.js';
import { lobbyNote } from './lobby/ui.js';
import { $, esc } from './util.js';

const test = () => lobby.store?.mode === 'test';
const live = () => lobby.store?.mode === 'live';
const open = () => test() || live(); // 상품 구매가 열려 있는가
const adAvailable = () => test() || lobby.store?.mode === 'ads';
const wanted = id => !!lobby.store?.interest.includes(id);
export const trialUntil = id => lobby.trialEnds?.[id] || 0;
export const onTrial = id => trialUntil(id) > Date.now();
// 지금 장착할 수 있는가: 가졌거나 광고로 체험 중
export const canUse = id => ownsSkin(lobby.me && lobby.me.owned, id) || onTrial(id);
export const hoursLeft = id => Math.max(1, Math.ceil((trialUntil(id) - Date.now()) / 3600000));

function button(text, onclick, cls = 'buy') {
  const b = document.createElement('button');
  b.type = 'button'; b.className = cls; b.textContent = text; b.disabled = !onclick;
  if (onclick) b.onclick = onclick;
  return b;
}
function interestButton(id, cls = 'buy') {
  if (wanted(id)) return button('관심 기록됨 ✓', null, cls);
  const b = button('관심 있어요', () => { track('store_interest', { product: id }); net.send({ t: 'want', id }); }, cls);
  b.dataset.want = id;
  return b;
}
function startAd(kind, skin) {
  track('ad_started', { kind, test: test() });
  net.send({ t: 'adstart', kind, ...(skin ? { skin } : {}) });
}

// 스킨 미리보기 아래의 "광고로 체험" 단추. 쓸 수 있는 스킨이면 없음
export function trialButton(s) {
  if (!lobby.store || !trialable(s.id) || canUse(s.id)) return null;
  const hours = ADS.trial.hours;
  if (!adAvailable()) {
    const b = button(wanted('ad_trial') ? '광고 체험 출시 예정 · 관심 기록됨 ✓' : `광고 ${hours}시간 체험 출시 예정 · 관심 있어요`, wanted('ad_trial') ? null : () => { track('store_interest', { product: 'ad_trial' }); net.send({ t: 'want', id: 'ad_trial' }); }, 'trial');
    b.dataset.want = 'ad_trial';
    return b;
  }
  const left = lobby.store.ads.trial;
  const b = button(left ? `광고 보고 ${hours}시간 체험 · ${left}번 남음` : '오늘의 체험 광고를 모두 봤습니다', left ? () => startAd('trial', s.id) : null, 'trial');
  b.dataset.trial = s.id;
  return b;
}

// ───── 특별 상품 탭 ─────
let armed = null, armTimer = null, redraw = () => {};
function buyButton(p) {
  const key = p.id;
  if (lobby.store.bought.includes(p.id) || p.skins?.every(id => ownsSkin(lobby.me.owned, id)) && !p.badge) return button('보유 중', null);
  if (p.soon || !open()) return interestButton(p.id);
  const link = lobby.me.link;
  if (!link?.login && !link?.google) return button('로그인하고 구매', () => openSettings('account'));
  if (live() && !lobby.store.region) return button('결제 지역을 먼저 고르세요', null);
  const b = button(live() ? `${won(p.price)} 구매` : armed === key ? '한 번 더 (시험 결제 · 돈 안 듦)' : `${won(p.price)} 시험 구매`, () => {
    clearTimeout(armTimer);
    if (live() || armed === key) { armed = null; track(live() ? 'checkout_open' : 'checkout_test', { product: p.id }); net.send({ t: 'order', id: p.id }); }
    else { armed = key; armTimer = setTimeout(() => { armed = null; redraw(); }, 3000); }
    redraw();
  });
  if (armed === key) b.classList.add('armed');
  b.dataset.order = p.id;
  return b;
}
function art(p) {
  const s = SHOP_SKINS.get(p.skins?.[0]);
  if (s) return `<span class="teaser skin" style="--glow:${s.colors.core}33">${weaponArt(s.weapon || 'ar', s.colors)}</span>`;
  const w = WEAPONS.find(x => x.id === p.weapon);
  return w ? `<span class="teaser">${weaponArt(w.id, skinColors('기본'))}</span>` : '<span class="teaser pass">PASS</span>';
}
function card(id, head, pic, name, desc, price, controls) {
  const c = document.createElement('div');
  c.className = 'pcard'; c.dataset.product = id;
  c.innerHTML = `<small>${esc(head)}</small><div class="look">${pic}</div><b>${esc(name)}</b><p>${esc(desc)}</p><span class="price">${esc(price)}</span>`;
  c.append(...controls.filter(Boolean));
  return c;
}

let sel = null; // 크게 보고 있는 상품
export function renderStore(box, rerender) {
  redraw = rerender;
  const top = box.scrollTop;
  box.replaceChildren();
  if (!lobby.store || !lobby.me) { box.innerHTML = '<p class="dim">상품 목록을 불러오는 중…</p>'; return; }
  const note = document.createElement('p');
  note.className = 'snote';
  note.textContent = live() ? '결제는 Paddle(판매 대행사)이 처리합니다. 가격은 결제창에서 고른 지역의 통화로 보입니다.' : test() ? '시험 방식 (개발 서버): 돈이 들지 않고 실제 광고도 나오지 않습니다.' : lobby.store.mode === 'ads' ? 'H5 보상형 광고가 연결되어 있습니다. 광고를 끝까지 시청하면 게임 내 보상을 받을 수 있습니다.' : '결제와 광고는 아직 열리지 않았습니다. 관심 있는 것을 눌러 주시면 먼저 준비합니다. 가격과 구성은 바뀔 수 있습니다.';
  note.append(Object.assign(document.createElement('a'), { href: '/privacy.html', target: '_blank', rel: 'noopener', textContent: '개인정보 안내' }));
  const region = document.createElement('label'); region.className = 'snote';
  const pick = document.createElement('select'); pick.dataset.region = '1';
  pick.append(Object.assign(document.createElement('option'), { value: '', textContent: '결제 지역 선택…' }), ...REGIONS.map(([c, n]) => Object.assign(document.createElement('option'), { value: c, textContent: n })));
  pick.value = lobby.store.region || '';
  pick.onchange = () => net.send({ t: 'region', code: pick.value });
  region.append('결제 지역 ', pick);
  const paid = document.createElement('div'); paid.className = 'pcards';
  for (const p of PRODUCTS.values()) {
    const skin = p.kind === 'skin' && !p.soon ? SHOP_SKINS.get(p.skins[0]) : null;
    const badge = p.badge ? ` + 칭호 '${BADGES[p.badge]}'` : '';
    paid.append(card(p.id, `${KINDS[p.kind]}${p.soon || !open() ? ' · 출시 예정' : ''}`, art(p), p.name, p.desc, `${won(p.price)}${badge}`, [buyButton(p), skin && trialButton(skin)]));
  }
  const ads = document.createElement('div'); ads.className = 'pcards ads';
  const { coins, trial } = ADS, left = lobby.store.ads;
  ads.append(card('ad_coins', test() ? '광고 보상' : '광고 보상 · 출시 예정', `<span class="teaser coin">◆ ${coins.amount}</span>`, '광고 보고 코인 받기', `원할 때만 봅니다 · 하루 ${coins.perDay}번`, `◆ ${coins.amount}`,
    [adAvailable() ? button(left.coins ? `광고 보기 (오늘 ${left.coins}번 남음)` : '오늘은 모두 받았습니다', left.coins ? () => startAd('coins') : null) : interestButton('ad_coins')]));
  ads.append(card('ad_trial', test() ? '광고 보상' : '광고 보상 · 출시 예정', `<span class="teaser coin">${trial.hours}h</span>`, '광고 보고 스킨 체험', `상점에서 스킨을 고르면 ${trial.hours}시간 써 볼 수 있습니다 · 하루 ${trial.perDay}번`, test() ? `오늘 ${left.trial}번 남음` : '무료',
    [adAvailable() ? null : interestButton('ad_trial')]));
  const h = t => Object.assign(document.createElement('h3'), { textContent: t });
  // 오늘의 상품과 같은 틀: 왼쪽에 고른 상품을 크게, 오른쪽에 상품 목록 (카드의 그림을 누르면 왼쪽에 크게 보인다)
  const cur = PRODUCTS.get(sel) || [...PRODUCTS.values()][0];
  for (const c of paid.children) {
    c.classList.toggle('on', c.dataset.product === cur.id);
    c.querySelector('.look').onclick = () => { sel = c.dataset.product; redraw(); };
  }
  const hero = document.createElement('div'); hero.className = 'feat sfeat';
  const badge = cur.badge ? ` + 칭호 '${BADGES[cur.badge]}'` : '';
  hero.innerHTML = `<small>${esc(KINDS[cur.kind])}${cur.soon || !open() ? ' · 출시 예정' : ''}</small><div class="fn"><b>${esc(cur.name)}</b></div><div class="shopstage">${art(cur)}</div><div class="fk">${esc(cur.desc)}</div><div class="fk price">${esc(won(cur.price))}${esc(badge)}</div>`;
  const side = document.createElement('div'); side.className = 'sside';
  side.append(note, ...(live() ? [region] : []), h('특별 상품'), paid, h('무료 보상'), ads);
  const grid = document.createElement('div'); grid.className = 'storegrid';
  grid.append(hero, side);
  box.append(grid);
  box.scrollTop = top;
}

// ───── 시험 광고 창 / H5 보상형 광고 ─────
let adTimer = null, adId = null;
export function closeAd() { clearInterval(adTimer); adId = null; $('adBox').hidden = true; }
export function showAd(m) {
  closeAd(); adId = m.id;
  if (lobby.store?.mode === 'ads') {
    const id = m.id;
    loadAdSense().then(loaded => {
      if (adId !== id) return;
      if (!loaded) {
        adId = null;
        lobbyNote('광고를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      let completed = false;
      const finish = () => {
        if (completed || adId !== id) return;
        completed = true; adId = null;
        net.send({ t: 'addone', id });
      };
      showRewardedAd({
        name: `frontier_${m.kind}`,
        onBeforeAd: () => { document.documentElement.dataset.adPlaying = 'true'; },
        onAfterAd: () => { delete document.documentElement.dataset.adPlaying; },
        onReward: finish,
        onDismissed: () => { if (!completed) { adId = null; lobbyNote('광고를 끝까지 시청해야 보상을 받을 수 있습니다.'); } },
        onBreakDone: () => { delete document.documentElement.dataset.adPlaying; },
        autoShow: true,
      });
    });
    return;
  }
  $('adBox').hidden = false;
  const done = performance.now() + m.seconds * 1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((done - performance.now()) / 1000));
    $('adCount').textContent = left ? `${left}초 남음` : '광고가 끝났습니다';
    $('adClaim').disabled = left > 0;
    if (!left) clearInterval(adTimer);
  };
  $('adWhat').textContent = m.kind === 'trial' ? `보상: ${SHOP_SKINS.get(m.skin)?.name} ${ADS.trial.hours}시간 체험` : `보상: ◆ ${ADS.coins.amount}`;
  tick(); adTimer = setInterval(tick, 250);
}
$('adClaim').onclick = () => { if (adId) net.send({ t: 'addone', id: adId }); closeAd(); };
$('adClose').onclick = closeAd;
