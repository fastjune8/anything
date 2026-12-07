// 로비의 배틀패스 화면: 시즌·단계·경험치, 단계별 무료/프리미엄 보상 받기, 프리미엄 해금.
//   진행과 지급은 서버가 정한다 (shared/pass.js, server/lobby/accounts.js). 여기서는 보여 주고 요청만 한다.
import { SEASON, TIERS, MAX_LEVEL, PREMIUM_PRICE, voucherSkins, passLevel, passBar, rewardState, readyCount, rewardName } from '/shared/pass.js';
import { SHOP_SKINS } from '/shared/shop.js';
import { lobby, net } from './state.js';
import { $ } from './util.js';
import { swatchOf } from './swatch.js';

let armed = false, armTimer = null;
const disarm = () => { armed = false; clearTimeout(armTimer); };
const num = n => Number(n || 0).toLocaleString('ko-KR');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const ICON = { coins: '#ffd24a', boost: '#6b79a3', voucher: '#ff5a4d' };
// 보상 칸의 그림: 스킨은 상점과 같은 견본(무늬까지), 나머지는 단색
function iconOf(r) {
  const i = el('i');
  if (r.type !== 'skin') { i.style.background = ICON[r.type]; return i; }
  const sw = swatchOf(SHOP_SKINS.get(r.id));
  i.className = sw.cls; i.style.cssText = sw.style;
  return i;
}
const ROWS = ['premium', 'free']; // 화면의 줄 순서: 위 = 프리미엄, 아래 = 무료
const LABEL = { ready: '수령', claimed: '받음', locked: '잠김', premium: '프리미엄' };

function tile(pass, level, track, ended) {
  const r = TIERS[level - 1][track];
  if (!r) return el('div', 'pt empty');
  const state = rewardState(pass, level, track);
  const box = el('div', `pt${state === 'ready' && !ended ? ' can' : ''}${state === 'claimed' ? ' got' : ''}`);
  box.dataset.level = level; box.dataset.track = track; box.title = rewardName(r);
  const b = el('button', state === 'ready' && !ended ? 'on' : '', ended && state !== 'claimed' ? '종료' : LABEL[state]);
  b.type = 'button'; b.disabled = state !== 'ready' || ended;
  b.onclick = () => { b.disabled = true; net.send({ t: 'claim', level, track }); };
  box.append(iconOf(r), el('b', '', rewardName(r)), b);
  return box;
}

// 신화 스킨 교환권: 있으면 패스 화면에 바꿀 스킨을 고르는 줄을 보인다 (교환은 서버가 확인한다)
function renderVoucher(n) {
  let box = $('passVoucher');
  if (!box) {
    box = el('div', 'pvoucher'); box.id = 'passVoucher';
    $('passHint').after(box);
  }
  box.hidden = !n;
  if (!n) return;
  const owned = new Set(lobby.me.owned || []), choices = voucherSkins().filter(k => !owned.has(k.id));
  const pick = el('select'); pick.setAttribute('aria-label', '교환할 신화 스킨');
  for (const k of choices) pick.append(Object.assign(el('option'), { value: k.id, textContent: k.name }));
  const go = el('button', 'btn pri', '교환'); go.type = 'button'; go.disabled = !choices.length;
  go.onclick = () => { go.disabled = true; net.send({ t: 'redeem', id: pick.value }); };
  box.replaceChildren(el('span', '', `신화 스킨 교환권 ${n}장`), choices.length ? pick : el('span', 'dim', '교환할 수 있는 스킨이 없습니다'), go);
}

