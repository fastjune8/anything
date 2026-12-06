// 레일건은 맞으면 한 방, 단검은 맞은 적을 던진 사람 바로 앞(1.7m)으로 끌어온다
import { check, failed } from './helpers.mjs';
import { combatMethods } from '../server/game/room/combat.js';
import { throwKnife, tickProjectiles } from '../server/game/projectiles.js';
import { newPlayerSim, makeLoadout } from '../shared/sim/player.js';
import skills from '../content/skills.json' with { type: 'json' };

const mkP = (id, team, x, z, yaw = 0) => { const lo = makeLoadout(undefined); const P = { id, team, alive: true, hp: 100, lo, ps: newPlayerSim(id, lo, x, 0, z, yaw), out: [], m: { weapons: {} }, contrib: new Map() }; P.ps.alive = true; return P; };

console.log('[레일건]');
{
  const A = mkP(0, 0, 0, 0), B = mkP(1, 1, 0, -10); B.hp = 100;
  const dealt = [];
  const room = Object.assign(Object.create(combatMethods), {
    map: { layout: { colliders: [] } }, players: new Map([[0, A], [1, B]]), consoleDefs: [], brokenConsoles: new Set(), brokenWindows: new Set(),
    isEnemy: (a, b) => a.team !== b.team, targetsAt: () => [{ id: 1, x: 0, y: 0, z: -10, crouch: 0 }], noise() {}, emit() {}, cutWires() {},
    damage(att, vic, amount) { dealt.push(amount); return Math.min(vic.hp, amount); },
  });
  const wi = 0;
  const rail = { wi, o: { x: 0, y: 1.6, z: 0 }, dirs: [{ x: 0, y: 0, z: -1 }], range: 200, pierce: 32, kind: 'rail', mul: 1, base: { falloff: null } };
  room.resolveShot(A, rail, 0);
  check(dealt.length === 1 && dealt[0] >= 100, '레일건에 맞으면 체력보다 큰 피해', JSON.stringify(dealt));
  dealt.length = 0;
  room.resolveShot(A, { ...rail, dirs: [{ x: 1, y: 0, z: 0 }] }, 0);
  check(dealt.length === 0, '빗나가면 피해 없음');
  dealt.length = 0;
  room.resolveShot(A, { ...rail, kind: undefined, base: undefined }, 0);
  check(dealt.length === 1 && dealt[0] < 100, '레일건이 아닌 일반 사격은 그대로', JSON.stringify(dealt));
}

console.log('[단검 끌어오기]');
for (const yaw of [0, Math.PI / 2, 2.4]) {
  const sk = skills.find(s => s.id === 'hookknife');
  const A = mkP(0, 0, 0, 0, yaw), B = mkP(1, 1, 0, 0);
  // 던진 사람이 보는 방향 f 로 4m 앞에 적을 놓는다 (맞는 자리는 시선 방향 앞)
  const f = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  B.ps.x = f.x * 6; B.ps.z = f.z * 6; B.ps.y = 0;
  const room = { knives: [], grenades: [], map: { layout: { colliders: [] } }, players: new Map([[0, A], [1, B]]), time: 0, isEnemy: (a, b) => a.team !== b.team, noise() {}, emit() {}, damage: (a, v, d) => { v.hp -= d; return d; } };
  throwKnife(room, A, { slot: 0, o: { x: 0, y: 1.5, z: 0 }, d: { x: f.x, y: 0, z: f.z } }, sk, 0);
  for (let i = 0; i < 60 && !B.ps.mo; i++) tickProjectiles(room, 1 / 60);
  const mo = B.ps.mo;
  check(!!mo && mo.k === 'pulled', `맞으면 끌려온다 (yaw ${yaw.toFixed(2)})`);
  if (mo) {
    const ex = B.ps.x + mo.vx * mo.dur, ez = B.ps.z + mo.vz * mo.dur;
    const dist = Math.hypot(ex - A.ps.x, ez - A.ps.z), along = (ex - A.ps.x) * f.x + (ez - A.ps.z) * f.z;
    check(Math.abs(dist - 1.7) < 0.05 && along > 1.6, `도착 자리 = 던진 사람 바로 앞 ${dist.toFixed(2)}m`, `dist=${dist} along=${along}`);
  }
}
process.exit(failed() ? 1 : 0);
