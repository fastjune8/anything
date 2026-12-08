// 큰 스킬 연출을 게임 상태에 잇는 곳: 서버 사건(난사·화상·던진 단검), 매 프레임 상태(위상 잔상·자세고정·화면 가장자리).
//   그림은 powerfx.js, 소리는 sfx.power. 판정은 하지 않는다.
import { PF } from '/shared/sim/config.js';
import { WEAPONS } from '/shared/weapons.js';
import { getSkill } from '/shared/skills.js';
import { momentumOf } from '/shared/sim/player.js';
import { rayWorld } from '/shared/collision.js';
import { skillAt, bracing, launching } from '/shared/sim/firemodes.js';
import { camera, colliders } from './scene.js';
import { powerVfx, sigVfx } from './vfx.js';
import { POWER_COLORS } from './powerfx.js';
import { remotes } from './remotes.js';
import { sfx, audioAt, otherAt } from './sfx.js';
import { setStateFx, setSigScreen, sigPulse } from './feedback.js';
import { me, isAlly } from './state.js';
import { V3 } from './util.js';

const _v = new V3(), _w = new V3(), _h = new V3(), _u = new V3(), DOWN = { x: 0, y: -1, z: 0 };
let burnT = 0, bleedT = 0, wasOver = false, wasCharge = false, wasStealth = false, wasPhase = false;

const feetOf = id => { if (id === me.id) return me.alive ? me.pos : null; const r = remotes.get(id); return r && r.alive && r.hasPos ? r.pos : null; };
// 던진 사람의 손: 나는 화면 오른쪽 아래, 남은 가슴 높이
const handOf = id => out => {
  if (id === me.id) return me.alive ? out.set(.3, -.32, -.8).applyQuaternion(camera.quaternion).add(camera.position) : null;
  const p = feetOf(id); return p ? out.copy(p).setY(p.y + 1.2) : null;
};

// 시그니처 연출(sigfx.js)이 쓰는 것들
export const feetFn = id => out => { const p = feetOf(id); return p ? out.copy(p) : null; };
export const handAt = (id, out) => handOf(id)(out);
// 남이 지금 들고 있는 무기의 스킬 (로드아웃은 { id, skill } 원본)
export function remoteSkill(r) { const w = r && WEAPONS[r.weapon], raw = w && r.lo?.find(l => l?.id === w.id); return raw ? getSkill(raw.skill) : null; }
// 남의 과열 정도: 서버와 같은 식으로 발사마다 쌓고 (shared/sim/player.js) updatePowers 에서 식힌다. 반환: 막 과열됐나
export function remoteHeat(r, sk) {
  r.heat = Math.min(1, (r.heat || 0) + sk.heat); r.heatT = 0;
  if (r.heat >= 1 && !r.over) { r.over = true; return true; }
  return false;
}
export const bleedSelf = t => { bleedT = t; };
// 소이탄: 불길 + 불길이 지나간 바닥에 잠깐 남는 불 (바닥은 아래로 쏜 광선으로 찾는다)
export function flameShot(origin, aim, range, angle) {
  powerVfx.flame(origin, aim, range, angle);
  const d = _u.copy(aim).normalize(), pts = [], side = _h.set(-d.z, 0, d.x).normalize(), tan = Math.tan(angle * Math.PI / 180);
  for (const k of [.3, .5, .7, .9]) {
    const lat = (Math.random() * 2 - 1) * tan * range * k * .7, o = { x: origin.x + d.x * range * k + side.x * lat, y: origin.y + d.y * range * k + .2, z: origin.z + d.z * range * k + side.z * lat };
    const far = Math.hypot(o.x - origin.x, o.y - origin.y, o.z - origin.z);
    if (rayWorld(origin, norm(o, origin), colliders, far).t < far - .1) continue; // 벽 너머는 건너뛴다
    const h = rayWorld(o, DOWN, colliders, 4);
    if (h.t < 4) pts.push(new V3(o.x, o.y - h.t + .02, o.z));
  }
  sigVfx.groundFire(pts);
}
const norm = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z, l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l }; };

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
export function barrageWave(center, radius, ally, wi, dist, pan, vol) {
  powerVfx.barrage(center, radius, ally);
  const w = WEAPONS[wi];
  if (w) { sfx.shot(w, dist, pan, vol * .8); sfx.shot(w, dist + 4, -pan, vol * .5); }
}
export const igniteSelf = t => { burnT = t; };

