// 계정 (기획 13장). 처음 접속한 브라우저는 손님 계정을 받는다. 아이디·구글 연결은 server/auth/, 저장은 server/store/.
//   지갑·상점·배틀패스 = economy.js, 레벨·전적 = progress.js (아래에서 함께 내보낸다)
import crypto from 'node:crypto';
import { accountForToken, createAccount, issueToken, touch, loginOf, hasGoogle } from '../store/repo.js';
import { ensureWallet, passOf, passWire, bannersOf, gachaOf } from './economy.js';
import { equippedBanner } from '../../shared/banners.js';
import { newStats, xpToNext } from './progress.js';
import { unlocked } from '../../shared/titles.js';
import { entitlements, ownedForever, trialsOf } from './billing.js';
import { cleanText } from '../text.js';

export { getAccount, accountByTag as byTag, touch, close as closeAccounts } from '../store/repo.js';
export { buySkin, buyBanner, equipBanner, buyPremium, claimReward, claimAllRewards, redeemVoucher, passOf } from './economy.js';
export { addXp, matchXp, recordMatch, xpToNext } from './progress.js';

export const NAME_MAX = 14;
export const cleanName = n => cleanText(typeof n === 'string' ? n.replace(/#/g, '') : n, NAME_MAX);
const randomTag = () => String(1000 + crypto.randomInt(9000));

export const hasAccount = token => !!accountForToken(token);

// 토큰으로 찾고, 없으면 새 손님 계정. 반환: { account, token }
export function enter(token, name) {
  let account = accountForToken(token);
  if (!account) {
    account = createAccount({ name: cleanName(name), tag: randomTag(), xp: 0, level: 1, stats: newStats(), friends: [], requests: [], loadout: null, outfit: null });
    token = issueToken(account.id);
  }
  ensureWallet(account);
  passOf(account);
  return { account, token };
}

export function rename(a, name) { const n = cleanName(name); if (n) { a.name = n; touch(a); } return a.name; }

// 이 계정에 연결된 로그인 수단 (비밀번호 해시 같은 것은 절대 내보내지 않는다)
export const linkOf = a => ({ login: loginOf(a.id)?.login ?? null, google: hasGoogle(a.id) });
// 체험 중인 스킨 { id: 남은 ms }
const trialLeft = (a, now = Date.now()) => Object.fromEntries(Object.entries(trialsOf(a, now)).map(([id, until]) => [id, until - now]));
// 브라우저에 보내는 내 정보 (토큰은 hello 응답에만)
export const profile = a => ({ id: a.id, name: a.name, tag: a.tag, level: a.level, xp: a.xp, next: xpToNext(a.level), stats: a.stats, coins: a.coins, owned: ownedForever(a), trials: trialLeft(a), badge: [...entitlements(a).badges][0] || null, pass: passWire(a), banners: [...bannersOf(a)], banner: bannerOf(a), title: titleOf(a), vouchers: a.vouchers?.mythic || 0, gacha: gachaOf(a), link: linkOf(a) });
// 지금 단 배너 (가진 것이 아니면 기본)
export const bannerOf = a => equippedBanner(bannersOf(a), a.banner);
// 칭호: 업적을 채운 것만 단다. 빈 값이면 떼기
export const titleOf = a => (unlocked(a.title, a) ? a.title : null);
export function equipTitle(a, id) {
  if (id && !unlocked(id, a)) return 'locked';
  a.title = id || null; touch(a);
  return null;
}
export const publicCard = a => ({ id: a.id, name: a.name, tag: a.tag, level: a.level });
