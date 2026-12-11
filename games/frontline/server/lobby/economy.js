// 코인 · 상점 · 배틀패스: 계정의 지갑을 바꾸는 규칙. 값과 보상은 서버의 목록에서만 읽는다 (브라우저가 보낸 가격은 없다)
import { PASS_ENDS } from '../config.js';
import { SEASON, voucherSkins, PREMIUM_PRICE, BOOST_RATE, TIERS, MAX_LEVEL, TOTAL_XP, newPass, migratePass, passLevel, rewardState, readyList } from '../../shared/pass.js';
import { randomInt } from 'node:crypto';
import { GACHA, rollGacha } from '../../shared/gacha.js';
import { START_COINS, SHOP_SKINS, shopDay, dailyOffer } from '../../shared/shop.js';
import { BANNERS, ownsBanner, DEFAULT_BANNER } from '../../shared/banners.js';
import { touch } from '../store/repo.js';
import { ownedForever } from './billing.js';

// 지갑이 없는 계정(새 계정, 상점이 생기기 전의 계정)에는 시작 코인을 준다
// 가진 배너 목록 (없던 계정에는 만든다)
export function bannersOf(a) { if (!Array.isArray(a.banners)) a.banners = []; return a.banners; }
export function ensureWallet(a) {
  bannersOf(a);
  if (Number.isInteger(a.coins) && Array.isArray(a.owned)) return;
  a.coins = START_COINS; a.owned = []; a.skins = {}; touch(a);
}

// ───── 상점 ─────
// 오늘 진열된 스킨과 무기 전용 스킨(도색·모델 스킨, 항상 판다)만 살 수 있다. 반환: null = 샀음, 아니면 못 산 이유
export function buySkin(a, id, now = Date.now()) {
  const item = typeof id === 'string' ? SHOP_SKINS.get(id) : null;
  const offer = dailyOffer(shopDay(now));
  if (!item || !item.price || (!item.weapon && offer.featured !== id && !offer.list.includes(id))) return 'not_offered';
  if (ownedForever(a).includes(id)) return 'owned';
  if (a.coins < item.price) return 'coins';
  a.coins -= item.price; a.owned.push(id); touch(a);
  return null;
}

// ───── 뽑기 (shared/gacha.js) ─────
const random = () => randomInt(2 ** 47) / 2 ** 47;
export const gachaOf = a => ({ epic: a.gacha?.epic || 0, legendary: a.gacha?.legendary || 0, fever: a.gacha?.fever || 0 });
// n = 1 | 10. 반환: { list: [{ tier, id?, dup?, refund?, coins?, inFever, fever }] } 또는 { fail }. 값·지급·환급을 한 번에 한다
export function pullGacha(a, n, rand = random) {
  if (n !== 1 && n !== 10) return { fail: 'bad' };
  const price = n === 10 ? GACHA.price10 : GACHA.price;
  if (a.coins < price) return { fail: 'coins' };
  a.coins -= price;
  const state = gachaOf(a), have = new Set(ownedForever(a)), list = [];
  for (let i = 0; i < n; i++) {
    const r = rollGacha(state, rand);
    if (r.coins) a.coins += r.coins;
    if (r.id) {
      r.dup = have.has(r.id);
      if (r.dup) a.coins += r.refund; else { have.add(r.id); a.owned.push(r.id); r.refund = 0; }
    }
    list.push(r);
  }
  a.gacha = state; touch(a);
  return { list };
}

// ───── 프로필 배너 (shared/banners.js) ─────
// 코인으로 산다 (값이 있는 배너는 항상 판다. 배틀패스 전용은 값이 없어 못 산다). 반환: null = 샀음, 아니면 못 산 이유
export function buyBanner(a, id) {
  const b = typeof id === 'string' ? BANNERS.get(id) : null;
  if (!b || !b.price) return 'not_offered';
  const have = bannersOf(a);
  if (have.includes(id)) return 'owned';
  if (a.coins < b.price) return 'coins';
  a.coins -= b.price; have.push(id); touch(a);
  return null;
}
// 배너를 단다. 가진 것만 (기본 배너는 누구나). 반환: null = 달았음, 아니면 이유
export function equipBanner(a, id) {
  if (typeof id !== 'string' || !ownsBanner(bannersOf(a), id)) return 'notowned';
  a.banner = id === DEFAULT_BANNER ? null : id; touch(a);
  return null;
}

