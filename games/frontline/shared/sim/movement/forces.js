// 줄 이동 · 외부 힘 · 바라는 방향
import { MOVE } from '../config.js';
import { STAND_H } from './state.js';
import { overlapTop, supportBelow } from './collision.js';

// 줄에 끌려가는 이동 (그래플·쿠나이) 과 그 끝의 턱 넘기. 이 셋은 대쉬류가 아니다 (중력이 있고, 넉백에도 갈고리는 유지)
export const ROPE_MOTIONS = new Set(['grapple', 'kpull', 'ledge']);
// 줄 이동의 목표: 박힌 점(a, 면 번호 n)에서 몸 가운데가 가야 할 자리. 벽이면 벽에서 몸 반지름만큼 떨어져 점보다 조금 아래(손이 점에 닿게), 바닥이면 그 위
export function ropeTarget(a, n) {
  const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][n] || [0, 1, 0];
  const out = 0.5, down = N[1] > 0.5 ? -1.0 : N[1] < -0.5 ? 0.4 : 0.55; // 바닥: 1m 위, 천장: 아래로, 벽: 손이 점에 닿는 높이
  return { x: a.x + N[0] * out, y: a.y + N[1] * out - down, z: a.z + N[2] * out };
}
// 박힌 점이 벽(옆면)이고 그 벽 위가 2.2m 안에 올라설 수 있는 윗면이면 그 자리 (오버워치 위도우메이커처럼 끝에서 턱을 넘겨 준다). 없으면 null
export function findLedge(cs, a, n) {
  const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][n];
  if (!N || N[1] !== 0) return null;
  const ix = a.x - N[0] * 0.7, iz = a.z - N[2] * 0.7; // 벽 안쪽으로 조금 들어간 곳의 윗면
  const top = supportBelow(cs, ix, a.y + 2.2, iz);
  if (top < a.y - 0.4 || top > a.y + 2.2) return null;
  if (overlapTop(cs, ix, top, iz, STAND_H) !== -Infinity) return null; // 올라서면 머리가 막힌다
  return { x: ix, y: top, z: iz };
}

// ───── 외부 힘 ─────
// 밀어내기·반동 이동 등: 속도에 더하고, kbTime 동안 미끄러진다. 스킬 이동·넘어가기는 끊긴다 (군중 제어)
export function applyImpulse(s, ix, iy, iz, kbTime = 0.3) {
  s.vx += ix; s.vy += iy; s.vz += iz;
  if (s.vy > 0.5) { if (s.ground) s.airY0 = s.y; s.ground = false; s.coyote = 0; }
  s.kb = Math.max(s.kb, kbTime);
  if (s.mo && s.mo.k !== 'grapple') s.mo = null; // 갈고리는 맞아도 놓지 않는다 (쿠나이 기동은 넉백에 끊긴다)
  s.vault = null;
}
// 넘어뜨리기 (이동·사격·스킬 불가)
export function knockDown(s, t) { s.stun = Math.max(s.stun, t); s.slide = 0; s.mo = null; s.vault = null; }

// 스킬 이동 시작. dir = {x, z} 수평 방향(길이 1)
export function startMotion(s, k, p) {
  s.vault = null; s.slide = 0;
  if (k === 'grapple' || k === 'kpull') { // 줄 이동: 목표(몸 가운데가 갈 자리)로 곧장. 쿠나이는 목표를 매 tick shared/sim/kunai.js 가 다시 잡는다
    s.mo = { k, t: 0, dur: p.dur, tx: p.tx, ty: p.ty, tz: p.tz, max: p.max, snap: p.snap, steer: p.steer || 0, grav: p.grav ?? 0.12, arrive: p.arrive ?? 1.2, ledge: p.ledge || null, gone: false };
    // 처음부터 빠르게 (위도우메이커처럼 "탁" 하고 당겨진다): 지금 속도 중 목표 쪽 성분은 살리고, 시작 속도를 바로 준다
    const dx = p.tx - s.x, dy = p.ty - (s.y + 0.9), dz = p.tz - s.z, d = Math.hypot(dx, dy, dz) || 1;
    const along = Math.max(0, (s.vx * dx + s.vy * dy + s.vz * dz) / d), v0 = Math.max(along, p.max * (p.kick ?? 0.55));
    s.vx = dx / d * v0; s.vy = dy / d * v0 + (s.ground ? 1.2 : 0); s.vz = dz / d * v0;
    s.ground = false; s.coyote = 0;
    return;
  }
  const sp = p.dist / p.dur;
  s.mo = { k, t: 0, dur: p.dur, vx: p.dir.x * sp, vz: p.dir.z * sp, end: p.end ?? MOVE.walk };
  if (k !== 'roll') { s.vy = 0; }
}
// 이동 방향: 누른 방향(없으면 바라보는 앞)
export function wishDir(s, fwd, side) {
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  let dx = -sy * fwd + cy * side, dz = -cy * fwd - sy * side;
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return { x: -sy, z: -cy, none: true };
  return { x: dx / l, z: dz / l, none: false };
}
