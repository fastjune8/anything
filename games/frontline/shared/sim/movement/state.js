// 이동 상태: 만들기·복사·높이·속도
import { BODY, clamp } from '../config.js';

export const { STAND_H, CROUCH_H, SLIDE_H, RADIUS, STEP } = BODY;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───── 상태 ─────
export function newMove(x = 0, y = 0, z = 0, yaw = 0) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0,
    ground: true, h: STAND_H, crouch: false, stepOff: 0,
    slide: 0, slideCd: 0, slideAir: 0, // 슬라이딩 남은 시간 / 다음 슬라이딩까지 / 슬라이딩 중 공중에 있던 시간
    cHeld: false, jHeld: false,        // 지난 tick 에 앉기·점프 키를 누르고 있었나 (누른 순간 판단)
    airT: 0, coyote: 0, jumpBuf: 0, landT: 0, landVy: 0, airY0: y, // 막 착지한 뒤 남은 시간 / 떨어진 높이만큼의 속도 (착지 슬라이딩) / 땅을 떠난 높이
    kb: 0, stun: 0,                    // 밀려나는 중 / 넘어짐 남은 시간
    vault: null, vaultLock: false,
    mo: null,                          // 스킬 이동 { k: 'dash'|'slash'|'pulled'(단검에 끌려옴)|'grapple'|'kpull'|'ledge', t, dur, ... }
    sprinting: false, sprintOut: 1,    // 지금 달리는 중인가 / 달리기를 멈춘 뒤 지난 시간 (달리기 → 사격 전환)
  };
}
// 이동 상태를 다른 객체로 복사 (예측 되감기·스냅샷)
export const MOVE_KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'ground', 'h', 'crouch', 'stepOff', 'slide', 'slideCd', 'slideAir', 'cHeld', 'jHeld', 'airT', 'coyote', 'jumpBuf', 'landT', 'landVy', 'airY0', 'kb', 'stun', 'vaultLock', 'sprinting', 'sprintOut'];
export function copyMove(dst, src) {
  for (const k of MOVE_KEYS) dst[k] = src[k];
  dst.vault = src.vault ? { ...src.vault, dir: { ...src.vault.dir } } : null;
  dst.mo = src.mo ? { ...src.mo } : null;
  return dst;
}

export const bodyH = s => (s.slide > 0 ? SLIDE_H : s.crouch || s.stun > 0 ? CROUCH_H : STAND_H);
export const eyeY = s => s.y + s.h - BODY.EYE + s.stepOff;
export const hSpeed = s => Math.hypot(s.vx, s.vz);

// Vaults follow a position curve while physics velocity stays zero. Remote
// animation/extrapolation needs that curve's velocity, without changing physics.
export function snapshotVelocity(s) {
  if (!s.vault) return { vx: s.vx, vy: s.vy, vz: s.vz };
  const v = s.vault, k = clamp(v.t / v.dur, 0, 1), peak = v.top + 0.04;
  const rate = (a, b) => {
    const t = clamp((k - a) / (b - a), 0, 1);
    return 6 * t * (1 - t) / ((b - a) * v.dur);
  };
  const horizontal = v.type === 'mantle' ? rate(0.3, 1) : rate(0.08, 0.95);
  return {
    vx: (v.to[0] - v.from[0]) * horizontal,
    vy: k < 0.5 ? (peak - v.from[1]) * rate(0, v.type === 'mantle' ? 0.45 : 0.35) : (v.to[1] - peak) * rate(0.65, 1),
    vz: (v.to[2] - v.from[2]) * horizontal,
  };
}
