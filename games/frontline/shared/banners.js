// 프로필 배너 규칙. 서버와 클라이언트 공용. 목록은 content/banners.json
//  - 배너는 로비 파티 무대에서 내 자리(파티원에게도 보인다)를 꾸미는 장식이다. 판정·전투에 아무 영향이 없다
//  - 얻는 길은 셋: free(누구나) · price(상점에서 코인으로, 항상 판다) · season(그 시즌 배틀패스 보상 전용 — 값이 없고 진열하지 않는다)
//  - 그림은 데이터로 정한다(art): bg 위아래 색 + pattern 무늬 + ink 무늬 색 + glow 문양 색 + emblem 문양 + fx(반짝임·맥동, 선택).
//    그리는 법은 client/js/lobbybanner.js 와 css/banner.css
//  - 계정에는 가진 목록(banners)과 단 것(banner, 없으면 기본)만 저장한다. 다는 것은 서버가 가진 것인지 확인한다
import data from '../content/banners.json' with { type: 'json' };
import { RARITY } from './shop.js';

export const PATTERNS = ['stripes', 'chevrons', 'rings', 'grid', 'diamonds', 'rays', 'waves', 'dots', 'bars'];
export const FX = ['shimmer', 'pulse'];
// 문양 (viewBox 0 0 24 24, 속을 채운다. evenodd)
export const EMBLEMS = {
  star: 'M12 2l2.9 6.9 7.1.6-5.4 4.7 1.7 7.1L12 17.6 5.7 21.3l1.7-7.1L2 9.5l7.1-.6z',
  chevrons: 'M12 2l9 9-2.5 2.5L12 7l-6.5 6.5L3 11zM12 10l9 9-2.5 2.5L12 15l-6.5 6.5L3 19z',
  crosshair: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM11 0h2v6h-2zM11 18h2v6h-2zM0 11h6v2H0zM18 11h6v2h-6z',
  bolt: 'M13 2L4 14h6l-1 8 9-12h-6z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.2 5.6l1.4-1.4 2.8 2.8-1.4 1.4zM15.6 17l1.4-1.4 2.8 2.8-1.4 1.4zM17 8.4l-1.4-1.4 2.8-2.8 1.4 1.4zM8.4 17l-1.4-1.4-2.8 2.8 1.4 1.4z',
  diamond: 'M12 2l8 10-8 10-8-10z',
  shield: 'M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z',
  crown: 'M2 8l5 4 5-8 5 8 5-4-2 12H4z',
  flame: 'M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z',
  blade: 'M20 2l-9 9 2 2 9-9V2zM9 12l-4 4 3 3 4-4zM4 17l-2 2 3 3 2-2z',
  eye: 'M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  wave: 'M2 8q2.5-3 5 0t5 0 5 0 5 0v3q-2.5-3-5 0t-5 0-5 0-5 0zM2 15q2.5-3 5 0t5 0 5 0 5 0v3q-2.5-3-5 0t-5 0-5 0-5 0z',
};
export const FREE_BANNERS = data.banners.filter(b => b.free).map(b => b.id);
export const DEFAULT_BANNER = FREE_BANNERS[0]; // 아무것도 달지 않았을 때 (예전 계정)
export const BANNERS = new Map(data.banners.map(b => [b.id, b]));

{
  const errors = [], color = c => /^#[0-9a-f]{6}$/i.test(c);
  if (BANNERS.size !== data.banners.length) errors.push('배너 id 가 겹칩니다');
  if (FREE_BANNERS.length < 1) errors.push('free 배너가 하나는 있어야 합니다 (기본 배너)');
  for (const b of data.banners) {
    if (!/^bn_[a-z0-9_]+$/.test(b.id)) errors.push(`${b.id}: id 는 bn_ 로 시작하는 영문 소문자·숫자`);
    if (!b.name || !Object.hasOwn(RARITY, b.rarity)) errors.push(`${b.id}: name · rarity 확인`);
    const ways = [b.free === true, b.price !== undefined, b.season !== undefined].filter(Boolean).length;
    if (ways !== 1) errors.push(`${b.id}: free · price · season 중 하나만`);
    if (b.price !== undefined && (!Number.isInteger(b.price) || b.price <= 0)) errors.push(`${b.id}: price 는 양의 정수`);
    const a = b.art;
    if (!a || !Array.isArray(a.bg) || a.bg.length !== 2 || !a.bg.every(color) || !color(a.ink) || !color(a.glow)) errors.push(`${b.id}: art 의 bg(색 둘) · ink · glow 는 '#rrggbb'`);
    else if (!PATTERNS.includes(a.pattern) || (a.emblem && !Object.hasOwn(EMBLEMS, a.emblem)) || (a.fx && !FX.includes(a.fx))) errors.push(`${b.id}: pattern · emblem · fx 확인`);
  }
  if (errors.length) throw new Error('배너 데이터 오류 (content/banners.json):\n  ' + errors.join('\n  '));
}

export const bannerName = id => BANNERS.get(id)?.name ?? id;
export const ownsBanner = (owned, id) => FREE_BANNERS.includes(id) || (BANNERS.has(id) && Array.isArray(owned) && owned.includes(id));
// 단 배너: 모르거나 갖지 않은 것은 기본으로
export const equippedBanner = (owned, id) => (typeof id === 'string' && ownsBanner(owned, id) ? id : DEFAULT_BANNER);
// 상점에 늘어놓는 배너 (코인으로 사는 것): 싼 것부터
export const shopBanners = () => [...BANNERS.values()].filter(b => b.price).sort((x, y) => x.price - y.price);
