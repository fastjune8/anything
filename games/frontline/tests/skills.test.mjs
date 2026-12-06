// 새 총기 스킬: 공유 시뮬레이션(발동·사격·탄창)과 서버 판정(레일건 관통·화염·난사·단검)을 서버 없이 확인한다
import { check, failed } from './helpers.mjs';
import { makeLoadout, newPlayerSim, stepPlayer, copySim, spreadOf } from '../shared/sim/player.js';
import { magOf } from '../shared/sim/firemodes.js';
import { skillsFor } from '../shared/skills.js';
import { WEAPONS, weaponIndex } from '../shared/weapons.js';
import { BTN, DT, HEALTH } from '../shared/sim/config.js';
import { snapshot } from '../shared/delta.js';
import { combatMethods } from '../server/game/room/combat.js';
import { inputMethods } from '../server/game/room/input.js';
import { tickProjectiles } from '../server/game/projectiles.js';
import { stepMove, NO_MOVE } from '../shared/sim/movement.js';

const open = [];
const LO = (a, sa, b = a === 'ar' ? 'revolver' : 'ar', sb) => makeLoadout([{ id: a, skill: sa }, { id: b, skill: sb }]);
const run = (ps, lo, n, cmd = {}, world = open) => { const evs = []; for (let i = 0; i < n; i++) evs.push(stepPlayer(ps, { fwd: 0, side: 0, btn: 0, yaw: 0, pitch: 0, slot: 0, ...(typeof cmd === 'function' ? cmd(i) : cmd) }, lo, world, DT)); return evs; };
const shotsOf = evs => evs.flatMap(e => e.shots);
const ready = (a, sa, b, sb) => { const lo = LO(a, sa, b, sb), ps = newPlayerSim(5, lo); run(ps, lo, 70); return { lo, ps }; };
const tap = (ps, lo, btn = BTN.sk1, extra = {}) => run(ps, lo, 1, { btn, ...extra })[0];

console.log('[무기별 스킬 구성]');
const WANT = { ar: 'adrenaline,sprint,dash,burst', mp5: 'overheat,momentum,phase,binary', m870: 'charge,shove,kickback,slug,incendiary', awm: 'backstep,grapple,railgun', knife: 'stealth,slash,hookknife', revolver: 'fanning,bang,roulette', akimbo: 'fastreload,bleed,barrage', m249: 'brace,launcher', kunai: 'thread' };
for (const [id, list] of Object.entries(WANT)) check(skillsFor(WEAPONS[weaponIndex(id)], 0).map(s => s.id).join() === list, `${id}: ${list}`);

console.log('[랜서 AR · 점사]');
{
  const { lo, ps } = ready('ar', 'burst');
  tap(ps, lo); run(ps, lo, 40);
  let ev = run(ps, lo, 1, { btn: BTN.fire }).concat(run(ps, lo, 30));
  check(shotsOf(ev).length === 3 && shotsOf(ev).every(s => s.steady), `방아쇠 한 번 = 반동 없는 3발 (${shotsOf(ev).length})`);
  check(ps.bloom === 0, '연사로 탄이 벌어지지 않는다');
  tap(ps, lo); run(ps, lo, 40); ev = run(ps, lo, 1, { btn: BTN.fire }).concat(run(ps, lo, 30));
  check(!ps.w[0].mode && shotsOf(ev).length === 1 && !shotsOf(ev)[0].steady, '다시 누르면 꺼진다');
}

