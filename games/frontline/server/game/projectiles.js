// 투사체 (유탄·던진 단검). 서버가 날리고 맞힘을 정한다. 유탄의 폭발은 반경 안 적에게 피해(벽 너머는 안 됨), 모두를 밀어낸다(자기 자신 포함 — 유탄 점프).
//   단검은 곧게 날아가 맞은 적에게 피해를 주고, 정커퀸 톱니칼처럼 고정된 거리만큼 던진 사람 쪽으로 끌어온다
import { stepGrenade, splashDamage, blastReaches } from '../../shared/skills.js';
import { applyImpulse, knockDown, startMotion } from '../../shared/sim/movement.js';
import { segSegDist } from '../../shared/sim/kunai.js';
import { rayWorld } from '../../shared/collision.js';
import { removeWindow } from '../../shared/maps/windows.js';
import { createNav } from '../bots/nav.js';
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
const KNIFE_REACH = 0.55, PULL_MIN_GAP = 1.7;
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
    else if (wall.t < len || k.flown >= k.sk.range - 1e-6) {
      if (wall.t < len && wall.windowId !== undefined) breakWindow(room, wall.windowId, b, k.d);
      k.done = true; knifeEnd(room, k, null);
    }
  }
  room.knives = room.knives.filter(k => !k.done);
}
function breakWindow(room, id, p, d) {
  if (!removeWindow(room.map.layout.colliders, id)) return false;
  room.brokenWindows.add(id);
  if (room.map.half && room.map.spawns) room.nav = createNav(room.map);
  room.emit({ e: 'glass', id, p: [r2(p.x), r2(p.y), r2(p.z)], d: [d.x, d.y, d.z] });
  return true;
}
function knifeHit(room, k, V) {
  const P = k.by, owner = P.alive && room.players.get(P.id) === P;
  const dealt = room.damage(owner ? P : null, V, k.sk.dmg, { wi: k.wi, how: 'melee', part: 'body' });
  if (dealt > 0 && V.alive && owner) { // 최대 pull 만큼만 끌어온다 (끌려오는 동안 움직이거나 쏠 수 없다)
    const dx = P.ps.x - V.ps.x, dz = P.ps.z - V.ps.z, flat = Math.hypot(dx, dz) || 1;
    // 톱니칼처럼 가까운 적은 시전자와 겹치지 않게 앞에서 멈추고, 먼 적은 일정 거리만 당긴다.
    const maxPull = Number.isFinite(k.sk.pull) ? k.sk.pull : 10, dist = Math.min(maxPull, Math.max(0, flat - PULL_MIN_GAP));
    knockDown(V.ps, k.sk.stun);
    if (dist > 0.3) startMotion(V.ps, 'pulled', { dir: { x: dx / flat, z: dz / flat }, dist, dur: Math.min(0.6, Math.max(0.15, dist / 34)), end: 1 });
    V.meDirty = true; V.hitBy = { id: P.id, t: room.time };
  }
  knifeEnd(room, k, V);
}
// 사람을 맞히면 짧은 회수 연출, 벽·창문·최대 사거리에 닿으면 즉시 회수한다.
function knifeEnd(room, k, V) {
  const P = k.by, back = V ? 0.3 : 0;
  if (P.alive && room.players.get(P.id) === P) {
    P.ps.st.noKnife = back;
    P.meDirty = true;
  }
  room.emit({ e: 'kte', id: k.id, by: P.id, p: [r2(k.p.x), r2(k.p.y), r2(k.p.z)], hit: V ? V.id : -1, back });
}
