// 상점 규칙. 서버와 클라이언트 공용. 상품·값은 content/shop.json
//  - 코인은 경기(와 보상 광고)로만 번다 (코인을 돈으로 팔지 않는다. 유료 상품은 shared/store.js). 지금 파는 것은 총기 스킨(색 칸별 색)뿐 — 판정·이동에 아무 영향이 없다
//  - 산 스킨은 계정 것: 어느 무기에나 입힐 수 있다. 단 weapon 이 붙은 것("도색" = content/shop.json paint, 모양까지 바꾸는 model 스킨)은 그 무기 전용이고 항상 판다
// freeSkins(색은 client/js/modelrules.js SKINS)는 누구나 쓴다
//  - season 이 붙은 스킨은 배틀패스 보상 전용 (shared/pass.js): 값이 없고 상점에 진열하지 않는다
//  - cash 가 붙은 스킨은 유료 상품 전용 (shared/store.js): 코인 값이 없고 진열하지 않는다
//  - tribute 가 붙은 스킨은 헌정 스킨: 등급(희귀·영웅…)이 없고 값도 없다. 팔지 않고 진열하지 않으며 광고 체험도 없다 — 계정에 직접 지급한다
//  - gacha 가 붙은 스킨은 뽑기 전용 (shared/gacha.js): 값이 없고 진열하지 않는다
//  - 진열: 날짜로 정해지는 "오늘의 추천" 1개 + 목록. 매일 한국 시간 오전 9시(= UTC 0시)에 바뀐다
import data from '../content/shop.json' with { type: 'json' };
import { WEAPONS } from './weapons.js';

export const RARITY = { rare: { name: '희귀', color: '#8fb8ff' }, epic: { name: '영웅', color: '#d4adff' }, legendary: { name: '전설', color: '#ffd24a' }, mythic: { name: '신화', color: '#ff5a4d' }, tribute: { name: '헌정', color: '#ffe45c' } }; // tribute = 헌정 스킨: 등급 없이 이름표만 '헌정' (판매하지 않고 지급만)
// 영웅·전설 스킨의 무늬 종류 (그리는 법은 client/js/gunpattern.js)
export const PATTERNS = ['petals', 'grid', 'shards', 'waves', 'magma', 'aurora', 'royal', 'frost', 'embers', 'nightbloom', 'polar', 'circuit', 'ink', 'galaxy', 'expedition', 'sunset', 'storm', 'banana'];
export const START_COINS = data.startCoins;
export const FREE_SKINS = data.freeSkins;
export const DEFAULT_SKIN = data.freeSkins[0]; // 모델 원래 색
// 색만 다른 어둡기: k 배 밝기
const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
// 도색 = 무기마다 색 목록을 하나씩 (무기가 늘면 저절로 생긴다). 색 칸은 총 모델과 같다: body · body2 · dark · metal · accent · core
function paintOf(w, c) {
  // 코드로 만든 총(모델 없음: 쿠나이)은 칸이 metal · dark 뿐이라 주 색을 금속에 칠한다
  const colors = { body: c.body, body2: shade(c.body, 0.72), dark: c.dark, metal: w.model ? c.metal : c.body, accent: c.accent, core: c.accent };
  return { id: `paint_${w.id}_${c.id}`, paint: true, name: c.name, rarity: 'rare', price: data.paint.price, weapon: w.id, colors };
}
const ALL = [...data.skins, ...WEAPONS.flatMap(w => data.paint.colors.map(c => paintOf(w, c)))];
export const SHOP_SKINS = new Map(ALL.map(s => [s.id, s]));
export const paintsFor = weaponId => ALL.filter(s => s.paint && s.weapon === weaponId);
// 모양까지 바꾸는 전용 스킨 (model = content/ 아래 .glb, client/js/gunskinmodels.js). 날짜와 상관없이 항상 판다
export const MODEL_SKINS = ALL.filter(s => s.model);
// 이 무기에 입힐 수 있는 스킨인가 (도색은 그 무기 전용)
export const fitsWeapon = (key, weaponId) => !SHOP_SKINS.get(key)?.weapon || SHOP_SKINS.get(key).weapon === weaponId;

{
  const errors = [];
  if (!Number.isInteger(START_COINS) || START_COINS < 0) errors.push('startCoins 는 0 이상의 정수');
  if (SHOP_SKINS.size !== ALL.length) errors.push('스킨 id 가 겹칩니다');
  for (const s of ALL) {
    if (!/^[a-z0-9_]+$/.test(s.id) || FREE_SKINS.includes(s.id)) errors.push(`${s.id}: id 는 영문 소문자·숫자`);
    if (!s.name || !Object.hasOwn(RARITY, s.rarity) || (!s.season && !s.cash && !s.tribute && !s.gacha && (!Number.isInteger(s.price) || s.price <= 0))) errors.push(`${s.id}: name · rarity · price 확인`);
    if (s.model && (!WEAPONS.some(w => w.id === s.weapon && w.model) || !s.model.endsWith('.glb'))) errors.push(`${s.id}: model 스킨은 모델이 있는 weapon 과 .glb 파일이 필요합니다`);
    if (s.pattern && (!PATTERNS.includes(s.pattern.type) || [s.pattern.color, s.pattern.color2].some(c => !/^#[0-9a-f]{6}$/i.test(c)))) errors.push(`${s.id}: pattern 은 { type: ${PATTERNS.join(' | ')}, color, color2 }`);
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
    if (typeof key === 'string' && key !== DEFAULT_SKIN && ownsSkin(owned, key) && fitsWeapon(key, id)) out[id] = key;
  }
  return out;
}

// ───── 진열 ─────
const DAY_MS = 86400000;
export const shopDay = now => Math.floor(now / DAY_MS);
export const shopEndsIn = now => (shopDay(now) + 1) * DAY_MS - now;
export function dailyOffer(day) {
  const ids = [...SHOP_SKINS.values()].filter(s => !s.season && !s.cash && !s.tribute && !s.gacha && !s.weapon).map(s => s.id);
  let seed = (Math.imul(day | 0, 2654435761) ^ 0x5f356495) >>> 0;
  const next = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const shown = ids.slice(0, 1 + data.dailyCards);
  // 처음 받은 코인으로 살 수 있는 것이 하나도 없는 날은 만들지 않는다
  const cheap = id => SHOP_SKINS.get(id).price <= START_COINS;
  if (!shown.some(cheap)) shown[shown.length - 1] = ids.find(cheap) || shown.at(-1);
  return { day, featured: shown[0], list: shown.slice(1) };
}

// ───── 코인 ─────
// 경기 한 판의 코인: 참여 시간 + 킬·어시스트·점령 + 승패. 1분이 안 된 참여는 없음, 한 판 최대 400
export function matchCoins(r) {
  if (!(r.sec >= 60)) return 0;
  const result = r.result === 'win' ? 80 : r.result === 'draw' ? 30 : 0;
  return Math.min(400, Math.round(40 + Math.min(r.sec, 900) / 10 + r.kills * 6 + r.assists * 3 + r.caps * 10 + result));
}
