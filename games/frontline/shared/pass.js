// 배틀패스 규칙. 서버와 클라이언트 공용. 시즌·단계·보상은 content/pass.json
//  - 경기 경험치(계정 레벨과 같은 값)가 패스에도 쌓인다. 1분이 안 된 참여는 없음
//  - 단계마다 무료 보상 + 프리미엄 보상(코인으로 해금, 해금 전에 지난 단계도 받을 수 있다)
//  - 보상: coins(코인) · skin(시즌 전용 총기 스킨) · boost(다음 N 경기의 패스 경험치 +boostRate)
//  - 시즌이 바뀌면 패스 진행은 처음부터, 받은 코인·스킨은 계정에 남는다
import data from '../content/pass.json' with { type: 'json' };
import { SHOP_SKINS } from './shop.js';

export const SEASON = { id: data.season, name: data.name, ends: Date.parse(data.ends) };
export const TIERS = data.tiers;
export const MAX_LEVEL = data.tiers.length;
export const XP_PER_LEVEL = data.xpPerLevel;
export const PREMIUM_PRICE = data.premiumPrice;
export const BOOST_RATE = data.boostRate;
export const TRACKS = ['free', 'premium'];

{
  const errors = [];
  if (!Number.isFinite(SEASON.ends)) errors.push('ends 는 날짜');
  for (const [k, v] of [['xpPerLevel', XP_PER_LEVEL], ['premiumPrice', PREMIUM_PRICE]]) if (!Number.isInteger(v) || v <= 0) errors.push(`${k} 는 양의 정수`);
  TIERS.forEach((t, i) => {
    for (const track of TRACKS) {
      const r = t[track];
      if (r === null) continue;
      const ok = r && ((r.type === 'coins' && Number.isInteger(r.amount) && r.amount > 0) || (r.type === 'boost' && Number.isInteger(r.matches) && r.matches > 0)
        || (r.type === 'skin' && SHOP_SKINS.get(r.id)?.season === SEASON.id));
      if (!ok) errors.push(`단계 ${i + 1} ${track}: 보상 확인 (skin 은 이 시즌 전용 스킨)`);
    }
  });
  if (errors.length) throw new Error('배틀패스 데이터 오류 (content/pass.json):\n  ' + errors.join('\n  '));
}

export const newPass = () => ({ season: SEASON.id, xp: 0, premium: false, claimed: { free: [], premium: [] }, boost: 0 });
export const passLevel = xp => Math.min(MAX_LEVEL, 1 + Math.floor(xp / XP_PER_LEVEL));
// 지금 단계 안의 경험치 [쌓인 것, 필요한 것]. 마지막 단계면 가득
export const passBar = xp => (passLevel(xp) >= MAX_LEVEL ? [XP_PER_LEVEL, XP_PER_LEVEL] : [xp % XP_PER_LEVEL, XP_PER_LEVEL]);

// 보상 상태: none(보상 없음) · claimed(받음) · locked(단계 부족) · premium(프리미엄 필요) · ready(받을 수 있음)
export function rewardState(pass, level, track) {
  const tier = TIERS[level - 1];
  if (!tier || !TRACKS.includes(track) || !tier[track]) return 'none';
  if (pass.claimed[track].includes(level)) return 'claimed';
  if (passLevel(pass.xp) < level) return 'locked';
  if (track === 'premium' && !pass.premium) return 'premium';
  return 'ready';
}
export const readyCount = pass => TIERS.reduce((n, _, i) => n + TRACKS.filter(t => rewardState(pass, i + 1, t) === 'ready').length, 0);

export function rewardName(r) {
  if (!r) return '';
  if (r.type === 'coins') return `코인 ${r.amount}`;
  if (r.type === 'boost') return `경험치 부스트 ${r.matches}경기`;
  return `${SHOP_SKINS.get(r.id).name} 스킨`;
}