console.log('[호넷 SMG · 모멘텀 / 위상 질주 / 바이너리]');
{
  const count = move => { const { lo, ps } = ready('mp5', 'momentum'); run(ps, lo, 90, move); return shotsOf(run(ps, lo, 60, { ...move, btn: (move.btn || 0) | BTN.fire })).length; };
  const still = count({}), sprinting = count({ fwd: 1, btn: BTN.sprint });
  check(sprinting >= still + 3, `달리면 연사가 빨라진다 (서서 ${still} → 달리며 ${sprinting}발/초)`);
  const { lo, ps } = ready('mp5', 'phase');
  tap(ps, lo, BTN.sk1, { fwd: 1 });
  const ev = run(ps, lo, 50, { fwd: 1, btn: BTN.fire });
  check(ps.st.invuln > 0 && !shotsOf(ev).length && Math.hypot(ps.vx, ps.vz) > 8, `무적 · 사격 불가 · 빠른 질주 (${Math.hypot(ps.vx, ps.vz).toFixed(1)}m/s)`);
  run(ps, lo, 60);
  check(ps.st.phase === 0 && shotsOf(run(ps, lo, 20, { btn: BTN.fire })).length > 0, '끝나면 다시 쏜다');
  const b = ready('mp5', 'binary'), base = spreadOf(b.ps, b.lo);
  tap(b.ps, b.lo); run(b.ps, b.lo, 40);
  check(spreadOf(b.ps, b.lo) >= base + 3.9, '바이너리: 탄퍼짐이 크게 는다');
  const sh = shotsOf(run(b.ps, b.lo, 1, { btn: BTN.fire }))[0];
  check(sh.dirs.length === 2 && b.ps.w[0].ammo === 33, '한 번에 두 발, 탄도 두 발');
}

console.log('[램 산탄총 · 슬러그 / 소이탄]');
{
  const { lo, ps } = ready('m870', 'slug');
  tap(ps, lo); const sh = shotsOf(run(ps, lo, 1, { btn: BTN.fire }))[0];
  check(sh.kind === 'slug' && sh.dirs.length === 1 && sh.range === 70 && sh.base.dmg === 85, '다음 한 발 = 긴 사거리 단일 탄');
  run(ps, lo, 90);
  check(shotsOf(run(ps, lo, 1, { btn: BTN.fire }))[0].dirs.length === 10, '그다음은 다시 산탄');
  const f = ready('m870', 'incendiary'); tap(f.ps, f.lo);
  const fl = shotsOf(run(f.ps, f.lo, 1, { btn: BTN.fire }))[0];
  check(fl.kind === 'flame' && !fl.dirs.length && fl.cone.range === 11 && f.ps.w[0].ammo === 5, '다음 한 발 = 부채꼴 화염');
}

console.log('[바이퍼 리볼버 · 러시안 룰렛]');
{
  const { lo, ps } = ready('revolver', 'roulette');
  tap(ps, lo);
  check(ps.w[0].rl > 0 && ps.w[0].rouLoad, '누르면 다시 장전');
  run(ps, lo, 130);
  const mask = ps.w[0].rou, bits = [0, 1, 2, 3, 4, 5].filter(i => mask >> i & 1).length;
  check(ps.w[0].rouOn && ps.w[0].ammo === 6 && bits === 3, `6칸 중 3칸 실탄 (${mask.toString(2).padStart(6, '0')})`);
  const twin = newPlayerSim(5, lo); copySim(twin, ps);
  const pull = i => ({ btn: i % 40 === 0 ? BTN.fire : 0 });
  const ev = run(ps, lo, 240, pull), ev2 = run(twin, lo, 240, pull);
  const live = shotsOf(ev), clicks = ev.filter(e => e.click).length;
  check(live.length === 3 && clicks === 3 && live.every(s => s.kind === 'roulette' && s.mul === 2), `실탄 3발(피해 2배) · 빈 칸 3번 (${live.length}/${clicks})`);
  check(JSON.stringify(live) === JSON.stringify(shotsOf(ev2)), '서버·브라우저가 같은 순서 (결정적)');
  run(ps, lo, 150);
  check(!ps.w[0].rouOn && ps.w[0].ammo === 6, '다 쏘면 보통 장전으로 돌아온다');
}

console.log('[버팔로 LMG · 자세고정 / 유탄]');
{
  const { lo, ps } = ready('m249', 'brace');
  tap(ps, lo);
  check(ps.w[0].ammo === 200 && magOf(ps, lo, 0) === 200, '탄창 200발');
  const x = ps.x, z = ps.z; run(ps, lo, 90, { fwd: 1, side: 1, btn: BTN.sprint | BTN.jump });
  check(Math.hypot(ps.x - x, ps.z - z) < 0.05 && ps.y === 0, '움직일 수 없다');
  tap(ps, lo); run(ps, lo, 100);
  check(ps.w[0].ammo === 100 && !ps.w[0].mode, '풀면 100발 — 켰다 꺼도 탄이 늘지 않는다');
  tap(ps, lo); run(ps, lo, 10, { slot: 1 });
  check(!ps.w[0].mode && ps.w[0].ammo === 100, '무기를 바꾸면 풀린다');
  const g = ready('m249', 'launcher'); tap(g.ps, g.lo); run(g.ps, g.lo, 5);
  const ev = run(g.ps, g.lo, 85, { btn: BTN.fire });
  check(ev.filter(e => e.grenade).length === 3 && !shotsOf(ev).length && g.ps.w[0].ammo === 100, `유탄 모드: 유탄만 나간다 (${ev.filter(e => e.grenade).length}발/1.5초)`);
  run(g.ps, g.lo, 300);
  check(shotsOf(run(g.ps, g.lo, 10, { btn: BTN.fire })).length > 0, '끝나면 다시 총알');
}

