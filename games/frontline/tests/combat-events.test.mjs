// 서버 runCmd를 실제 공유 시뮬레이션으로 진행: 판정/권한을 바꾸지 않고 최소 트리거만 확장.
import assert from 'node:assert/strict';
import { combatMethods } from '../server/game/room/combat.js';
import { inputMethods } from '../server/game/room/input.js';
import { makeLoadout, newPlayerSim } from '../shared/sim/player.js';
import { BTN } from '../shared/sim/config.js';
const events = [], lo = makeLoadout([{ id: 'ar', skill: 'dash' }, { id: 'revolver', skill: 'roll' }]);
const player = { id: 7, alive: true, bot: true, team: 1, lo, ps: newPlayerSim(7, lo), stepAcc: 0 };
const room = { state: 'playing', tickN: 0, map: { layout: { colliders: [] } }, resolveShot() {}, noise() {}, emit(e, predicate) { if (predicate) assert.equal(predicate(player), false); events.push(e); } };
const run = (btn = 0, slot = 0) => { inputMethods.runCmd.call(room, player, { fwd: 0, side: 0, yaw: 0, pitch: 0, btn, slot, vt: 0 }); room.tickN++; };
player.ps.drawT = 0; player.ps.w[0].ammo--;
run(BTN.reload);
const reload = events.find(e => e.e === 'rl'); assert.ok(reload.t > 0 && reload.t === player.ps.w[0].rlT);
run(0, 1); assert.ok(events.some(e => e.e === 'rc'));
events.length = 0;
run(BTN.sk1, 1);
const skill = events.find(e => e.e === 'sk'); assert.ok(skill); assert.equal(skill.skill, 'dash'); assert.equal(skill.team, 1); assert.equal(skill.p.length, 3); assert.equal(skill.d.length, 3);
assert.ok(skill.p.every(Number.isFinite) && skill.d.every(Number.isFinite));
// 정상 완료도 예약 잔향을 정리한다.
events.length = 0; player.ps.cur = 0; player.ps.w[0].rl = .001; player.ps.drawT = 0; run();
assert.ok(events.some(e => e.e === 'rc'));
console.log('✓ 서버 장전 시간·교체/완료 rc, 스킬 id/위치/방향/팀, 발동자 echo 제외');

events.length = 0; room.time = 0; player.bleedHits = new Map();
combatMethods.bleedHit.call(room, player, { id: 8, alive: true }, { wi: 0, bleed: { hits: 1, wait: 1, dur: 1, dps: 5 } });
assert.deepEqual(events[0], { e: 'bleed', id: 8, by: player.id, team: player.team });
console.log('✓ 출혈 효과 색은 피해자 대신 시전자 id/팀으로 전달');