// ───── 배틀패스 (shared/pass.js) ─────
const seasonEnds = PASS_ENDS || SEASON.ends;
// 이 계정의 이번 시즌 진행. 없거나 지난 시즌 것이면 새로 시작한다
export function passOf(a) {
  if (!a.pass || a.pass.season !== SEASON.id) { a.pass = newPass(); touch(a); }
  else if (migratePass(a.pass)) touch(a);
  return a.pass;
}
// 반환: null = 해금함, 아니면 못 한 이유
export function buyPremium(a, now = Date.now()) {
  const p = passOf(a);
  if (now >= seasonEnds) return 'ended';
  if (p.premium) return 'owned';
  if (a.coins < PREMIUM_PRICE) return 'coins';
  a.coins -= PREMIUM_PRICE; p.premium = true; touch(a);
  return null;
}
// 현금 구매(또는 시험 결제)로 프리미엄 해금. 이미 해금이면 그대로
export const passEnded = (now = Date.now()) => now >= seasonEnds;
export function grantPremium(a) { const p = passOf(a); if (!p.premium) { p.premium = true; touch(a); } }
export function claimReward(a, level, track, now = Date.now()) {
  const p = passOf(a);
  if (now >= seasonEnds) return 'ended';
  if (!Number.isInteger(level)) return 'none';
  const state = rewardState(p, level, track);
  if (state !== 'ready') return state;
  const r = TIERS[level - 1][track];
  if (r.type === 'coins') a.coins += r.amount;
  else if (r.type === 'boost') p.boost += r.matches;
  else if (r.type === 'voucher') a.vouchers = { ...a.vouchers, mythic: (a.vouchers?.mythic || 0) + 1 };
  else if (r.type === 'banner') { const have = bannersOf(a); if (!have.includes(r.id)) have.push(r.id); }
  else if (!a.owned.includes(r.id)) a.owned.push(r.id);
  p.claimed[track].push(level); touch(a);
  return null;
}
// 신화 스킨 교환권 한 장으로 신화 스킨 하나를 받는다. 반환: null = 받음, 아니면 못 받은 이유
export function redeemVoucher(a, id) {
  if (!(a.vouchers?.mythic > 0)) return 'novoucher';
  if (typeof id !== 'string' || !voucherSkins().some(k => k.id === id)) return 'unknown';
  if (ownedForever(a).includes(id)) return 'owned';
  a.vouchers = { ...a.vouchers, mythic: a.vouchers.mythic - 1 }; a.owned.push(id); touch(a);
  return null;
}
// 받을 수 있는 보상을 한 번에. 반환: { got: [{ level, track }] } 또는 { fail: 못 받은 이유 }
export function claimAllRewards(a, now = Date.now()) {
  if (now >= seasonEnds) return { fail: 'ended' };
  const got = readyList(passOf(a)).filter(r => claimReward(a, r.level, r.track, now) === null);
  return got.length ? { got } : { fail: 'none' };
}
// 경기 한 판의 패스 경험치. 부스트가 남아 있으면 더 주고 한 경기를 쓴다
export function addPassXp(a, xp, sec, now) {
  const p = passOf(a), before = passLevel(p.xp);
  if (now >= seasonEnds || !(sec >= 60) || before >= MAX_LEVEL) return { passXp: 0, passUps: 0, boosted: false };
  const boosted = p.boost > 0, gain = boosted ? Math.round(xp * (1 + BOOST_RATE)) : xp;
  if (boosted) p.boost--;
  p.xp = Math.min(p.xp + gain, TOTAL_XP);
  return { passXp: gain, passUps: passLevel(p.xp) - before, boosted };
}
export const passWire = a => { const p = passOf(a); return { ...p, claimed: { free: [...p.claimed.free], premium: [...p.claimed.premium] }, endsIn: Math.max(0, seasonEnds - Date.now()) }; };
