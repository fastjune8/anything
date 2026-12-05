// 캐릭터 컨트롤러 (순수 함수, THREE·DOM 의존 없음). 서버 판정과 브라우저 예측이 같은 코드·같은 입력·같은 1/60초로 계산한다.
//   가속/마찰 모델 (지상 가속 + 마찰, 공중 가속은 방향만 바꾸고 속도는 늘지 않음), 점프 버퍼·코요테 타임,
//   슬라이딩 (달리던 속도 + 가속, 내리막 가속, 슬라이딩 점프는 속도 유지), 넘어가기/오르기 (shared/vault.js),
//   외부 힘 (밀려남: 마찰·조작이 줄어 미끄러짐), 넘어짐(조작 불가), 스킬 이동 (대쉬·구르기·돌진·갈고리) 을 한 상태 기계로 처리한다.
//   충돌은 축별 이동 + 턱 오르기 + 경사로, 빠른 이동은 잘게 나눠 벽을 뚫지 않는다.
import { MOVE, lerp, clamp } from './config.js';
import { STAND_H, STEP, bodyH, hSpeed } from './movement/state.js';
import { headroom, moveAxis, overlapTop, supportBelow } from './movement/collision.js';
import { ROPE_MOTIONS, wishDir } from './movement/forces.js';
import { tryVault, updateMotion, updateVault } from './movement/actions.js';
export { newMove, MOVE_KEYS, copyMove, bodyH, eyeY, hSpeed, snapshotVelocity } from './movement/state.js';
export { overlapTop, supportBelow } from './movement/collision.js';
export { ROPE_MOTIONS, ropeTarget, findLedge, applyImpulse, knockDown, startMotion, wishDir } from './movement/forces.js';

// ───── 가속 / 마찰 ─────
function friction(s, dt, f) {
  const sp = Math.hypot(s.vx, s.vz);
  if (sp < 1e-4) { s.vx = s.vz = 0; return; }
  const drop = Math.max(sp, MOVE.stopSpeed) * f * dt, ns = Math.max(0, sp - drop) / sp;
  s.vx *= ns; s.vz *= ns;
}
function accelerate(s, dx, dz, wish, accel, dt) {
  const cur = s.vx * dx + s.vz * dz, add = wish - cur;
  if (add <= 0) return;
  const a = Math.min(add, accel * wish * dt);
  s.vx += a * dx; s.vz += a * dz;
}

// 이동 입력: fwd/side -1~1, jump/crouch(누르고 있음), sprint(달리기를 원하고 할 수 있음), speedMul(무기·정조준),
//   airSprint(질주 스킬: 점프해도 달리는 속도 유지)
export const NO_MOVE = Object.freeze({ fwd: 0, side: 0, jump: false, crouch: false, sprint: false, speedMul: 1, airSprint: false });

