// 유료 상품 · 보상 광고 · 구매 의향. 상품 목록은 shared/store.js
//   - 산 것은 계정 본문이 아니라 구매 기록(orders)에서 계산한다 → 환불로 기록 상태를 바꾸면 저절로 회수되고, 지급과 기록이 어긋날 수 없다
//   - 실제 결제를 붙일 때: 결제사의 서버 알림을 검증한 뒤 completeOrder(계정, 상품, 결제사 이름, 결제 번호)를 부른다. 브라우저의 "결제했다"는 말은 믿지 않는다
//   - H5 광고 모드에서는 브라우저의 adViewed 콜백을 보상 완료 신호로 쓴다. 광고사 서버 검증을 추가할 때 finishAd 앞에 둔다.
import crypto from 'node:crypto';
import { MONETIZE_TEST, MONETIZE_ADS, AD_SECONDS, PADDLE } from '../config.js';
import { signCustom } from '../payments/paddle.js';
import { PRODUCTS, regionOk, ADS, AD_KINDS, interestable, trialable } from '../../shared/store.js';
import { shopDay } from '../../shared/shop.js';
import { addOrder, paidOrders, addInterest, interestsOf, isRegistered, touch } from '../store/repo.js';

// off = 닫힘 · ads = H5 보상 광고만 (상품 구매는 닫힘) · test = 돈 없이 지급 흐름만 (개발) · live = Paddle 실제 결제 (PADDLE_* 설정이 있을 때)
export const MODE = PADDLE ? 'live' : MONETIZE_TEST ? 'test' : MONETIZE_ADS ? 'ads' : 'off';
const adSeconds = AD_SECONDS || ADS.seconds;
const HOUR = 3600000;

// ───── 가진 것 ─────
export function entitlements(a) {
  const skins = new Set(), badges = new Set(), products = new Set();
  for (const { product, granted } of paidOrders(a.id)) {
    products.add(product);
    for (const id of granted.skins || []) skins.add(id);
    if (granted.badge) badges.add(granted.badge);
  }
  return { skins, badges, products };
}
export const ownedForever = a => [...new Set([...(a.owned || []), ...entitlements(a).skins])];
// 광고로 체험 중인 스킨 { id: 끝나는 시각 }
export const trialsOf = (a, now = Date.now()) => Object.fromEntries(Object.entries(a.trials || {}).filter(([id, until]) => until > now && trialable(id)));
// 지금 장착할 수 있는 스킨
export const usableSkins = (a, now = Date.now()) => [...new Set([...ownedForever(a), ...Object.keys(trialsOf(a, now))])];

// ───── 구매 ─────
export function completeOrder(a, product, provider, ref) {
  return addOrder(a.id, product.id, product.price, provider, ref, { skins: product.skins || [], badge: product.badge || null });
}
const priceOf = p => (PADDLE && p.paddle && p.paddle[PADDLE.env === 'production' ? 'live' : 'sandbox']) || '';
// 결제창에 필요한 값. 가격·상품은 서버의 목록에서만 나온다 (live 에서 purchase 가 통과한 뒤에 부른다)
export const checkoutOf = (a, p) => ({ env: PADDLE.env, token: PADDLE.token, priceId: priceOf(p), custom: signCustom(PADDLE.secret, a.id, p.id) });
// 반환: null = 지급함(live 는 살 수 있음), 아니면 못 산 이유
export function purchase(a, id) {
  const p = typeof id === 'string' ? PRODUCTS.get(id) : null;
  if (!p) return 'unknown';
  if (p.soon) return 'soon';
  if (MODE === 'off' || MODE === 'ads' || (MODE === 'live' && !priceOf(p))) return 'closed';
  if (MODE === 'live' && PADDLE.allow.length && !PADDLE.allow.includes(a.id)) return 'closed'; // 소프트 런치: 허용한 계정만
  if (!isRegistered(a.id)) return 'login'; // 손님 계정은 브라우저를 지우면 사라진다 → 산 것을 잃지 않게 로그인한 계정만
  const have = entitlements(a);
  if (!p.passPremium && (have.products.has(p.id) || ((p.skins || []).every(s => ownedForever(a).includes(s)) && (!p.badge || have.badges.has(p.badge))))) return 'owned';
  if (MODE === 'live') return null; // 실제 결제는 결제창 → 알림으로 지급한다 (checkoutOf)
  completeOrder(a, p, 'test', crypto.randomUUID());
  return null;
}
export function wantProduct(a, id) {
  if (typeof id !== 'string' || !interestable(id)) return false;
  addInterest(a.id, id);
  return true;
}

// ───── 보상 광고 ─────
function adCount(a, now) {
  const day = shopDay(now); // 상점과 같이 한국 시간 오전 9시에 새로
  if (a.ads?.day !== day) a.ads = { day, coins: 0, trial: 0 };
  return a.ads;
}
export const adsLeft = (a, now = Date.now()) => Object.fromEntries(AD_KINDS.map(k => [k, Math.max(0, ADS[k].perDay - adCount(a, now)[k])]));
function adBlocked(a, kind, skin, now) {
  if (!AD_KINDS.includes(kind)) return 'unknown';
  if (MODE === 'off') return 'closed';
  if (adsLeft(a, now)[kind] <= 0) return 'limit';
  if (kind === 'trial') {
    if (typeof skin !== 'string' || !trialable(skin)) return 'unknown';
    if (usableSkins(a, now).includes(skin)) return 'owned';
  }
  return null;
}
// 반환: { fail } 또는 { ad } — ad 는 이 접속에 하나만 두고, 끝났다는 알림이 오면 finishAd 에 넘긴다
export function startAd(a, kind, skin, now = Date.now()) {
  const fail = adBlocked(a, kind, skin, now);
  return fail ? { fail } : { ad: { id: crypto.randomUUID(), kind, skin: kind === 'trial' ? skin : null, at: now, seconds: MODE === 'test' ? adSeconds : 0 } };
}
export function finishAd(a, ad, now = Date.now()) {
  if (!ad) return { fail: 'unknown' };
  if (MODE === 'test' && now - ad.at < ad.seconds * 1000 - 500) return { fail: 'early' };
  const fail = adBlocked(a, ad.kind, ad.skin, now);
  if (fail) return { fail };
  adCount(a, now)[ad.kind]++;
  if (ad.kind === 'coins') a.coins += ADS.coins.amount;
  else a.trials = { ...trialsOf(a, now), [ad.skin]: now + ADS.trial.hours * HOUR };
  touch(a);
  return { reward: ad.kind === 'coins' ? { kind: 'coins', amount: ADS.coins.amount } : { kind: 'trial', skin: ad.skin, hours: ADS.trial.hours } };
}

export const setRegion = (a, code) => { if (!regionOk(code)) return false; a.region = code; touch(a); return true; };
export const storeState = (a, now = Date.now()) => ({ mode: MODE, region: a.region || null, interest: interestsOf(a.id), bought: [...entitlements(a).products], ads: adsLeft(a, now) });
