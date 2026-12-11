// 상점 · 배틀패스 · 유료 상품 · 보상 광고 메시지 (규칙은 economy.js · billing.js)
import { shopDay, shopEndsIn, dailyOffer } from '../../shared/shop.js';
import { profile, buySkin, buyBanner, equipBanner, buyPremium, claimReward, claimAllRewards, redeemVoucher, passOf, equipTitle } from './accounts.js';
import { grantPremium, passEnded, pullGacha } from './economy.js';
import { send, note } from './sessions.js';
import { refreshParty } from './social.js';
import { purchase, wantProduct, startAd, finishAd, storeState, setRegion, checkoutOf, MODE } from './billing.js';
import { PRODUCTS } from '../../shared/store.js';

const BUY_FAIL = { not_offered: '오늘의 상점에 없는 상품입니다', owned: '이미 가진 스킨입니다', coins: '코인이 부족합니다' };
const BANNER_FAIL = { not_offered: '살 수 없는 배너입니다 (배틀패스 보상 전용일 수 있습니다)', owned: '이미 가진 배너입니다', coins: '코인이 부족합니다', notowned: '아직 갖지 않은 배너입니다' };
const PASS_FAIL = { ended: '시즌이 끝났습니다', owned: '이미 프리미엄입니다', coins: '코인이 부족합니다', cash: '배틀패스 프리미엄은 결제로만 살 수 있습니다', locked: '아직 그 단계에 이르지 못했습니다', premium: '프리미엄을 해금해야 받을 수 있습니다', claimed: '이미 받은 보상입니다', novoucher: '신화 스킨 교환권이 없습니다', unknown: '바꿀 수 없는 스킨입니다', none: '받을 보상이 없습니다' };

const sendShop = s => { const now = Date.now(); send(s, { t: 'shop', ...dailyOffer(shopDay(now)), endsIn: shopEndsIn(now) }); };
const sendProfile = s => send(s, { t: 'profile', me: profile(s.acc) });
const sendStore = s => send(s, { t: 'store', ...storeState(s.acc) });
const ORDER_FAIL = { unknown: '없는 상품입니다', soon: '아직 출시 전인 상품입니다', closed: '결제는 아직 준비 중입니다', login: '로그인한 계정만 살 수 있습니다 (설정 → 계정)', owned: '이미 가진 상품입니다', ended: '시즌이 끝나 살 수 없습니다' };
const AD_FAIL = { unknown: '광고를 처리하지 못했습니다', closed: '광고 보상은 아직 준비 중입니다', limit: '오늘 받을 수 있는 광고 보상을 모두 받았습니다', owned: '이미 쓸 수 있는 스킨입니다', early: '광고가 끝나기 전입니다' };

export const STORE = {
  shop(s) { sendShop(s); sendStore(s); },
  region(s, m) { setRegion(s.acc, m.code); sendStore(s); },
  want(s, m) { if (wantProduct(s.acc, m.id)) note(s, '관심 상품으로 기록했습니다. 알려 주셔서 고맙습니다'); sendStore(s); },
  order(s, m) {
    const p = PRODUCTS.get(m.id);
    const fail = p && p.passPremium && MODE !== 'off' && MODE !== 'ads' ? (passEnded() ? 'ended' : passOf(s.acc).premium ? 'owned' : purchase(s.acc, m.id)) : purchase(s.acc, m.id);
    if (fail) note(s, ORDER_FAIL[fail]);
    sendProfile(s); sendStore(s);
    if (fail) return;
    if (MODE === 'live') { send(s, { t: 'checkout', id: p.id, ...checkoutOf(s.acc, p) }); return; } // 결제창은 브라우저에서 열고, 지급은 결제사 알림이 온 뒤에 한다
    if (p.passPremium) { grantPremium(s.acc); sendProfile(s); }
    note(s, `${p.name} 지급 완료 (시험 결제 — 돈이 들지 않았습니다)`);
  },
  adstart(s, m) {
    const { ad, fail } = startAd(s.acc, m.kind, m.skin);
    if (fail) { note(s, AD_FAIL[fail]); sendStore(s); return; }
    s.ad = ad;
    send(s, { t: 'ad', id: ad.id, kind: ad.kind, skin: ad.skin, seconds: ad.seconds });
  },
  addone(s, m) {
    const ad = s.ad && s.ad.id === m.id ? s.ad : null;
    const { reward, fail } = finishAd(s.acc, ad);
    if (fail !== 'early') s.ad = null;
    if (fail) note(s, AD_FAIL[fail]);
    else { sendProfile(s); send(s, { t: 'adreward', ...reward }); }
    sendStore(s);
  },
  buy(s, m) {
    const fail = buySkin(s.acc, m.id);
    if (fail) { note(s, BUY_FAIL[fail]); sendShop(s); return; }
    sendProfile(s);
    send(s, { t: 'bought', id: m.id });
  },
  gacha(s, m) {
    const { list, fail } = pullGacha(s.acc, m.n);
    if (fail === 'coins') note(s, '코인이 부족합니다');
    sendProfile(s);
    if (list) send(s, { t: 'gachares', list });
  },
  // 프로필 배너 (shared/banners.js). 산 것은 바로 달아 준다
  bbuy(s, m) {
    const fail = buyBanner(s.acc, m.id);
    if (fail) { note(s, BANNER_FAIL[fail]); sendProfile(s); return; }
    equipBanner(s.acc, m.id);
    sendProfile(s); refreshParty(s.party);
    send(s, { t: 'bannerbought', id: m.id });
  },
  bequip(s, m) {
    const fail = equipBanner(s.acc, m.id);
    if (fail) note(s, BANNER_FAIL[fail]);
    sendProfile(s); refreshParty(s.party);
  },
  tequip(s, m) {
    if (equipTitle(s.acc, typeof m.id === 'string' ? m.id : null)) note(s, '아직 달 수 없는 칭호입니다');
    sendProfile(s); refreshParty(s.party);
  },
  // 배틀패스 (shared/pass.js). 결과는 항상 profile 로 알린다
  passbuy(s) {
    const fail = MODE === 'off' || MODE === 'ads' ? buyPremium(s.acc) : 'cash'; // 결제가 열리면 프리미엄은 현금 구매만 (코인 구매는 닫는다)
    if (fail) note(s, PASS_FAIL[fail]);
    sendProfile(s);
    if (!fail) note(s, '배틀패스 프리미엄을 해금했습니다');
  },
  claim(s, m) {
    const fail = claimReward(s.acc, m.level, m.track);
    if (fail) note(s, PASS_FAIL[fail]);
    sendProfile(s);
    if (!fail) send(s, { t: 'claimed', level: m.level, track: m.track });
  },
  redeem(s, m) {
    const fail = redeemVoucher(s.acc, m.id);
    if (fail) note(s, fail === 'owned' ? BUY_FAIL.owned : PASS_FAIL[fail]);
    sendProfile(s);
    if (!fail) note(s, '신화 스킨을 받았습니다');
  },
  claimall(s) {
    const { got, fail } = claimAllRewards(s.acc);
    if (fail) note(s, PASS_FAIL[fail]);
    sendProfile(s);
    if (got) send(s, { t: 'claimedall', list: got });
  },
};
