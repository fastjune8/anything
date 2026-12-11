// 유료 상품 · 보상 광고의 목록과 규칙. 서버와 클라이언트 공용. 상품·값은 content/store.json
//  - 유료 재화는 두지 않는다: 상품은 원화로 직접 판다. 코인은 지금처럼 경기(와 보상 광고)로만 얻는다
//  - soon = 아직 팔지 않는 상품 (관심만 받는다)
//  - 결제·광고를 실제로 할 수 있는지는 서버가 정한다 (server/lobby/billing.js). 여기 값은 보여 주기와 지급 내용
import data from '../content/store.json' with { type: 'json' };
import { SHOP_SKINS } from './shop.js';

export const KINDS = { bundle: '묶음', skin: '전용 스킨', pass: '시즌 패스' };
export const BADGES = { pioneer: '개척자' };
export const PRODUCTS = new Map(data.products.map(p => [p.id, p]));
export const ADS = data.ads;
export const AD_KINDS = ['coins', 'trial'];
// '관심 있어요' 를 받을 수 있는 것: 상품 + 보상 광고
export const interestable = id => PRODUCTS.has(id) || AD_KINDS.some(k => id === `ad_${k}`);
// 광고로 잠깐 써 볼 수 있는 스킨 (배틀패스 보상 전용은 제외)
export const trialable = id => SHOP_SKINS.has(id) && !SHOP_SKINS.get(id).season && !SHOP_SKINS.get(id).tribute && !SHOP_SKINS.get(id).gacha;
// 결제사의 가격 ID → 상품 (환경별). 알림의 가격 ID 로 무엇을 샀는지 정한다 — 브라우저가 보낸 값은 믿지 않는다
export const productByPrice = (env, priceId) => (priceId ? [...PRODUCTS.values()].find(p => p.paddle && p.paddle[env === 'production' ? 'live' : 'sandbox'] === priceId) || null : null);
// 결제 지역: 사용자가 고른다 (접속 위치 추정 아님). 나라에 따라 결제사가 통화·세금을 정해 보여 준다
export const REGIONS = [['KR', '대한민국'], ['US', 'United States'], ['JP', '日本'], ['GB', 'United Kingdom'], ['DE', 'Deutschland'], ['FR', 'France'], ['CA', 'Canada'], ['AU', 'Australia'], ['SG', 'Singapore'], ['BR', 'Brasil']];
export const regionOk = c => REGIONS.some(r => r[0] === c);
export const won = n => `${Number(n).toLocaleString('ko-KR')}원`;

{
  const errors = [], int = v => Number.isInteger(v) && v > 0;
  if (PRODUCTS.size !== data.products.length) errors.push('상품 id 가 겹칩니다');
  for (const p of data.products) {
    if (!/^[a-z0-9_]+$/.test(p.id) || p.id.startsWith('ad_')) errors.push(`${p.id}: id 는 영문 소문자·숫자 (ad_ 로 시작하지 않는다)`);
    if (!p.name || !p.desc || !Object.hasOwn(KINDS, p.kind) || !int(p.price)) errors.push(`${p.id}: name · desc · kind · price 확인`);
    if (!p.soon && !p.passPremium && !(p.skins?.length && p.skins.every(id => SHOP_SKINS.has(id)))) errors.push(`${p.id}: 파는 상품은 있는 스킨이 필요합니다`);
    if (p.badge && !Object.hasOwn(BADGES, p.badge)) errors.push(`${p.id}: 모르는 badge`);
  }
  if (!int(ADS.seconds) || !int(ADS.coins.amount) || !int(ADS.coins.perDay) || !int(ADS.trial.hours) || !int(ADS.trial.perDay)) errors.push('ads 의 값은 양의 정수');
  if (errors.length) throw new Error('스토어 데이터 오류 (content/store.json):\n  ' + errors.join('\n  '));
}