// 한 tick 진행. 반환: 사건 (소리·연출·소음 탐지용)
export function stepMove(s, i, cs, dt) {
  const ev = { moved: 0, landed: 0, jumped: false, slideStart: false, slideEnd: false, vaultStart: false, vaultDone: false, motionEnd: null, grappleEnd: false, kpullEnd: false, ledgePop: false, ledgeDone: false };
  const jumpPress = i.jump && !s.jHeld, crouchPress = i.crouch && !s.cHeld;
  s.jHeld = i.jump; s.cHeld = i.crouch;
  if (!i.jump) s.vaultLock = false;
  s.slideCd = Math.max(0, s.slideCd - dt); s.kb = Math.max(0, s.kb - dt); s.landT = Math.max(0, s.landT - dt);
  s.jumpBuf = jumpPress ? MOVE.jumpBuffer : Math.max(0, s.jumpBuf - dt);
  if (s.stun > 0) { s.stun = Math.max(0, s.stun - dt); i = NO_MOVE; }
  if (s.vault) { updateVault(s, cs, dt, ev); s.sprinting = false; return ev; }

  const sp0 = hSpeed(s);
  const inMotion = s.mo ? updateMotion(s, { jumpPress, fwd: i.fwd, side: i.side }, dt, ev) : false;

  // 앉기 · 슬라이딩
  if (!inMotion) {
    if (s.slide > 0) {
      s.slide -= dt;
      if (!s.ground) s.slideAir += dt; else s.slideAir = 0;
      if (!i.crouch || s.slide <= 0 || sp0 < MOVE.slideEndSpeed || s.slideAir > 0.3) { s.slide = 0; s.slideCd = MOVE.slideCooldown; ev.slideEnd = true; }
    } else if (s.ground && s.stun <= 0 && i.crouch && sp0 > 0.5) {
      // 슬라이딩 시작: ① 달리다 C 를 누른 순간 ② 착지 순간에 C 를 누르고 있으면 (점프 → 슬라이딩)
      const landing = s.landT > 0;
      if ((crouchPress && sp0 >= MOVE.slideMinSpeed) || (landing && sp0 >= MOVE.landSlideMin)) {
        let ns = sp0;
        if (landing) ns += MOVE.landBoost * s.landVy; // 떠난 곳보다 낮게 떨어진 힘을 앞으로
        if (s.slideCd <= 0) ns += MOVE.slideBoost;                                         // 기본 가속은 쿨다운마다 한 번
        ns = Math.max(sp0, Math.min(ns, Math.max(MOVE.boostCap, sp0)));                    // 가속으로는 boostCap 까지 (이미 빠르면 그대로)
        s.vx *= ns / sp0; s.vz *= ns / sp0;
        s.slide = MOVE.slideDur; s.slideAir = 0; s.landT = 0;
        ev.slideStart = true; ev.slideBoost = ns - sp0;
      }
    }
    if (s.slide <= 0) {
      if (i.crouch || s.stun > 0) s.crouch = true;
      else if (s.crouch && headroom(cs, s, STAND_H)) s.crouch = false;
    } else s.crouch = true;
  }
  s.h = lerp(s.h, bodyH(s), 1 - Math.exp(-dt * 14));

  // 달리기: 앞으로 가고, 앉거나 슬라이딩 중이 아닐 때
  const sprint = !inMotion && i.sprint && i.fwd > 0 && !s.crouch && s.slide <= 0 && (s.ground || s.sprinting);
  s.sprinting = sprint;
  s.sprintOut = sprint ? 0 : Math.min(1, s.sprintOut + dt);

  if (!inMotion) {
    const wd = wishDir(s, i.fwd, i.side), moving = !wd.none && (i.fwd || i.side);
    const base = s.crouch ? MOVE.crouch : sprint ? MOVE.sprint : MOVE.walk;
    const wish = moving ? base * i.speedMul : 0;
    const kbk = s.kb > 0 ? MOVE.knockControl : 1;
    if (s.slide > 0 && s.ground) {
      // 슬라이딩: 천천히 줄어드는 속도, 내리막이면 빨라진다, 방향은 살짝만 튼다
      const sp = hSpeed(s);
      if (sp > 1e-4) {
        const slope = slopeAlong(cs, s, s.vx / sp, s.vz / sp);
        const over = Math.max(0, sp - MOVE.slideMax) * MOVE.slideOverDrag;
        const fr = MOVE.slideDur - s.slide < MOVE.slideGrace ? MOVE.slideGraceMul : 1;
        const nsp = Math.max(0, sp - (MOVE.slideFriction * fr + over) * dt + slope * MOVE.slideSlopeAccel * dt);
        s.vx *= nsp / sp; s.vz *= nsp / sp;
        if (moving) { const keep = hSpeed(s); accelerate(s, wd.x, wd.z, keep, 1.2, dt); const n = hSpeed(s); if (n > keep && n > 0) { s.vx *= keep / n; s.vz *= keep / n; } }
      }
    } else if (s.ground) {
      friction(s, dt, MOVE.friction * (s.kb > 0 ? MOVE.knockFriction : 1));
      if (moving) accelerate(s, wd.x, wd.z, wish, MOVE.groundAccel * kbk, dt);
    } else if (moving) {
      // 공중: 방향은 바꿀 수 있지만 속도는 늘지 않는다 (버니합으로 빨라지지 않게)
      const before = Math.max(hSpeed(s), wish);
      accelerate(s, wd.x, wd.z, Math.min(wish, MOVE.walk), MOVE.airAccel * kbk, dt);
      const n = hSpeed(s); if (n > before) { s.vx *= before / n; s.vz *= before / n; }
    }

    // 점프 / 넘어가기
    if (s.ground) { s.airT = 0; s.coyote = MOVE.coyote; } else { s.airT += dt; s.coyote = Math.max(0, s.coyote - dt); }
    const jumpKey = s.jumpBuf > 0 && !s.vaultLock && s.stun <= 0;
    if (jumpKey && i.fwd >= 0 && (s.ground || (s.airT < 0.6 && s.vy > -4)) && s.slide <= 0 && jumpPress && tryVault(s, cs)) { ev.vaultStart = true; s.jumpBuf = 0; return ev; }
    if (jumpKey && (s.ground || s.coyote > 0) && headroom(cs, s, STAND_H)) {
      s.vy = MOVE.jumpV; s.ground = false; s.coyote = 0; s.jumpBuf = 0; s.landT = 0; ev.jumped = true;
      if (s.slide > 0) { // 슬라이딩 점프: 속도 그대로, 빠를수록 더 높이
        s.vy += Math.min(MOVE.slideJumpLiftMax, Math.max(0, hSpeed(s) - MOVE.sprint) * MOVE.slideJumpLift);
        s.slide = 0; s.slideCd = MOVE.slideCooldown; ev.slideEnd = true; ev.slideJump = true; s.crouch = false;
      }
      else if (sprint && !i.airSprint) { const n = hSpeed(s), cap = MOVE.walk * 1.18; if (n > cap) { s.vx *= cap / n; s.vz *= cap / n; } } // 질주 스킬이 없으면 점프하면 달리기 속도가 줄어든다
    }
  }

  // 이동 + 충돌 (빠르면 잘게 나눈다)
  const px = s.x, pz = s.z, py = s.y, wasGround = s.ground, h = bodyH(s);
  const dist = Math.max(Math.abs(s.vx), Math.abs(s.vz), Math.abs(s.vy)) * dt;
  const n = Math.min(8, Math.max(1, Math.ceil(dist / 0.2)));
  const sub = dt / n;
  for (let k = 0; k < n; k++) {
    moveAxis(s, cs, 'x', s.vx * sub, h);
    moveAxis(s, cs, 'z', s.vz * sub, h);
    if (!(s.mo && s.mo.k !== 'roll' && s.mo.k !== 'grapple' && s.mo.k !== 'kpull' && s.mo.k !== 'ledge')) s.vy -= MOVE.gravity * sub; // 대쉬·돌진 중에는 떨어지지 않는다 (줄 이동은 위에서 약한 중력, 턱 넘기는 보통 중력)
    const ny = s.y + s.vy * sub;
    if (s.vy <= 0) {
      const sup = supportBelow(cs, s.x, s.y, s.z);
      if (ny <= sup) {
        if (!s.ground) {
          if (s.vy < -6) ev.landed = Math.max(ev.landed, Math.min(1, -s.vy / 12));
          // 착지 가속은 "땅을 떠난 높이보다 낮게 떨어진 만큼"만 (같은 높이에서 뛰고 내리기를 반복해 빨라지지 않게)
          s.landT = MOVE.landSlideWindow; s.landVy = Math.sqrt(2 * MOVE.gravity * Math.max(0, s.airY0 - sup));
        }
        s.y = sup; s.vy = 0; s.ground = true;
      } else if (wasGround && s.ground && s.y - sup <= STEP && !(s.mo && ROPE_MOTIONS.has(s.mo.k))) { // 내리막·계단에 붙어 내려간다
        s.stepOff += s.y - sup; s.y = sup; s.vy = 0;
      } else { s.y = ny; s.ground = false; }
    } else {
      if (overlapTop(cs, s.x, ny, s.z, h) !== -Infinity) s.vy = 0; else s.y = ny;
      s.ground = false;
    }
  }
  if (wasGround && !s.ground) s.airY0 = py; // 땅을 떠난 높이 (점프·밀려 뜸·턱에서 떨어짐)
  s.stepOff *= Math.exp(-dt * 14);
  if (s.ground) ev.moved = Math.hypot(s.x - px, s.z - pz);
  return ev;
}

// 진행 방향 (dx, dz) 쪽으로 땅이 내려가는 정도 (경사로 위에서만. 내리막 + , 오르막 −)
function slopeAlong(cs, s, dx, dz) {
  const a = supportBelow(cs, s.x, s.y + 0.3, s.z), b = supportBelow(cs, s.x + dx * 0.4, s.y + 0.3, s.z + dz * 0.4);
  return clamp((a - b) / 0.4, -1, 1);
}
