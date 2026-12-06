// 투사체 (유탄·던진 단검). 서버가 날리고 맞힘을 정한다. 유탄의 폭발은 반경 안 적에게 피해(벽 너머는 안 됨), 모두를 밀어낸다(자기 자신 포함 — 유탄 점프).
//   단검은 곧게 날아가 맞은 적에게 피해를 주고 던진 사람 앞으로 끌어온다
import { stepGrenade, splashDamage, blastReaches } from '../../shared/skills.js';
import { applyImpulse, knockDown, startMotion } from '../../shared/sim/movement.js';
import { segSegDist } from '../../shared/sim/kunai.js';
import { rayWorld } from '../../shared/collision.js';
import { r2 } from './room/common.js';

const SUB = 3;
let nextId = 1;

export function launch(room, P, g, sk, wi) {
  const v = { x: g.d.x * sk.speed, y: g.d.y * sk.speed + 1.5, z: g.d.z * sk.speed };
  const gr = { id: nextId++, by: P, wi, sk, p: { ...g.o }, v, t: 0, done: false };
  room.grenades.push(gr);
  room.emit({ e: 'gl', id: gr.id, by: P.id, team: P.team, o: [g.o.x, g.o.y, g.o.z], v: [v.x, v.y, v.z] });
}
export function tickProjectiles(room, dt) {
  const cs = room.map.layout.colliders;
  tickKnives(room, dt, cs);
  for (const g of room.grenades) {
    for (let k = 0; k < SUB && !g.done; k++) {
      stepGrenade(g, dt / SUB, cs);
      if (!g.done) for (const v of room.players.values()) { // 사람에게 직접 닿아도 터진다
        if (!v.alive || v === g.by || !room.isEnemy(g.by, v)) continue;
        const ps = v.ps;
        if (Math.hypot(g.p.x - ps.x, g.p.z - ps.z) < 0.5 && g.p.y > ps.y && g.p.y < ps.y + ps.h) { g.done = true; break; }
      }
    }
    if (g.done) explode(room, g, cs);
  }
  room.grenades = room.grenades.filter(g => !g.done);
}
function explode(room, g, cs) {
  room.emit({ e: 'boom', id: g.id, by: g.by.id, team: g.by.team, p: [g.p.x, g.p.y, g.p.z], r: g.sk.radius });
  room.noise(g.by, 'fire', g.p);
  for (const v of room.players.values()) {
    if (!v.alive) continue;
    const ps = v.ps, c = { x: ps.x, y: ps.y + ps.h * 0.5, z: ps.z };
    const dx = c.x - g.p.x, dy = c.y - g.p.y, dz = c.z - g.p.z, dist = Math.hypot(dx, dy, dz);
    if (dist >= g.sk.radius || !blastReaches(g.p, c, cs)) continue;
    const k = 1 - dist / g.sk.radius, l = dist || 1, f = 7 * k;
    applyImpulse(ps, dx / l * f, Math.max(2, dy / l * f + 3 * k), dz / l * f, 0.35);
    v.meDirty = true; v.hitBy = { id: g.by.id, t: room.time };
    if (v !== g.by && room.isEnemy(g.by, v) && room.players.get(g.by.id) === g.by) {
      const dmg = Math.round(splashDamage(g.sk, dist));
      if (dmg > 0) room.damage(g.by, v, dmg, { wi: g.wi, how: 'blast', part: 'body' });
    }
  }
}

// ───── 단검 투척 ─────
const KNIFE_REACH = 0.55, PULL_FRONT = 0.95; // 끌려온 적이 서는 자리: 던진 사람이 보는 방향으로 이만큼 앞 (몸이 겹치지 않을 만큼 — 반지름 0.35 의 둘)
export function throwKnife(room, P, k, sk, wi) {
  const knife = { id: nextId++, by: P, wi, sk, slot: k.slot, p: { ...k.o }, d: { ...k.d }, flown: 0, done: false };
  room.knives.push(knife); room.noise(P, 'skill');
  room.emit({ e: 'kt', id: knife.id, by: P.id, team: P.team, o: [r2(k.o.x), r2(k.o.y), r2(k.o.z)], d: [k.d.x, k.d.y, k.d.z], v: sk.speed });
}
function tickKnives(room, dt, cs) {
  for (const k of room.knives) {
    const len = Math.min(k.sk.speed * dt, k.sk.range - k.flown), wall = rayWorld(k.p, k.d, cs, len);
    const step = Math.min(len, wall.t), a = k.p, b = { x: a.x + k.d.x * step, y: a.y + k.d.y * step, z: a.z + k.d.z * step };
    let hit = null, at = Infinity;
    for (const V of room.players.values()) {
      if (!V.alive || V === k.by || !room.isEnemy(k.by, V)) continue;
      const ps = V.ps, near = segSegDist(a, b, { x: ps.x, y: ps.y + 0.25, z: ps.z }, { x: ps.x, y: ps.y + ps.h - 0.15, z: ps.z });
      if (near.d < KNIFE_REACH && near.s < at) { hit = V; at = near.s; }
    }
    k.p = b; k.flown += step;
    if (hit) { k.done = true; knifeHit(room, k, hit); }
    else if (wall.t < len || k.flown >= k.sk.range - 1e-6) { k.done = true; knifeEnd(room, k, null); }
  }
  room.knives = room.knives.filter(k => !k.done);
}
function knifeHit(room, k, V) {
  const P = k.by, owner = P.alive && room.players.get(P.id) === P;
  const dealt = room.damage(owner ? P : null, V, k.sk.dmg, { wi: k.wi, how: 'melee', part: 'body' });
  if (dealt > 0 && V.alive && owner) { // 내 앞까지 끌어온다 (끌려오는 동안 움직이거나 쏠 수 없다)
    // 목표 = 던진 사람 바로 앞 (시선 방향). 어디서 맞았든 그 자리로 끌려온다
    const tx = P.ps.x - Math.sin(P.ps.yaw) * PULL_FRONT, tz = P.ps.z - Math.cos(P.ps.yaw) * PULL_FRONT;
    const dx = tx - V.ps.x, dz = tz - V.ps.z, dist = Math.hypot(dx, dz);
    knockDown(V.ps, k.sk.stun);
    if (dist > 0.3) startMotion(V.ps, 'pulled', { dir: { x: dx / dist, z: dz / dist }, dist, dur: Math.min(0.6, Math.max(0.15, dist / 34)), end: 1 });
    V.meDirty = true; V.hitBy = { id: P.id, t: room.time };
  }
  knifeEnd(room, k, V);
}
// 맞혔으면 단검이 바로 돌아오고, 빗나갔으면 되찾는 데 시간이 걸린다 (그동안 벨 수 없고 쿨타임이 그만큼 길다)
function knifeEnd(room, k, V) {
  const P = k.by, back = V ? 0.3 : k.sk.wait;
  if (P.alive && room.players.get(P.id) === P) {
    P.ps.st.noKnife = back;
    if (!V) P.ps.sk[k.slot].cd += k.sk.wait;
    P.meDirty = true;
  }
  room.emit({ e: 'kte', id: k.id, by: P.id, p: [r2(k.p.x), r2(k.p.y), r2(k.p.z)], hit: V ? V.id : -1, back });
}
