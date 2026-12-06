// 큰 스킬 연출을 게임 상태에 잇는 곳: 서버 사건(난사·화상·던진 단검), 매 프레임 상태(위상 잔상·자세고정·화면 가장자리).
//   그림은 powerfx.js, 소리는 sfx.power. 판정은 하지 않는다.
import { PF } from '/shared/sim/config.js';
import { WEAPONS } from '/shared/weapons.js';
import { rayWorld } from '/shared/collision.js';
import { skillAt, bracing, launching } from '/shared/sim/firemodes.js';
import { camera, colliders } from './scene.js';
import { powerVfx } from './vfx.js';
import { POWER_COLORS } from './powerfx.js';
import { remotes } from './remotes.js';
import { sfx, audioAt, otherAt } from './sfx.js';
import { setStateFx } from './feedback.js';
import { me, isAlly } from './state.js';
import { V3 } from './util.js';

const _v = new V3(), _w = new V3();
let burnT = 0;

const feetOf = id => { if (id === me.id) return me.alive ? me.pos : null; const r = remotes.get(id); return r && r.alive && r.hasPos ? r.pos : null; };
// 던진 사람의 손: 나는 화면 오른쪽 아래, 남은 가슴 높이
const handOf = id => out => {
  if (id === me.id) return me.alive ? out.set(.3, -.32, -.8).applyQuaternion(camera.quaternion).add(camera.position) : null;
  const p = feetOf(id); return p ? out.copy(p).setY(p.y + 1.2) : null;
};

// 레일건: 광선이 벽에 들어가는 곳마다 불꽃
export function railShot(from, to, ally) {
  const d = _w.copy(to).sub(from); let left = d.length(); d.normalize();
  const dir = { x: d.x, y: d.y, z: d.z }, at = { x: from.x, y: from.y, z: from.z }, hits = [];
  while (left > .5 && hits.length < 6) {
    const h = rayWorld(at, dir, colliders, left);
    if (h.t >= left) break;
    hits.push(new V3(at.x + dir.x * h.t, at.y + dir.y * h.t, at.z + dir.z * h.t));
    const step = h.t + .7; at.x += dir.x * step; at.y += dir.y * step; at.z += dir.z * step; left -= step;
  }
  powerVfx.rail(from, to, ally, hits);
}
// 난사의 한 파동 (나·남 공통): 그림 + 총성 몇 발
export function barrageWave(center, radius, ally, wi, dist, pan, vol, id = null, last = false, getPos = null) {
  powerVfx.barrage(center, radius, ally);
  if (id !== null && getPos) powerVfx.barrageSpin(id, getPos, radius, ally, last ? .1 : .24); // 파동 사이를 이어 주는 회전 연출
  const w = WEAPONS[wi];
  if (w) { sfx.shot(w, dist, pan, vol * .8); sfx.shot(w, dist + 4, -pan, vol * .5); }
}
export const igniteSelf = t => { burnT = t; };

export function onPowerEvent(e) {
  switch (e.e) {
    case 'brg': {
      _v.fromArray(e.p); const a = otherAt(_v);
      sfx.withVoice(null, _v, () => barrageWave(_v, e.r, isAlly(e.team), e.w, a.dist, 0, a.k, e.id, !!e.last, () => feetOf(e.id)));
      break;
    }
    case 'burn': {
      const ally = isAlly(e.team);
      if (e.id === me.id) { igniteSelf(e.t); sfx.power('burn'); }
      else { powerVfx.burn(e.id, () => feetOf(e.id), e.t); const p = feetOf(e.id); if (p) { powerVfx.charge(_v.copy(p).setY(p.y + 1), ally ? 0xffa030 : 0xff5a20); const a = otherAt(p); sfx.power('burn', a.pan, a.att); } }
      break;
    }
    case 'kt': {
      const mine = e.by === me.id, ally = mine || isAlly(e.team), o = { x: e.o[0], y: e.o[1], z: e.o[2] }, d = { x: e.d[0], y: e.d[1], z: e.d[2] };
      powerVfx.dagger(e.id, e.o, e.d, e.v, handOf(e.by), ally, rayWorld(o, d, colliders, 40).t);
      if (!mine) { const a = otherAt(_v.fromArray(e.o)); sfx.power('knife', a.pan, a.att); const r = remotes.get(e.by); if (r) r.knifeGone = performance.now() + 4000; }
      break;
    }
    case 'kte': {
      powerVfx.daggerEnd(e.id, e.p, e.hit >= 0, e.back);
      const a = e.by === me.id ? audioAt(_v.fromArray(e.p)) : otherAt(_v.fromArray(e.p));
      sfx.power(e.hit >= 0 ? 'hooked' : 'knifemiss', a.pan, e.by === me.id || e.hit === me.id ? 1 : a.att);
      if (e.hit === me.id) { setStateFx('yank'); sfx.hurt(); }
      const r = remotes.get(e.by); if (r) r.knifeGone = performance.now() + e.back * 1000;
      break;
    }
  }
}

// 매 프레임: 지속되는 상태의 그림
export function updatePowers(dt) {
  const ps = me.ps, alive = me.alive && !!ps;
  const phase = alive && ps.st.phase > 0, brace = alive && !!bracing(ps, me.lo);
  if (phase) powerVfx.phaseTrail(me.id, me.pos, true, dt); // 내 화면에서는 가리지 않게 발밑 줄기만
  if (brace) powerVfx.braceAura(me.id, me.pos, me.yaw, true, dt);
  for (const r of remotes.values()) {
    if (!r.alive || !r.hasPos) continue;
    const ally = isAlly(r.team);
    if (r.flags & PF.phase) powerVfx.phaseTrail(r.id, r.pos, ally, dt, r.rig.soldier.root);
    if (r.flags & PF.brace) { powerVfx.braceAura(r.id, r.pos, r.yaw, ally, dt); if (!r.braced) powerVfx.brace(r.pos, ally, true); }
    else if (r.braced) powerVfx.brace(r.pos, ally, false);
    r.braced = !!(r.flags & PF.brace);
  }
  burnT = alive ? Math.max(0, burnT - dt) : 0;
  // 다음 사격이 바뀐 상태는 화면 아래 빛으로 (색 = 스킬)
  let armed = '';
  if (alive) {
    const sk = me.lo[ps.cur].skill, st = ps.st;
    if (st.rail > 0 && skillAt(me.lo, ps.cur, 'railgun')) armed = hex(POWER_COLORS.ally.main);
    else if (st.flame > 0 && skillAt(me.lo, ps.cur, 'incendiary')) armed = '#ff7a1a';
    else if (st.slug > 0 && skillAt(me.lo, ps.cur, 'slug')) armed = '#ffd27a';
    else if (launching(ps, me.lo)) armed = '#8dff5a';
    else if (ps.w[ps.cur].rouOn && sk?.effect === 'roulette') armed = '#ffc22e';
  }
  setStateFx(null, { phase, brace, burn: burnT > 0, armed });
}
const hex = n => `#${n.toString(16).padStart(6, '0')}`;
export function clearPowers() { burnT = 0; setStateFx(null, { phase: false, brace: false, burn: false, armed: '' }); }