// 마지막 단계 프리미엄 보상을 크게 보여 준다
function renderFeat() {
  const r = TIERS[MAX_LEVEL - 1].premium || TIERS[MAX_LEVEL - 1].free, box = $('passFeat');
  if (!r) { box.replaceChildren(); return; }
  const pic = el('div', 'pf-pic'); pic.append(iconOf(r));
  box.replaceChildren(el('small', '', `${MAX_LEVEL}단계 대표 보상`), pic, el('b', '', rewardName(r)), el('span', '', TIERS[MAX_LEVEL - 1].premium ? '프리미엄 패스 전용' : '무료 보상'));
}
export function renderPass() {
  const me = lobby.me;
  if (!me || !me.pass) return;
  const pass = me.pass, level = passLevel(pass.xp), [xp, need] = passBar(pass.xp);
  const ms = Math.max(0, lobby.passUntil - Date.now()), ended = ms <= 0, days = Math.ceil(ms / 86400000);
  $('passSeason').textContent = ended ? `${SEASON.name} · 종료됨` : `${SEASON.name} · 종료까지 D-${days}`;
  $('passLv').textContent = String(level); $('passMax').textContent = `/ ${MAX_LEVEL}`;
  $('passBar').style.width = `${xp / need * 100}%`;
  $('passXp').textContent = level >= MAX_LEVEL ? '마지막 단계 달성' : `${num(xp)} / ${num(need)} XP · 경기를 하면 쌓입니다`;
  const ready = ended ? 0 : readyCount(pass);
  $('pcSeason').textContent = ended ? `${SEASON.name} · 종료됨` : `${SEASON.name} · D-${days}`;
  $('pcReady').textContent = ready ? `받을 보상 ${ready}` : '';
  $('pcLv').textContent = String(level); $('pcMax').textContent = `/ ${MAX_LEVEL}`;
  $('pcBar').style.width = `${xp / need * 100}%`;
  $('passHint').textContent = [pass.boost > 0 ? `경험치 부스트 ${pass.boost}경기 남음` : '', ready ? `받을 보상 ${ready}개` : ''].filter(Boolean).join(' · ');

  renderVoucher(me.vouchers || 0);
  renderFeat();

  const all = $('passAll');
  all.disabled = !ready;
  all.textContent = ready ? `전체 수령 (${ready})` : '전체 수령';

  const prem = $('passPrem');
  prem.className = `buy prem${pass.premium ? ' have' : ''}${armed ? ' armed' : ''}`;
  const mode = lobby.store?.mode, cash = mode === 'test' || mode === 'live'; // 결제가 열리면 프리미엄은 현금 구매만 (코인 구매 없음)
  prem.disabled = pass.premium || ended || (cash ? false : me.coins < PREMIUM_PRICE);
  prem.textContent = pass.premium ? '프리미엄 이용 중' : ended ? '시즌 종료' : cash ? (mode === 'live' ? '프리미엄 구매' : '프리미엄 시험 구매 (돈 안 듦)') : armed ? '한 번 더 눌러 해금' : `프리미엄 해금 · ◆ ${num(PREMIUM_PRICE)}`;

  const grid = $('passGrid'), left = grid.scrollLeft;
  grid.replaceChildren(el('div'), el('div', 'rl pr', '프리미엄'), el('div', 'rl', '무료'));
  for (let l = 1; l <= MAX_LEVEL; l++) grid.append(el('div', `pl${l === level ? ' cur' : ''}`, `Lv ${l}`), ...ROWS.map(t => tile(pass, l, t, ended)));
  grid.scrollLeft = left;
}

// 화면을 열면 지금 단계가 가운데 오게
function showCurrent() {
  const grid = $('passGrid'), cur = grid.querySelector('.pl.cur');
  if (cur) grid.scrollLeft += cur.getBoundingClientRect().left - grid.getBoundingClientRect().left - grid.clientWidth / 2 + cur.clientWidth / 2;
}
export function openPass() { disarm(); renderPass(); showCurrent(); }
// 단계가 옆으로 길다: 보통 마우스 휠(위아래)로도 넘긴다
$('passGrid').addEventListener('wheel', e => {
  const grid = $('passGrid');
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || matchMedia('(max-width: 860px)').matches) return;
  grid.scrollLeft += e.deltaY; e.preventDefault();
}, { passive: false });

$('passAll').onclick = () => { $('passAll').disabled = true; net.send({ t: 'claimall' }); };

$('passPrem').onclick = () => {
  const cash = ['test', 'live'].includes(lobby.store?.mode);
  if (cash) { net.send({ t: 'order', id: 'pass_premium' }); return; } // 결제창(live) 또는 시험 지급(test)
  if (armed) { disarm(); net.send({ t: 'passbuy' }); } else { armed = true; armTimer = setTimeout(() => { armed = false; renderPass(); }, 3000); }
  renderPass();
};
