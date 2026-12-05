// 넘어가기와 스킬 이동
import { findVault } from '../../vault.js';
import { MOVE, lerp } from '../config.js';
import { CROUCH_H, RADIUS, STAND_H, STEP, smooth } from './state.js';
import { supportBelow } from './collision.js';
import { wishDir } from './forces.js';

// ───── 넘어가기 ─────
export function tryVault(s, cs) {
  const dir = { x: -Math.sin(s.yaw), z: -Math.cos(s.yaw) };
  const v = findVault(cs, s, dir, { radius: RADIUS, standH: STAND_H, crouchH: CROUCH_H, minH: s.ground ? STEP : 0.1 });
  if (!v) return false;
  s.vault = { ...v, t: 0, dir };
  s.vx = s.vy = s.vz = 0; s.ground = false; s.stepOff = 0; s.slide = 0;
  return true;
}
export function updateVault(s, cs, dt, ev) {
  const v = s.vault;
  v.t += dt;
  const k = Math.min(1, v.t / v.dur), peak = v.top + 0.04;
  const hk = v.type === 'mantle' ? smooth(0.3, 1, k) : smooth(0.08, 0.95, k);
  s.x = lerp(v.from[0], v.to[0], hk); s.z = lerp(v.from[2], v.to[2], hk);
  s.y = k < 0.5 ? lerp(v.from[1], peak, smooth(0, v.type === 'mantle' ? 0.45 : 0.35, k)) : lerp(peak, v.to[1], smooth(0.65, 1, k));
  const bh = Math.sin(Math.PI * k) > 0.25 ? v.duck : (v.crouch && k > 0.5 ? CROUCH_H : STAND_H);
  s.h = lerp(s.h, Math.min(bh, STAND_H), 1 - Math.exp(-dt * 18));
  if (k >= 1) {
    s.vault = null; s.vaultLock = true;
    s.x = v.to[0]; s.y = v.to[1]; s.z = v.to[2];
    if (v.crouch) s.crouch = true;
    s.vx = v.dir.x * 3; s.vy = 0; s.vz = v.dir.z * 3;
    s.ground = supportBelow(cs, s.x, s.y, s.z) >= s.y - 0.01;
    ev.vaultDone = true;
  }
}

// ───── 스킬 이동 ─────
// 반환: true 면 이번 tick 의 일반 가속을 건너뛴다
export function updateMotion(s, i, dt, ev) {
  const m = s.mo;
  m.t += dt;
  if (m.k === 'ledge') { // 턱 넘기: 올라가는 동안 벽 쪽으로 계속 밀어 윗면에 올려놓는다 (중력은 그대로)
    s.vx = m.hx; s.vz = m.hz;
    if (m.t >= m.dur || (s.y >= m.ly - 0.02 && m.t > 0.12 && s.vy <= 0)) { s.mo = null; ev.ledgeDone = true; return false; }
    return true;
  }
  if (m.k === 'grapple' || m.k === 'kpull') {
    const dx = m.tx - s.x, dy = m.ty - (s.y + 0.9), dz = m.tz - s.z, d = Math.hypot(dx, dy, dz);
    const sp = Math.hypot(s.vx, s.vy, s.vz);
    const jumpOff = i.jumpPress && m.t > 0.06;
    // 턱 넘기: 박힌 곳 위에 올라설 자리가 있고 벽에 닿을 만큼 왔다
    if (m.ledge && !jumpOff) {
      const L = m.ledge, lx = L.x - s.x, lz = L.z - s.z, hd = Math.hypot(lx, lz);
      if ((hd < 2.3 || d < m.arrive) && s.y < L.y + 0.3 && s.y > L.y - 3.4) { // 벽 가까이 왔거나 목표에 닿았다
        const up = L.y + 0.55 - s.y, hs = 5; // 윗면보다 조금 높이 + 벽 쪽으로 밀어 올려놓는다
        s.vy = Math.sqrt(2 * MOVE.gravity * Math.max(0.5, up));
        s.mo = { k: 'ledge', t: 0, dur: 0.6, hx: lx / hd * hs, hz: lz / hd * hs, ly: L.y };
        s.vx = s.mo.hx; s.vz = s.mo.hz;
        ev.ledgePop = true; ev[m.k === 'kpull' ? 'kpullEnd' : 'grappleEnd'] = true;
        return true;
      }
    }
    const stuck = m.t > 0.2 && sp < 2.5;
    if (m.gone || d < m.arrive || m.t >= m.dur || stuck || jumpOff) {
      if (jumpOff) { s.vy = Math.max(s.vy, 0) * 0.5 + 6.8; } // 점프로 놓기: 위로 튀어 오르며 앞으로 가던 속도는 그대로
      else if (d < m.arrive && dy > -0.5) s.vy = Math.max(s.vy, 3.5); // 도착: 살짝 띄워 턱 위로 올라서기 쉽게 (속도는 가진 채 빠져나간다)
      s.mo = null; ev[m.k === 'kpull' ? 'kpullEnd' : 'grappleEnd'] = true; return false;
    }
    // 원하는 속도 = 목표 쪽으로 최고 속도 (+ 방향키로 옆으로 틀기). 지금 속도를 그쪽으로 빠르게 맞춘다 → 곧은 궤적, 빙빙 돌거나 튕기지 않는다
    let wx = dx / d * m.max, wy = dy / d * m.max, wz = dz / d * m.max;
    if (m.steer && (i.fwd || i.side)) { const wd = wishDir(s, i.fwd, i.side); wx += wd.x * m.steer; wz += wd.z * m.steer; }
    if (d < 4 && m.arrive < 2) { const k = 0.55 + 0.45 * d / 4; wx *= k; wy *= k; wz *= k; } // 벽·바닥 목표는 다 와 가면 조금 늦춘다 (처박히지 않게). 공중 목표(쿠나이 2개 가운데)는 그대로 지나간다
    const a = 1 - Math.exp(-m.snap * dt);
    s.vx += (wx - s.vx) * a; s.vy += (wy - s.vy) * a; s.vz += (wz - s.vz) * a;
    s.vy -= MOVE.gravity * m.grav * dt;
    s.ground = false;
    return true;
  }
  const k = Math.min(1, (m.dur - (m.t - dt)) / dt); // 마지막 tick 은 남은 시간만큼
  s.vx = m.vx * Math.max(0, k); s.vz = m.vz * Math.max(0, k);
  if (m.k !== 'roll') s.vy = 0;
  if (m.t >= m.dur) {
    const l = Math.hypot(m.vx, m.vz) || 1;
    s.vx = m.vx / l * m.end; s.vz = m.vz / l * m.end;
    s.mo = null; ev.motionEnd = m.k;
  }
  return true;
}
