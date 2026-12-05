// 상점 · 배틀패스 메시지 (규칙은 economy.js)
import { shopDay, shopEndsIn, dailyOffer } from '../../shared/shop.js';
import { profile, buySkin, buyPremium, claimReward, claimAllRewards } from './accounts.js';
import { send, note } from './sessions.js';

const BUY_FAIL = { not_offered: '오늘의 상점에 없는 상품입니다', owned: '이미 가진 스킨입니다', coins: '코인이 부족합니다' };
const PASS_FAIL = { ended: '시즌이 끝났습니다', owned: '이미 프리미엄입니다', coins: '코인이 부족합니다', locked: '아직 그 단계에 이르지 못했습니다', premium: '프리미엄을 해금해야 받을 수 있습니다', claimed: '이미 받은 보상입니다', none: '받을 보상이 없습니다' };

const sendShop = s => { const now = Date.now(); send(s, { t: 'shop', ...dailyOffer(shopDay(now)), endsIn: shopEndsIn(now) }); };
const sendProfile = s => send(s, { t: 'profile', me: profile(s.acc) });

export const STORE = {
  shop(s) { sendShop(s); },
  buy(s, m) {
    const fail = buySkin(s.acc, m.id);
    if (fail) { note(s, BUY_FAIL[fail]); sendShop(s); return; }
    sendProfile(s);
    send(s, { t: 'bought', id: m.id });
  },
  // 배틀패스 (shared/pass.js). 결과는 항상 profile 로 알린다
  passbuy(s) {
    const fail = buyPremium(s.acc);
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
  claimall(s) {
    const { got, fail } = claimAllRewards(s.acc);
    if (fail) note(s, PASS_FAIL[fail]);
    sendProfile(s);
    if (got) send(s, { t: 'claimedall', list: got });
  },
};
