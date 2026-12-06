// 조준 보조(에임봇) 의심 감시. 서버가 이동·사격을 판정하므로 월핵·속도 핵은 막혀 있고, 여기서는 "사람이 낼 수 없는 조준"만 본다.
//   자동으로 정지하지 않는다 (오탐이 사람을 잘못 내쫓는 쪽이 더 나쁘다). 로그에 `[의심]` 으로 남기면 운영자가
//   server/admin.js 로 계정을 확인하고 신고와 함께 판단한다. 같은 이유는 사람마다 경기당 한 번만 남긴다.
//   기준값은 일부러 넉넉하다: 이 값을 넘으면 정상 플레이로는 거의 나올 수 없다.
import { isMelee, WEAPONS } from '../../shared/weapons.js';

export const CW = {
  SNAP_RAD: 1.2,       // 한 입력(1/60초)에서 시선이 이만큼(약 69°) 넘게 돌았다 = 초당 4000°가 넘는 회전
  SNAP_WINDOW: 3,      // 그런 회전 뒤 이 tick 안에 처치했으면 "순간 조준 처치"
  SNAP_KILLS: 4,       // 경기에서 순간 조준 처치가 이만큼이면 의심
  MIN_SHOTS: 60, ACC_MAX: 0.9,   // 총기 60발 이상 쏘고 명중률 90% 초과
  MIN_HITS: 30, HEAD_MAX: 0.75,  // 명중 30번 이상에 머리 비율 75% 초과
};

const state = P => P.cw || (P.cw = { snapAt: -99, snapKills: 0, said: new Set() });
const wrap = a => Math.abs(((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);

// 이번 입력이 시선을 얼마나 돌렸나 — stepPlayer 를 부르기 전에 (시선이 바뀌기 전의 값과 비교)
export function noteAim(P, cmd, tickN) {
  if (P.bot || !P.alive || P.ps.st.protect > 0) return;
  if (Math.hypot(wrap(cmd.yaw - P.ps.yaw), cmd.pitch - P.ps.pitch) > CW.SNAP_RAD) state(P).snapAt = tickN;
}

function say(P, kind, why) {
  const c = state(P);
  if (c.said.has(kind)) return; // 종류별로 경기당 한 번 (숫자가 달라져도 다시 쓰지 않는다)
  c.said.add(kind);
  console.warn(`[의심] 계정 ${P.accId} ${P.name}: ${why}`);
}

// att 가 처치했을 때 호출
export function noteKill(att, tickN) {
  if (!att || att.bot) return;
  const c = state(att);
  if (tickN - c.snapAt <= CW.SNAP_WINDOW && ++c.snapKills >= CW.SNAP_KILLS) say(att, 'snap', `시선을 순간적으로 돌린 직후의 처치 ${c.snapKills}번`);
  let shots = 0, hits = 0, heads = 0;
  for (const [id, w] of Object.entries(att.m.weapons)) {
    const def = WEAPONS.find(x => x.id === id);
    if (!def || isMelee(def)) continue;
    shots += w.shots; hits += w.hits; heads += w.heads;
  }
  if (shots >= CW.MIN_SHOTS && hits / shots > CW.ACC_MAX) say(att, 'acc', `명중률 ${Math.round(hits / shots * 100)}% (${hits}/${shots}발)`);
  if (hits >= CW.MIN_HITS && heads / hits > CW.HEAD_MAX) say(att, 'head', `머리 명중 ${Math.round(heads / hits * 100)}% (${heads}/${hits})`);
}
