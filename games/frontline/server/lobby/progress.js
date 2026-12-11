// 계정 레벨 · 전적 (기획 13장): 경기 결과를 계정에 반영한다
import { matchCoins } from '../../shared/shop.js';
import { rewardMult } from '../../shared/events.js';
import { touch } from '../store/repo.js';
import { addPassXp } from './economy.js';

export const newStats = () => ({ playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {}, streak: 0, bestStreak: 0, bestKills: 0, recent: [] });
export const RECENT_MAX = 10;

// 레벨 (기획 13.2: 경험치 양·레벨 곡선 미확정 → 임시)
export const xpToNext = level => 600 + 200 * (level - 1);
export function addXp(a, xp) {
  a.xp += xp;
  let ups = 0;
  while (a.xp >= xpToNext(a.level)) { a.xp -= xpToNext(a.level); a.level++; ups++; }
  return ups;
}
// 경기 한 판의 경험치: 참여 + 킬·어시스트·점령 + 승리
export const matchXp = r => Math.round(100 + r.kills * 25 + r.assists * 10 + r.caps * 40 + (r.result === 'win' ? 200 : r.result === 'draw' ? 80 : 0) + Math.min(r.sec, 900) / 6);

// 경기 결과 기록. r = { sec, result: win|loss|draw, kills, deaths, assists, caps, weapons: { id: { kills, deaths, dmg, shots, hits, heads } } }
export function recordMatch(a, r, now = Date.now()) {
  const s = a.stats;
  s.playSec += Math.round(r.sec); s.matches++;
  if (r.result === 'win') s.wins++; else if (r.result === 'loss') s.losses++; else s.draws++;
  s.kills += r.kills; s.deaths += r.deaths; s.assists += r.assists; s.caps += r.caps;
  for (const [id, w] of Object.entries(r.weapons)) {
    const t = s.weapons[id] || (s.weapons[id] = { uses: 0, kills: 0, deaths: 0, dmg: 0, shots: 0, hits: 0, heads: 0 });
    t.uses++; for (const k of ['kills', 'deaths', 'dmg', 'shots', 'hits', 'heads']) t[k] += Math.round(w[k] || 0);
  }
  // 연승은 지거나 비기면 끊긴다. 예전 계정에는 아래 칸들이 없다
  s.streak = r.result === 'win' ? (s.streak || 0) + 1 : 0;
  s.bestStreak = Math.max(s.bestStreak || 0, s.streak);
  s.bestKills = Math.max(s.bestKills || 0, r.kills);
  s.recent = [{ at: now, result: r.result, kills: r.kills, deaths: r.deaths, assists: r.assists }, ...(s.recent || [])].slice(0, RECENT_MAX);
  const mult = rewardMult(r, now); // 대전 타임: 경험치(계정·패스)와 코인
  const xp = matchXp(r) * mult, ups = addXp(a, xp), coins = matchCoins(r) * mult;
  a.coins += coins;
  const pass = addPassXp(a, xp, r.sec, now);
  touch(a);
  return { xp, ups, coins, ...pass, ...(mult > 1 ? { mult } : {}) };
}
