// 배틀패스 규칙. 서버와 클라이언트 공용. 시즌·단계·보상은 content/pass.json
//  - 경기 경험치(계정 레벨과 같은 값)가 패스에도 쌓인다. 1분이 안 된 참여는 없음
//  - 단계로 올라가는 데 필요한 경험치는 구간마다 다르다 (content/pass.json 의 xpBands: to 단계까지는 xp. 예: 30단계까지 2000, 31~50단계 3000, 이후 20단계마다 1000 씩 늘어남)
//  - 단계마다 무료 보상 + 프리미엄 보상(코인으로 해금, 해금 전에 지난 단계도 받을 수 있다)
//  - 보상: coins(코인) · skin(시즌 전용 총기 스킨) · banner(시즌 전용 프로필 배너, shared/banners.js) · boost(다음 N 경기의 패스 경험치 +boostRate) · voucher(신화 스킨 교환권: 받으면 고른 신화 스킨 하나와 바꾼다)
//  - 시즌이 바뀌면 패스 진행은 처음부터, 받은 코인·스킨은 계정에 남는다
import data from '../content/pass.json' with { type: 'json' };
import { SHOP_SKINS } from './shop.js';
import { BANNERS } from './banners.js';

export const SEASON = { id: data.season, name: data.name, ends: Date.parse(data.ends) };
export const TIERS = data.tiers;
export const MAX_LEVEL = data.tiers.length;
const BANDS = data.xpBands;
// level 단계에 오르는 데 필요한 경험치 (그 단계가 들어 있는 구간의 값)
export const xpToReach = level => (BANDS.find(b => level <= b.to) || BANDS[BANDS.length - 1]).xp;
export const XP_PER_LEVEL = BANDS[0].xp; // 첫 구간 값 (참고용)
export const levelStart = level => { let t = 0; for (let l = 2; l <= level; l++) t += xpToReach(l); return t; }; // 그 단계가 시작되는 누적 경험치
export const TOTAL_XP = levelStart(MAX_LEVEL);
// 경험치 곡선의 판. 올리면 migratePass 에 옛 판에서 옮기는 법을 적는다
const CURVE = 2;
export const PREMIUM_PRICE = data.premiumPrice;
export const BOOST_RATE = data.boostRate;
export const TRACKS = ['free', 'premium'];

{
  const errors = [];
  if (!Number.isFinite(SEASON.ends)) errors.push('ends 는 날짜');
  if (!Array.isArray(BANDS) || !BANDS.length || BANDS.some((b, i) => !Number.isInteger(b.to) || !Number.isInteger(b.xp) || b.xp <= 0 || (i && b.to <= BANDS[i - 1].to))) errors.push('xpBands 는 to(단계, 커지는 순서)와 xp(양의 정수)');
  else if (BANDS[BANDS.length - 1].to < MAX_LEVEL) errors.push('xpBands 의 마지막 to 가 단계 수보다 작습니다');
  for (const [k, v] of [['premiumPrice', PREMIUM_PRICE]]) if (!Number.isInteger(v) || v <= 0) errors.push(`${k} 는 양의 정수`);
  TIERS.forEach((t, i) => {
    for (const track of TRACKS) {
      const r = t[track];
      if (r === null) continue;
      const ok = r && ((r.type === 'coins' && Number.isInteger(r.amount) && r.amount > 0) || (r.type === 'boost' && Number.isInteger(r.matches) && r.matches > 0) || (r.type === 'voucher' && r.kind === 'mythic')
        || (r.type === 'skin' && SHOP_SKINS.get(r.id)?.season === SEASON.id) || (r.type === 'banner' && BANNERS.get(r.id)?.season === SEASON.id));
      if (!ok) errors.push(`단계 ${i + 1} ${track}: 보상 확인 (skin · banner 는 이 시즌 전용)`);
    }
  });
  if (errors.length) throw new Error('배틀패스 데이터 오류 (content/pass.json):\n  ' + errors.join('\n  '));
}

export const newPass = () => ({ season: SEASON.id, curve: CURVE, xp: 0, premium: false, claimed: { free: [], premium: [] }, boost: 0 });
export function passLevel(xp) {
  let level = 1;
  while (level < MAX_LEVEL && xp >= levelStart(level + 1)) level++;
  return level;
}
// 지금 단계 안의 경험치 [쌓인 것, 필요한 것]. 마지막 단계면 가득
export const passBar = xp => { const l = passLevel(xp); return l >= MAX_LEVEL ? [xpToReach(l), xpToReach(l)] : [xp - levelStart(l), xpToReach(l + 1)]; };
// 단계당 1000 으로 고정이던 때(12단계)의 진행을 지금 곡선으로: 도달한 단계와 그 안의 진행 비율을 그대로 둔다 (단계가 내려가지 않는다). 바꿨으면 true
export function migratePass(pass) {
  if (pass.curve === CURVE) return false;
  const level = Math.min(12, 1 + Math.floor(pass.xp / 1000)), part = level < 12 ? (pass.xp % 1000) / 1000 : 0;
  pass.xp = levelStart(level) + Math.floor(part * XP_PER_LEVEL); pass.curve = CURVE;
  return true;
}

// 보상 상태: none(보상 없음) · claimed(받음) · locked(단계 부족) · premium(프리미엄 필요) · ready(받을 수 있음)
export function rewardState(pass, level, track) {
  const tier = TIERS[level - 1];
  if (!tier || !TRACKS.includes(track) || !tier[track]) return 'none';
  if (pass.claimed[track].includes(level)) return 'claimed';
  if (passLevel(pass.xp) < level) return 'locked';
  if (track === 'premium' && !pass.premium) return 'premium';
  return 'ready';
}
// 지금 받을 수 있는 보상 전부 [{ level, track }] (낮은 단계부터)
export const readyList = pass => TIERS.flatMap((_, i) => TRACKS.filter(t => rewardState(pass, i + 1, t) === 'ready').map(track => ({ level: i + 1, track })));
export const readyCount = pass => readyList(pass).length;

// 신화 스킨 교환권으로 바꿀 수 있는 스킨: 신화 등급이고 패스·유료 전용이 아닌 것
export const voucherSkins = () => [...SHOP_SKINS.values()].filter(k => k.rarity === 'mythic' && !k.season && !k.cash);
export function rewardName(r) {
  if (!r) return '';
  if (r.type === 'coins') return `코인 ${r.amount}`;
  if (r.type === 'boost') return `경험치 부스트 ${r.matches}경기`;
  if (r.type === 'voucher') return '신화 스킨 교환권';
  if (r.type === 'banner') return `${BANNERS.get(r.id).name} 배너`;
  return `${SHOP_SKINS.get(r.id).name} 스킨`;
}
// 여러 보상을 한 줄로: 코인·부스트는 더하고 스킨은 이름을 늘어놓는다
export function rewardSummary(list) {
  let coins = 0, matches = 0, vouchers = 0;
  const skins = []; // 스킨·배너 이름
  for (const { level, track } of list) {
    const r = TIERS[level - 1][track];
    if (r.type === 'coins') coins += r.amount;
    else if (r.type === 'boost') matches += r.matches;
    else if (r.type === 'voucher') vouchers++;
    else skins.push(rewardName(r));
  }
  return [coins ? `코인 ${coins}` : '', matches ? `경험치 부스트 ${matches}경기` : '', vouchers ? `신화 스킨 교환권 ${vouchers}장` : '', ...skins].filter(Boolean).join(' · ');
}