console.log('[트윈 아킴보 · 난사]');
{
  const { lo, ps } = ready('akimbo', 'barrage');
  tap(ps, lo); const ev = run(ps, lo, 85, { btn: BTN.fire });
  const waves = ev.flatMap(e => e.barrage || []);
  check(waves.length === 8 && waves.reduce((n, w) => n + w.n, 0) === 24, `8번의 파동에 남은 탄 24발을 모두 쓴다 (${waves.map(w => w.n).join()})`);
  run(ps, lo, 130);
  check(ps.w[0].ammo === 24, '끝나면 자동 재장전');
}

console.log('[팡 나이프 · 단검 투척 / 롱보우 · 레일건]');
{
  const { lo, ps } = ready('knife', 'hookknife');
  const ev = tap(ps, lo);
  check(ev.knife && ps.st.noKnife > 0 && !shotsOf(run(ps, lo, 5, { btn: BTN.fire })).length, '던진 동안에는 벨 수 없다');
  const r = ready('awm', 'railgun'); tap(r.ps, r.lo);
  const sh = shotsOf(run(r.ps, r.lo, 1, { btn: BTN.fire }))[0];
  check(sh.kind === 'rail' && sh.pierce >= 32, '다음 한 발 = 레일건');
}

console.log('[예측 상태]');
{
  const { lo, ps } = ready('m249', 'brace'); tap(ps, lo);
  const c = newPlayerSim(5, lo); copySim(c, ps);
  check(JSON.stringify(snapshot(c)) === JSON.stringify(snapshot(ps)), '새 상태가 서버 → 브라우저 복사에 모두 들어 있다');
}