export function onPowerEvent(e) {
  switch (e.e) {
    case 'brg': {
      _v.fromArray(e.p); const a = otherAt(_v);
      sfx.withVoice(null, _v, () => barrageWave(_v, e.r, isAlly(e.team), e.w, a.dist, 0, a.k));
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
  else if (wasPhase && alive) powerVfx.phaseEnd(me.id, me.pos, true);
  wasPhase = phase;
  if (brace) powerVfx.braceAura(me.id, me.pos, me.yaw, true, dt);
  // 내 패시브·지속 상태의 시그니처 연출 (발밑만 — 내 화면을 가리지 않게) + 화면 가장자리
  const msk = alive ? me.lo[ps.cur]?.skill : null, eff = msk?.effect, ws = alive ? ps.w[ps.cur] : null;
  _u.set(ps?.vx || 0, ps?.vy || 0, ps?.vz || 0);
  if (eff === 'sprint' && ps.sprinting) sigVfx.sprintTick(me.id, me.pos, _u, dt);
  const mom = eff === 'momentum' ? momentumOf(ps, msk) : 0;
  if (mom) sigVfx.momentumTick(me.id, me.pos, _u, mom, dt, true);
  const over = eff === 'overheat' && !!ws.over, charged = eff === 'charge' && ws.idle >= msk.wait && ps.drawT <= 0;
  if (over && !wasOver) { sigVfx.overheatVent(handAt(me.id, _h), camera.getWorldDirection(_w), true); sigPulse('vent'); sfx.mech('dry', .5); }
  if (charged && !wasCharge) { sigVfx.chargeReady(handAt(me.id, _h)); sfx.mech('bolt', .5); }
  const stealth = alive && ps.st.stealth > 0;
  if (wasStealth && !stealth) sigPulse('unveil');
  wasOver = over; wasCharge = charged; wasStealth = stealth;
  bleedT = alive ? Math.max(0, bleedT - dt) : 0;
  setSigScreen({ adren: alive && ps.st.adren > 0, stealth, heat: eff === 'overheat' ? ws.heat : 0, over, mom, sprint: eff === 'sprint' && !!ps.sprinting, charge: charged, bleed: bleedT > 0 });
  for (const r of remotes.values()) {
    if (!r.alive || !r.hasPos) { r.stealthed = r.phased = false; continue; }
    const ally = isAlly(r.team), rsk = remoteSkill(r), reff = rsk?.effect;
    if (reff === 'sprint' && (r.flags & PF.sprint)) sigVfx.sprintTick(r.id, r.pos, r.vel, dt);
    if (reff === 'momentum') sigVfx.momentumTick(r.id, r.pos, r.vel, Math.min(1, Math.max(0, (Math.hypot(r.vel.x, r.vel.z) - 2) / ((rsk.speed || 11) - 2))), dt);
    if (reff === 'charge' && performance.now() - r.shotAt > rsk.wait * 1000) sigVfx.chargeTick(r.id, handAt(r.id, _h), dt);
    if (reff === 'overheat' && r.heat > 0) { r.heatT += dt; if (r.heatT >= rsk.coolDelay || r.over) r.heat = Math.max(0, r.heat - rsk.cool * dt); if (r.over && r.heat <= 0) r.over = false; }
    if (r.flags & PF.dr) sigVfx.slashTick(r.id, _h.copy(r.pos).setY(r.pos.y + 1), r.vel, dt);
    const st = !!(r.flags & PF.stealth), ph = !!(r.flags & PF.phase);
    if (r.stealthed && !st) sigVfx.stealthEnd(r.pos);
    if (st && ally) sigVfx.stealthTick(r.id, r.pos, dt);
    if (r.phased && !ph) powerVfx.phaseEnd(r.id, r.pos, ally, r.rig.soldier.root);
    r.stealthed = st; r.phased = ph;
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
    else if (st.bs > 0) armed = '#ffd36b'; // 백스텝: 다음 한 발 2배
    else if (st.shove > 0) armed = '#ff8a2a'; // 넉백: 다음 사격이 밀어낸다
    else if (st.flame > 0 && skillAt(me.lo, ps.cur, 'incendiary')) armed = '#ff7a1a';
    else if (st.slug > 0 && skillAt(me.lo, ps.cur, 'slug')) armed = '#ffd27a';
    else if (launching(ps, me.lo)) armed = '#8dff5a';
    else if (ps.w[ps.cur].rouOn && sk?.effect === 'roulette') armed = '#ffc22e';
  }
  setStateFx(null, { phase, brace, burn: burnT > 0, armed });
}
const hex = n => `#${n.toString(16).padStart(6, '0')}`;
export function clearPowers() { burnT = bleedT = 0; wasOver = wasCharge = wasStealth = wasPhase = false; setSigScreen(null); setStateFx(null, { phase: false, brace: false, burn: false, armed: '' }); }
