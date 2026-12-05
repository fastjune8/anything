// 벽·바닥 충돌
import { rampTop } from '../../collision.js';
import { RADIUS, STEP } from './state.js';

// ───── 충돌 ─────
// (x, y, z) 에서 높이 h 인 몸이 겹치는 물체 중 가장 높은 윗면. 없으면 -Infinity
export function overlapTop(cs, x, y, z, h) {
  let top = -Infinity;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c.rayOnly) continue;
    if (!(x + RADIUS > c.minX && x - RADIUS < c.maxX && z + RADIUS > c.minZ && z - RADIUS < c.maxZ && y + h > c.minY)) continue;
    const t = c.ramp ? rampTop(c, x, z, RADIUS) : c.maxY;
    if (y < t - 0.001 && t > top) top = t;
  }
  return top;
}
// 발 아래 받쳐 주는 가장 높은 바닥 (지면 = 0)
export function supportBelow(cs, x, y, z) {
  let s = 0;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c.rayOnly) continue;
    if (!(x + RADIUS > c.minX && x - RADIUS < c.maxX && z + RADIUS > c.minZ && z - RADIUS < c.maxZ)) continue;
    const t = c.ramp ? rampTop(c, x, z, RADIUS) : c.maxY;
    if (t <= y + 0.001 && t > s) s = t;
  }
  return s;
}
export const headroom = (cs, s, h) => overlapTop(cs, s.x, s.y, s.z, h) === -Infinity;

// 한 축 이동. 땅 위에서 낮은 턱은 올라서고, 아니면 막혀서 그 축 속도를 0 으로. 반환: 막혔나
export function moveAxis(s, cs, axis, delta, h) {
  if (!delta) return false;
  s[axis] += delta;
  const top = overlapTop(cs, s.x, s.y, s.z, h);
  if (top === -Infinity) return false;
  const rise = top - s.y;
  if ((s.ground || s.slide > 0) && rise <= STEP && overlapTop(cs, s.x, top, s.z, h) === -Infinity) { s.y = top; s.stepOff -= rise; return false; }
  s[axis] -= delta;
  s[axis === 'x' ? 'vx' : 'vz'] = 0;
  return true;
}