console.log('[서버 판정]');
{
  const emitted = [];
  const wall = { minX: -5, maxX: 5, minY: 0, maxY: 5, minZ: -4.2, maxZ: -4 };
  const makeRoom = (colliders = []) => {
    const room = {
      state: 'playing', tickN: 10, time: 100, players: new Map(), knives: [], grenades: [], consoleDefs: [], brokenConsoles: new Set(), brokenWindows: new Set(),
      map: { layout: { colliders } }, rules: { onKill() {} }, scores: [0, 0], respawnS: 3,
      isEnemy: (a, b) => a !== b, noise() {}, cutWires() {}, emit(e) { emitted.push(e); },
    };
    Object.assign(room, combatMethods, { runCmd: inputMethods.runCmd });
    return room;
  };
  let nextId = 0;
  const join = (room, lo, x, z) => {
    const id = nextId++, P = { id, alive: true, bot: true, team: -1, lo, hp: HEALTH.max, ps: newPlayerSim(id, lo, x, 0, z, 0), contrib: new Map(), bleedHits: new Map(), m: { weapons: {} }, hist: [], out: [], stepAcc: 0, kills: 0, deaths: 0, assists: 0, burn: null };
    P.ps.st.protect = 0; P.ps.drawT = 0; room.players.set(id, P); return P;
  };
  const cmd = (btn = 0) => ({ fwd: 0, side: 0, btn, yaw: 0, pitch: 0, slot: 0, vt: 10 });
  const use = (room, P, ...btns) => { for (const b of btns) { P.ps.drawT = 0; room.runCmd(P, cmd(b)); } };

  let room = makeRoom([wall]), A = join(room, LO('awm', 'railgun'), 0, 0), B = join(room, LO('ar', 'dash'), 0, -8), C = join(room, LO('ar', 'dash'), 0, -14);
  use(room, A, BTN.sk1, 0, BTN.fire);
  check(B.hp < HEALTH.max && C.hp < HEALTH.max, `레일건: 벽 뒤의 두 명을 함께 뚫는다 (${B.hp.toFixed(0)}, ${C.hp.toFixed(0)})`);
  check(emitted.length > 0, '사건을 보낸다');

  room = makeRoom(); A = join(room, LO('m870', 'incendiary'), 0, 0); B = join(room, LO('ar', 'dash'), 1, -6); C = join(room, LO('ar', 'dash'), 0, 6);
  use(room, A, BTN.sk1, 0, BTN.fire);
  check(B.hp < HEALTH.max && B.burn && C.hp === HEALTH.max, `소이탄: 앞의 적은 피해 + 화상, 뒤의 적은 멀쩡 (${B.hp.toFixed(0)})`);

  room = makeRoom([wall]); A = join(room, LO('akimbo', 'barrage'), 0, 0); B = join(room, LO('ar', 'dash'), 0, 3); C = join(room, LO('ar', 'dash'), 0, -6);
  use(room, A, BTN.sk1, ...Array(90).fill(0));
  check(Math.abs(HEALTH.max - B.hp - 24 * 5) < 1 && C.hp === HEALTH.max, `난사: 뒤에 있어도 맞고(탄 24발 = ${(HEALTH.max - B.hp).toFixed(0)}), 벽 너머는 안 맞는다`);

  room = makeRoom(); A = join(room, LO('knife', 'hookknife'), 0, 0); B = join(room, LO('ar', 'dash'), 0, -12);
  use(room, A, BTN.sk1);
  for (let i = 0; i < 60; i++) { tickProjectiles(room, DT); stepMove(B.ps, NO_MOVE, [], DT); }
  const gap = Math.hypot(B.ps.x - A.ps.x, B.ps.z - A.ps.z);
  check(B.hp === HEALTH.max - 30 && gap < 3, `단검: 맞은 적을 앞으로 끌어온다 (12m → ${gap.toFixed(1)}m)`);
  room = makeRoom(); A = join(room, LO('knife', 'hookknife'), 0, 0); B = join(room, LO('ar', 'dash'), 0, -18);
  use(room, A, BTN.sk1);
  for (let i = 0; i < 60; i++) { tickProjectiles(room, DT); stepMove(B.ps, NO_MOVE, [], DT); }
  const longGap = Math.hypot(B.ps.x - A.ps.x, B.ps.z - A.ps.z), pulled = 18 - longGap;
  check(pulled > 8.5 && pulled < 11.5 && longGap > 6, `단검: 먼 적은 최대 10m만 끌어온다 (18m → ${longGap.toFixed(1)}m)`);
  room = makeRoom(); A = join(room, LO('knife', 'hookknife'), 0, 0);
  use(room, A, BTN.sk1);
  const missCd = A.ps.sk[0].cd;
  for (let i = 0; i < 60; i++) tickProjectiles(room, DT);
  check(A.ps.st.noKnife === 0 && A.ps.sk[0].cd === missCd, '허공에서 최대 사거리에 닿으면 즉시 돌아오고 추가 대기·쿨타임이 없다');

  const pane = { minX: -1, maxX: 1, minY: 0, maxY: 3, minZ: -1.7, maxZ: -1.6, windowId: 7, noImpact: true };
  room = makeRoom([pane]); A = join(room, LO('knife', 'stealth'), 0, 0);
  let n = emitted.length; use(room, A, BTN.fire);
  check(!room.map.layout.colliders.some(c => c.windowId === 7) && emitted.slice(n).some(e => e.e === 'glass'), '일반 단검 베기도 창문을 깨뜨린다');
  room = makeRoom([{ ...pane }]); A = join(room, LO('knife', 'hookknife'), 0, 0);
  n = emitted.length; use(room, A, BTN.sk1); for (let i = 0; i < 3; i++) tickProjectiles(room, DT);
  check(!room.map.layout.colliders.some(c => c.windowId === 7) && emitted.slice(n).some(e => e.e === 'glass') && A.ps.st.noKnife === 0, '단검 투척도 창문을 깨고 즉시 돌아온다');
}

process.exit(failed() ? 1 : 0);
