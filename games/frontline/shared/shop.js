// 상점 규칙. 서버와 클라이언트 공용. 상품·값은 content/shop.json
//  - 코인은 경기로만 번다 (현금 결제 없음). 지금 파는 것은 총기 스킨(색 칸별 색)뿐 — 판정·이동에 아무 영향이 없다
//  - 산 스킨은 계정 것: 어느 무기에나 입힐 수 있다. freeSkins(색은 client/js/modelrules.js SKINS)는 누구나 쓴다
//  - season 이 붙은 스킨은 배틀패스 보상 전용 (shared/pass.js): 값이 없고 상점에 진열하지 않는다
//  - 진열: 날짜로 정해지는 "오늘의 추천" 1개 + 목록. 매일 한국 시간 오전 9시(= UTC 0시)에 바뀐다
import data from '../content/shop.json' with { type: 'json' };

export const RARITY = { rare: { name: '희귀', color: '#8fb8ff' }, epic: { name: '영웅', color: '#d4adff' }, legendary: { name: '전설', color: '#ffd24a' } };
export const START_COINS = data.startCoins;
export const FREE_SKINS = data.freeSkins;
export const DEFAULT_SKIN = data.freeSkins[0]; // 모델 원래 색
export const SHOP_SKINS = new Map(data.skins.map(s => [s.id, s]));

{
  const errors = [];
  if (!Number.isInteger(START_COINS) || START_COINS < 0) errors.push('startCoins 는 0 이상의 정수');
  if (SHOP_SKINS.size !== data.skins.length) errors.push('스킨 id 가 겹칩니다');
  for (const s of data.skins) {
    if (!/^[a-z0-9_]+$/.test(s.id) || FREE_SKINS.includes(s.id)) errors.push(`${s.id}: id 는 영문 소문자·숫자`);
    if (!s.name || !Object.hasOwn(RARITY, s.rarity) || (!s.season && (!Number.isInteger(s.price) || s.price <= 0))) errors.push(`${s.id}: name · rarity · price 확인`);
    if (!s.colors || Object.values(s.colors).some(c => !/^#[0-9a-f]{6}$/i.test(c))) errors.push(`${s.id}: colors 는 '#rrggbb'`);
  }
  if (errors.length) throw new Error('상점 데이터 오류 (content/shop.json):\n  ' + errors.join('\n  '));
}

export const skinName = key => (SHOP_SKINS.has(key) ? SHOP_SKINS.get(key).name : key);
export const ownsSkin = (owned, key) => FREE_SKINS.includes(key) || (SHOP_SKINS.has(key) && Array.isArray(owned) && owned.includes(key));

// 무기별 스킨 { 무기id: 스킨 } 정리: 모르는 무기·갖지 않은 스킨·기본 스킨은 뺀다
export function sanitizeGunSkins(raw, owned, weaponIds) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const id of weaponIds) {
    const key = Object.hasOwn(raw, id) ? raw[id] : null;
    if (typeof key === 'string' && key !== DEFAULT_SKIN && ownsSkin(owned, key)) out[id] = key;
  }
  return out;
}

// ───── 진열 ─────
const DAY_MS = 86400000;
export const shopDay = now => Math.floor(now / DAY_MS);
export const shopEndsIn = now => (shopDay(now) + 1) * DAY_MS - now;
export function dailyOffer(day) {
  const ids = [...SHOP_SKINS.values()].filter(s => !s.season).map(s => s.id);
  let seed = (Math.imul(day | 0, 2654435761) ^ 0x5f356495) >>> 0;
  const next = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return { day, featured: ids[0], list: ids.slice(1, 1 + data.dailyCards) };
}

// ───── 코인 ─────
// 경기 한 판의 코인: 참여 시간 + 킬·어시스트·점령 + 승패. 1분이 안 된 참여는 없음, 한 판 최대 400
export function matchCoins(r) {
  if (!(r.sec >= 60)) return 0;
  const result = r.result === 'win' ? 80 : r.result === 'draw' ? 30 : 0;
  return Math.min(400, Math.round(40 + Math.min(r.sec, 900) / 10 + r.kills * 6 + r.assists * 3 + r.caps * 10 + result));
}
