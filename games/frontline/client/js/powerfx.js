// 총기 스킬의 연출: 레일건·슬러그, 화염과 화상, 난사, 유탄 폭발, 던진 단검과 사슬, 위상 잔상, 자세고정 말뚝.
//   부품은 fxkit.js. 판정은 서버·shared/sim 몫이고 여기는 그림만 그린다. 모든 THREE 객체는 돌려쓴다 (clear 로 비우고 dispose 로 해제).
//   만드는 원칙: 매끈한 고리·둥근 빛 덩어리를 쓰지 않는다. 짧고 센 첫 순간 → 불티·파편 → 오래 남는 연기와 자국.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { spinAngle } from './barragespin.js';
import { rand, rgb, PUFF, DECAL, puffPool, streakPool, chipPool, decalPool, beamPool } from './fxkit.js';

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
export const POWER_COLORS = { ally: { main: 0x45d9ff, deep: 0x1767c8, pale: 0xcdf3ff }, enemy: { main: 0xff6a45, deep: 0xb32414, pale: 0xffdcc8 } };
const colors = ally => (ally ? POWER_COLORS.ally : POWER_COLORS.enemy);
const STONE = [0x9a958a, 0x77726a, 0x55514b], DUST = 0xb9b2a4, SOOT = 0x2c2724, BRASS = 0xd9a842;
const pick = list => list[Math.floor(Math.random() * list.length)];

export function createPowerVfx(scene) {
  const puffs = puffPool(scene, 700), sparks = streakPool(scene, 900), chips = chipPool(scene, 220), decals = decalPool(scene, 32), beams = beamPool(scene, 40);
  const lights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 24, 2); scene.add(l); return { l, peak: 0, age: 0, life: 0 }; });
  let lightNext = 0, time = 0;
  const a = V(), q = new THREE.Quaternion();

  // ───── 공통 동작 ─────
  function light(p, color, peak, life) {
    const s = lights[lightNext]; lightNext = (lightNext + 1) % lights.length;
    s.l.position.copy(p); s.l.color.setHex(color); s.peak = peak; s.age = 0; s.life = life; s.l.intensity = peak;
  }
  const flare = (p, color, size, life = .08) => puffs.emit(p.x, p.y, p.z, 0, 0, 0, { kind: PUFF.flare, color, size, grow: size * 1.35, life, drag: 0, spin: 0 });
  // dir 쪽 원뿔로 튀는 불티 (cone 0 = 곧게, 1 = 반구 가까이, 크면 사방)
  function spray(p, dir, color, count, speed, cone, o = {}) {
    for (let i = 0; i < count; i++) {
      let x = dir.x + rand(-cone, cone), y = dir.y + rand(-cone, cone), z = dir.z + rand(-cone, cone);
      const k = speed * rand(.3, 1) / (Math.hypot(x, y, z) || 1);
      sparks.emit(p.x, p.y, p.z, x * k, y * k, z * k, { color, width: rand(.012, .032), tail: rand(.02, .05), life: .35, ...o });
    }
  }
  function smoke(p, color, count, spread, size, o = {}) {
    for (let i = 0; i < count; i++) puffs.emit(p.x + rand(-.1, .1), p.y + rand(-.1, .1), p.z + rand(-.1, .1), rand(-spread, spread), rand(-.2, spread), rand(-spread, spread), { color, size: size * rand(.6, 1.1), grow: size * rand(1.8, 2.8), life: .8, drag: 2.6, rise: .35, opacity: .55, ...o });
  }
  function rubble(p, dir, count, speed, floor, size = .05) {
    for (let i = 0; i < count; i++) chips.emit(p.x, p.y, p.z, (dir.x + rand(-.9, .9)) * speed * rand(.3, 1), (dir.y + rand(-.3, 1.1)) * speed * rand(.3, 1), (dir.z + rand(-.9, .9)) * speed * rand(.3, 1), { color: pick(STONE), size, life: rand(.5, 1.1), floor });
  }
  // 바닥을 따라 퍼지는 먼지 (고르지 않게)
  function skirt(p, radius, count, color = DUST, opacity = .5) {
    const start = rand(0, 6.3);
    for (let i = 0; i < count; i++) {
      const th = start + (i + rand(-.4, .4)) / count * Math.PI * 2, v = radius * rand(1.6, 3.4);
      puffs.emit(p.x + Math.cos(th) * .4, p.y + rand(.1, .3), p.z + Math.sin(th) * .4, Math.cos(th) * v, rand(0, .5), Math.sin(th) * v, { color, size: rand(.18, .34), grow: rand(.7, 1.25), life: rand(.55, 1), drag: 4.2, rise: .25, opacity });
    }
  }
  // 벽에 맞은 자리: 광선이 오던 쪽의 가장 가까운 축을 벽면의 방향으로 본다 (맵의 벽은 대부분 축에 맞춰 서 있다)
  const wallNormal = dir => { const x = Math.abs(dir.x), y = Math.abs(dir.y), z = Math.abs(dir.z); return x >= y && x >= z ? V().set(-Math.sign(dir.x), 0, 0) : y >= z ? V().set(0, -Math.sign(dir.y), 0) : V().set(0, 0, -Math.sign(dir.z)); };

  // ───── 레일건: 흰 심이 번쩍 → 꺾이는 전기 → 광선 자리에 남아 갈라지는 잔광. 뚫은 벽마다 불티·그을음·부스러기 ─────
  function rail(from, to, ally, hits = []) {
    const c = colors(ally), dir = V().copy(to).sub(from), len = dir.length(); if (len < .1) return;
    dir.divideScalar(len);
    const back = V().copy(dir).negate();
    beams.emit(from, to, { color: c.main, width: .32, life: .26, taper: .85, cover: .75 });
    beams.emit(from, to, { color: c.pale, width: .075, life: .55, taper: .7, white: 1, cover: .8 });
    for (let i = 0; i < 3; i++) beams.emit(from, to, { color: i ? c.main : c.pale, width: .028, life: rand(.28, .55), jitter: rand(.22, .5), spread: 1.2, erode: .75, taper: .4, cover: .65 });
    beams.emit(from, to, { color: c.deep, width: .2, life: 1.3, jitter: .09, spread: 3.5, erode: .95, taper: -1.1, white: .15, cover: .65, opacity: .75 });
    const p = V(), n = Math.min(70, Math.ceil(len * 1.6));
    for (let i = 0; i < n; i++) {
      p.copy(from).addScaledVector(dir, rand(.6, len));
      sparks.emit(p.x, p.y, p.z, rand(-1.6, 1.6), rand(-1, 1.6), rand(-1.6, 1.6), { color: c.main, width: .012, tail: .05, life: rand(.2, .65), grav: 3.5, drag: 2 });
    }
    flare(from, c.main, .42, .09); spray(from, dir, c.pale, 10, 9, .5, { life: .18 });
    for (const h of hits) {
      const normal = wallNormal(dir);
      decals.stamp(h, normal, { size: .34, life: 7, ember: c.main });
      flare(h, c.main, .55, .11); spray(h, back, c.pale, 16, 8, .9); spray(h, dir, c.main, 10, 11, .35);
      rubble(h, normal, 6, 4, -1e9, .04); smoke(h, DUST, 3, .7, .22, { opacity: .5 });
    }
    flare(to, c.main, .8, .12); spray(to, back, c.pale, 18, 9, 1); smoke(to, DUST, 3, .8, .3);
    light(from, c.main, 90, .18); light(to, c.main, 70, .3);
  }

  // ───── 슬러그: 짧고 굵은 탄도 + 총구 옆으로 터지는 연기 + 착탄에서 부서지는 조각 ─────
  function slug(from, to) {
    const dir = V().copy(to).sub(from).normalize(), len = from.distanceTo(to), back = V().copy(dir).negate();
    beams.emit(from, to, { color: 0xffb347, width: .075, life: .11, taper: .8, cover: .7 });
    beams.emit(from, to, { color: DUST, width: .09, life: .55, jitter: .05, spread: 4, erode: 1, taper: -1.6, white: 0, cover: .6, opacity: .4 });
    const side = V().crossVectors(dir, Math.abs(dir.y) > .95 ? a.set(1, 0, 0) : UP).normalize(), muzzle = V().copy(from).addScaledVector(dir, .35);
    flare(muzzle, 0xff9a2e, .36, .07); spray(muzzle, dir, 0xffc766, 14, 14, .4, { life: .16 });
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) puffs.emit(muzzle.x, muzzle.y, muzzle.z, side.x * k * rand(1, 3) + dir.x, rand(-.1, .5), side.z * k * rand(1, 3) + dir.z, { color: 0xcfc8ba, size: .07, grow: rand(.3, .5), life: .5, drag: 4, opacity: .5 });
    if (len < .6) return;
    flare(to, 0xffa23a, .5, .09); spray(to, back, 0xffd9a0, 26, 10, .85, { life: .45 });
    rubble(to, back, 9, 4.5, to.y - 1.2, .05); smoke(to, DUST, 6, 1.4, .26); decals.stamp(to, wallNormal(dir), { size: .24, life: 5 });
    light(muzzle, 0xffa040, 55, .12); light(to, 0xffa040, 30, .15);
  }
  // 러시안 룰렛의 실탄: 금빛 탄도 한 줄과 총구·착탄의 번쩍임
  function lucky(from, to) {
    const back = V().copy(from).sub(to).normalize();
    beams.emit(from, to, { color: 0xffc22e, width: .05, life: .2, taper: .8, cover: .75 });
    beams.emit(from, to, { color: 0xff8a1a, width: .035, life: .35, jitter: .04, spread: 3, erode: 1, white: .2, opacity: .7 });
    flare(from, 0xffb428, .26, .08); flare(to, 0xffc22e, .5, .13); spray(to, back, 0xffd75e, 22, 8, .8, { life: .45 });
    smoke(to, 0x6b5f4c, 3, .8, .16); light(from, 0xffc040, 40, .12);
  }

  // ───── 소이탄: 총구에서 뿜어 나가는 불길(0.16초 동안 이어진다) + 튀는 불씨 + 뒤따르는 검은 연기 ─────
  function flame(origin, aim, range, angle) {
    const dir = V().copy(aim).normalize(), side = V().crossVectors(dir, Math.abs(dir.y) > .95 ? a.set(1, 0, 0) : UP).normalize(), up = V().crossVectors(side, dir);
    const tan = Math.tan(angle * Math.PI / 180), v = V(), o = V().copy(origin).addScaledVector(dir, .45);
    const aimed = (spread, speed) => { const r = Math.sqrt(Math.random()) * tan * spread, th = rand(0, 6.283); return v.copy(dir).addScaledVector(side, Math.cos(th) * r).addScaledVector(up, Math.sin(th) * r * .7).normalize().multiplyScalar(speed); };
    const drag = 4.2, jet = (count, fn) => { for (let i = 0; i < count; i++) fn(i / count); };
    jet(58, k => { aimed(.95, range * drag * rand(.45, 1.02)); puffs.emit(o.x, o.y, o.z, v.x, v.y, v.z, { kind: PUFF.fire, color: pick([0xff5a0a, 0xff7410, 0xd93606]), size: .07, grow: rand(.28, 1), life: rand(.28, .58), drag, rise: 1.6, delay: k * .16 }); });
    jet(14, k => { aimed(.7, range * drag * rand(.6, 1)); puffs.emit(o.x, o.y, o.z, v.x, v.y, v.z, { color: SOOT, size: .15, grow: rand(.8, 1.4), life: rand(.8, 1.3), drag, rise: 1.5, opacity: .42, delay: .1 + k * .2 }); });
    for (let i = 0; i < 55; i++) { aimed(1.15, range * rand(1.2, 3.4)); sparks.emit(o.x, o.y, o.z, v.x, v.y + rand(0, 1.5), v.z, { color: pick([0xffb02e, 0xff6a10]), width: rand(.01, .024), tail: .03, life: rand(.35, .9), grav: 6, drag: 2.4, floor: origin.y - 1.45 }); }
    flare(o, 0xff7a14, .45, .1);
    light(v.copy(origin).addScaledVector(dir, 2), 0xff7a1a, 130, .45); light(v.copy(origin).addScaledVector(dir, range * .65), 0xff5200, 80, .65);
  }

  // ───── 화상: 몸에 붙어 타는 작은 불길과 불씨, 위로 오르는 연기 ─────
  const burns = new Map(); // id → { at, t, acc }
  function burn(id, at, dur) { burns.set(id, { at, t: dur, acc: 0 }); }
  function stopBurn(id) { burns.delete(id); }
  function updateBurns(dt) {
    for (const [id, f] of burns) {
      f.t -= dt; const p = f.at();
      if (f.t <= 0 || !p) { burns.delete(id); continue; }
      f.acc += dt * 46;
      for (; f.acc >= 1; f.acc--) {
        const th = rand(0, 6.283), r = rand(.08, .26), y = pick([rand(.2, .7), rand(.7, 1.45)]);
        puffs.emit(p.x + Math.cos(th) * r, p.y + y, p.z + Math.sin(th) * r, rand(-.15, .15), rand(.5, 1.1), rand(-.15, .15), { kind: PUFF.fire, color: 0xe8480a, size: rand(.18, .32), grow: .08, life: rand(.32, .55), drag: 1, rise: 2.2, rot: rand(-.25, .25), spin: 0 });
        if (Math.random() < .35) sparks.emit(p.x, p.y + y, p.z, rand(-.8, .8), rand(1, 2.6), rand(-.8, .8), { color: 0xffa028, width: .012, tail: .045, life: .55, grav: -.5, drag: 1.4 });
        if (Math.random() < .16) puffs.emit(p.x + rand(-.15, .15), p.y + 1.65, p.z + rand(-.15, .15), rand(-.2, .2), rand(.6, 1.1), rand(-.2, .2), { color: SOOT, size: .12, grow: .5, life: 1, drag: .8, rise: .4, opacity: .26 });
      }
    }
  }

  // ───── 난사 (사미라 궁 식): 몸이 빙글 돌며 쉬지 않고 쏜다 — 도는 방향으로 탄 줄기가 소용돌이 모양을 그리고, 총구에는 불꽃이 연달아 터지고, 탄피가 쏟아진다 ─────
  //   파동(barrage)은 탄이 나가는 순간마다 터지는 한 번의 충격, 회전(barrageSpin)은 파동 사이사이를 이어 주는 연속된 연출
  const spins = new Map(), OMEGA = 12.5, TAU = Math.PI * 2; // 초당 약 2바퀴
  function barrage(center, radius, ally) {
    const c = colors(ally), o = V().copy(center); o.y += 1.15;
    const p = V(), d = V();
    for (let i = 0; i < 10; i++) { // 사방으로 한 번 퍼지는 충격 (회전 줄기 사이를 메운다)
      const th = (i + rand(-.35, .35)) / 10 * TAU, cx = Math.cos(th), cz = Math.sin(th), speed = rand(48, 70);
      d.set(cx, rand(-.1, .075), cz).normalize(); p.copy(o).addScaledVector(d, .7);
      sparks.emit(p.x, p.y, p.z, d.x * speed, d.y * speed, d.z * speed, { color: i % 3 ? 0xffb545 : c.main, width: .04, tail: .05, life: radius / speed * 1.1, grav: 0, drag: 0, floor: center.y });
    }
    skirt(center, radius * .5, 5, DUST, .18);
    light(o, 0xffaa48, 70, .14);
  }
  // id 의 난사 회전을 시작·이어 간다. getPos = 지금 발밑 자리, hold = 다음 파동까지 이어 갈 시간(초)
  function barrageSpin(id, getPos, radius, ally, hold) {
    let s = spins.get(id);
    if (!s) { s = { ang: rand(0, TAU), acc: 0, n: 0, light: 0, dead: false }; spins.set(id, s); spinAngle.set(id, s.ang); }
    Object.assign(s, { getPos, radius, ally, until: time + hold, dead: false });
  }
  function updateSpins(dt) {
    for (const [id, s] of spins) {
      const run = time < s.until && !s.dead, at = s.getPos();
      if (!at) { spins.delete(id); spinAngle.delete(id); continue; }
      if (run) s.ang += OMEGA * dt;
      else { // 끝: 가장 가까운 한 바퀴 지점으로 부드럽게 멈춘다 (몸이 갑자기 돌아가지 않게)
        const goal = Math.ceil(s.ang / TAU) * TAU, step = Math.max(OMEGA * dt * .8, 0);
        s.ang = Math.min(goal, s.ang + step);
        if (s.ang >= goal - 1e-4) { spins.delete(id); spinAngle.delete(id); continue; }
      }
      spinAngle.set(id, s.ang);
      if (!run) continue;
      const c = colors(s.ally), yawBase = s.ang, o = V().copy(at); o.y += 1.12;
      s.acc += dt * 150;
      for (; s.acc >= 1; s.acc--) {
        const n = s.n++;
        const th = yawBase - rand(0, OMEGA * dt), d = V().set(-Math.sin(th), rand(-.07, .05), -Math.cos(th)).normalize(), muzzle = V().copy(o).addScaledVector(d, .75), speed = rand(60, 84);
        sparks.emit(muzzle.x, muzzle.y, muzzle.z, d.x * speed, d.y * speed, d.z * speed, { color: n % 3 ? 0xffc060 : c.main, width: .05, tail: .13, life: s.radius / speed * 1.15, grav: 0, drag: 0, floor: at.y });
        if (n % 2 === 0) beams.emit(muzzle, V().copy(o).addScaledVector(d, s.radius * rand(.6, 1)), { color: c.main, width: .02, life: rand(.09, .16), erode: .8, white: .7, cover: .8, opacity: .7 });
        if (n % 2 === 1) puffs.emit(muzzle.x, muzzle.y, muzzle.z, 0, 0, 0, { kind: PUFF.flare, color: 0xffa83a, size: rand(.3, .5), grow: .7, life: .06, drag: 0, spin: 0 });
        if (n % 5 === 0) chips.emit(o.x + d.x * .4, o.y - .1, o.z + d.z * .4, -d.z * rand(2, 3.5) + rand(-.5, .5), rand(1.5, 3), d.x * rand(2, 3.5) + rand(-.5, .5), { color: BRASS, size: .014, long: 2.8, life: 1.1, floor: at.y });
      }
      // 발밑에서 도는 불꽃 고리: 시선이 가리키는 방향의 바닥을 쓸고 지나간다
      const gx = -Math.sin(yawBase), gz = -Math.cos(yawBase);
      sparks.emit(at.x + gx * s.radius * .55, at.y + .05, at.z + gz * s.radius * .55, gx * 3, rand(.6, 1.4), gz * 3, { color: c.main, width: .03, tail: .1, life: .3, grav: -4, drag: 1.2, floor: at.y });
      puffs.emit(at.x + gx * 1.1, at.y + .1, at.z + gz * 1.1, -gz * 1.2, .3, gx * 1.2, { color: DUST, size: .12, grow: .6, life: .35, drag: 1.4, opacity: .12 });
      s.light -= dt; if (s.light <= 0) { s.light = .07; light(V().set(o.x - Math.sin(yawBase) * 1.1, o.y, o.z - Math.cos(yawBase) * 1.1), 0xffaa44, 55, .1); }
    }
  }

  // ───── 폭발 (유탄): 섬광 → 불덩이 → 검은 연기 기둥, 파편·불티, 바닥 먼지와 그을음. floor = 바닥 높이 ─────
  function blast(p, radius, ally, floor = p.y) {
    const c = colors(ally), o = V().copy(p), ground = V().set(p.x, floor, p.z), near = p.y - floor < radius * .7, k = radius / 3.5;
    o.y = Math.max(o.y, floor + .35);
    flare(o, 0xffa530, 2.1 * k, .1);
    for (let i = 0; i < 26; i++) { a.set(rand(-1, 1), rand(-.25, 1), rand(-1, 1)).normalize().multiplyScalar(radius * rand(.6, 2.6)); puffs.emit(o.x, o.y, o.z, a.x, a.y, a.z, { kind: PUFF.fire, color: pick([0xff6a0a, 0xe04405]), size: .35 * k, grow: rand(1, 1.7) * k, life: rand(.32, .72), drag: 5, rise: 1.5, rot: rand(0, 6.3) }); }
    for (let i = 0; i < 18; i++) { a.set(rand(-1, 1), rand(-.1, 1.2), rand(-1, 1)).normalize().multiplyScalar(radius * rand(.5, 1.7)); puffs.emit(o.x, o.y, o.z, a.x, a.y, a.z, { color: pick([SOOT, 0x463d36, 0x5b524a]), size: .4 * k, grow: rand(1.1, 1.9) * k, life: rand(1.1, 2), drag: 3.4, rise: 1.1, opacity: .72, delay: rand(.05, .16) }); }
    spray(o, UP, 0xffd27a, 34, radius * 6, 1.4, { life: .6, grav: 20, floor }); spray(o, UP, c.main, 12, radius * 4.5, 1.2, { life: .4, floor });
    rubble(o, UP, 16, radius * 1.9, floor, .065);
    if (near) { skirt(ground, radius * .85, 18); decals.stamp(ground, UP, { size: radius * .55, life: 9 }); }
    light(o, 0xff8a28, 240, .35);
  }

  // ───── 시전: 몸을 타고 빠르게 감겨 오르는 가는 줄기 (다음 사격 강화·켜고 끄기·위상 진입) ─────
  function charge(p, color, up = true) {
    const sign = up ? 1 : -1;
    for (let i = 0; i < 18; i++) {
      const th = rand(0, 6.283), r = rand(.38, .62), y = sign > 0 ? rand(-.95, -.15) : rand(.15, .8);
      sparks.emit(p.x + Math.cos(th) * r, p.y + y, p.z + Math.sin(th) * r, -Math.sin(th) * 3 - Math.cos(th) * .8, sign * rand(2.4, 4.6), Math.cos(th) * 3 - Math.sin(th) * .8, { color, width: rand(.01, .022), tail: .06, life: .24, grav: 0, drag: 2.5 });
    }
    light(p, color, 22, .2);
  }

  // ───── 자세고정: 켜면 다리를 박아 넣는 충격(금·먼지·돌), 유지하는 동안 발 둘레에 말뚝 셋. 끄면 먼지만 ─────
  const stakeGeo = new THREE.CylinderGeometry(.028, .012, .42, 6), plateGeo = new THREE.BoxGeometry(.17, .035, .12);
  const steel = new THREE.MeshStandardMaterial({ color: 0x3b4047, metalness: .75, roughness: .42 });
  const anchors = new Map(); // id → { g, lamps, t(남은 시간), since }
  const ANGLES = [.62, -.62, Math.PI];
  function makeAnchor() {
    const g = new THREE.Group(), lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const legs = ANGLES.map(th => {
      const leg = new THREE.Group(); leg.position.set(-Math.sin(th) * .62, 0, -Math.cos(th) * .62); leg.rotation.y = th;
      const rod = new THREE.Mesh(stakeGeo, steel); rod.position.set(0, .17, .09); rod.rotation.x = -.55;
      const foot = new THREE.Mesh(plateGeo, steel); foot.position.set(0, .018, 0);
      const eye = new THREE.Mesh(plateGeo, lamp); eye.position.set(0, .042, 0); eye.scale.set(.45, .35, .35);
      leg.add(rod, foot, eye); leg.scale.setScalar(1.45); g.add(leg); return leg;
    });
    scene.add(g);
    return { g, legs, lamp, t: 0, since: 0 };
  }
  function brace(p, ally, on) {
    const o = V().copy(p); o.y += .03;
    if (on) { decals.stamp(o, UP, { kind: DECAL.crack, size: 1.15, life: 5 }); skirt(o, .95, 14); rubble(o, UP, 12, 3.2, p.y + .02, .045); light(o, colors(ally).main, 20, .22); }
    else skirt(o, .65, 8, DUST, .35);
  }
  function braceAura(id, p, yaw, ally, dt) {
    let s = anchors.get(id);
    if (!s) { s = makeAnchor(); anchors.set(id, s); }
    if (s.t <= 0) { s.since = 0; s.g.rotation.y = yaw; rgb(s.lamp.color, colors(ally).main).convertSRGBToLinear(); }
    s.t = .12; s.g.visible = true; s.g.position.set(p.x, p.y, p.z);
  }
  function updateAnchors(dt) {
    for (const s of anchors.values()) {
      if (s.t <= 0) continue;
      s.t -= dt; s.since += dt; s.g.visible = s.t > 0;
      const k = Math.min(1, s.since / .16); for (const leg of s.legs) leg.position.y = (1 - k * k) * .55; // 위에서 내리꽂힌다
    }
  }

  // ───── 위상 질주 (산데비스탄 식): 지나간 자리마다 그 순간의 몸 모양이 푸른 빛으로 얼어붙은 채 남고, 나이를 먹으며 분홍·보라로 번지고 가로 줄이 어긋나며 깜빡이다 사라진다 ─────
  const GHOST_SLOTS = 14, GHOST_LIFE = .85, GHOST_GAP = .05;
  const ghostMaterial = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, // 더해서 빛나게
    uniforms: { tint: { value: new THREE.Color() }, accent: { value: new THREE.Color() }, age: { value: 0 }, seed: { value: 0 } },
    vertexShader: `#include <skinning_pars_vertex>
      uniform float age,seed; varying vec3 vN,vV; varying float vY;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 w=modelMatrix*vec4(transformed,1.);vY=w.y;
        float row=floor(w.y*11.);float r=fract(sin(row*91.7+seed)*437.5)-.5;
        float burst=step(.8,fract(sin(row*13.1+seed*3.7+floor(age*9.))*911.3)); // 몇 줄만 크게 튄다 (글리치)
        float shift=r*(.06+smoothstep(.1,1.,age)*.35)+burst*r*.9*(1.-age);
        vec4 p=viewMatrix*w;p.x+=shift;vN=normalize(normalMatrix*objectNormal);vV=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform vec3 tint,accent; uniform float age,seed; varying vec3 vN,vV; varying float vY;
      void main(){
        float rim=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.4);
        float row=fract(sin(floor(vY*38.)*57.3+seed)*951.1);
        if(row<age*1.1-.3)discard;                                   // 줄 단위로 사라진다
        float line=.7+.3*step(.5,fract(vY*52.));                      // 주사선
        float flick=.55+.45*step(.3,fract(sin(floor(age*16.)*12.9+seed)*43758.5)); // 깜빡임
        vec3 col=mix(tint,accent,smoothstep(.15,.85,age+rim*.25));     // 푸른 → 분홍으로 번짐
        col=mix(col,vec3(1.),rim*.55*(1.-age));                       // 테두리는 하얗게 달아오른다
        float a=(.5+.9*rim)*line*flick*(1.-age*.8);
        gl_FragColor=vec4(col*a,a);}`,
  });
  const casts = new WeakMap(), ghosts = new Set(); // 몸(root)마다 잔상 몇 벌
  function makeGhost(source) {
    const g = cloneSkinned(source), material = ghostMaterial(), from = [], to = [];
    source.traverse(o => from.push(o)); g.traverse(o => to.push(o));
    for (const o of to) {
      if (o.isMesh) { o.material = material; o.castShadow = o.receiveShadow = false; o.frustumCulled = false; o.renderOrder = 4; }
      else if (o.isSprite || o.isPoints || o.isLine) o.layers.disableAll();
    }
    g.visible = false; scene.add(g);
    return { g, material, from, to, life: 0, age: 0 };
  }
  function stampGhost(source, color, accent) {
    let set = casts.get(source);
    if (!set) { set = { slots: [], next: 0 }; casts.set(source, set); }
    if (set.slots.length <= set.next) { set.slots.push(makeGhost(source)); ghosts.add(set.slots[set.next]); }
    const s = set.slots[set.next]; set.next = (set.next + 1) % GHOST_SLOTS;
    for (let i = 0; i < s.from.length; i++) { const f = s.from[i], t = s.to[i]; if (!t) continue; t.position.copy(f.position); t.quaternion.copy(f.quaternion); t.scale.copy(f.scale); t.visible = f.visible; }
    s.life = GHOST_LIFE; s.age = 0; s.g.visible = true;
    const u = s.material.uniforms; rgb(u.tint.value, color); rgb(u.accent.value, accent); u.age.value = 0; u.seed.value = rand(0, 50);
  }
  function updateGhosts(dt) {
    for (const s of ghosts) {
      if (s.life <= 0) continue;
      s.age += dt; const k = s.age / s.life;
      if (k >= 1) { s.life = 0; s.g.visible = false; continue; }
      s.material.uniforms.age.value = k;
    }
  }
  const trails = new Map(); // id → 다음 잔상까지
  const ACCENT = { ally: 0xff3fd0, enemy: 0xffd24a }; // 번져 가는 색: 아군 분홍, 적 노랑
  // source = 그 사람의 몸 (내 화면의 나는 없음 → 발밑을 스치는 줄기만)
  function phaseTrail(id, p, ally, dt, source = null) {
    const c = colors(ally), accent = ally ? ACCENT.ally : ACCENT.enemy;
    let t = (trails.get(id) || 0) - dt;
    if (t <= 0) {
      t = GHOST_GAP;
      if (source && source.visible) stampGhost(source, c.main, accent);
      for (let i = 0; i < (source ? 5 : 3); i++) sparks.emit(p.x + rand(-.4, .4), p.y + (source ? rand(.1, 1.8) : rand(.05, .35)), p.z + rand(-.4, .4), rand(-.3, .3), 0, rand(-.3, .3), { color: i % 2 ? accent : c.main, width: .014, tail: .6, life: .35, grav: -1, drag: 1 });
    }
    trails.set(id, t);
  }

  // ───── 던진 단검과 사슬 ─────
  const outline = new THREE.Shape();
  outline.moveTo(0, .34); outline.lineTo(.034, .25); outline.lineTo(.046, .08); outline.lineTo(.03, -.02); outline.lineTo(-.03, -.02); outline.lineTo(-.042, .06); outline.lineTo(-.022, .11); outline.lineTo(-.04, .16); outline.lineTo(-.03, .25);
  const bladeGeo = new THREE.ExtrudeGeometry(outline, { depth: .008, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 1 });
  bladeGeo.rotateX(-Math.PI / 2); bladeGeo.translate(0, .004, 0); // 날끝이 -z
  const gripGeo = new THREE.CylinderGeometry(.021, .021, .17, 8), pommelGeo = new THREE.TorusGeometry(.032, .009, 6, 12), linkGeo = new THREE.TorusGeometry(.034, .0085, 5, 10);
  linkGeo.scale(1, 1.5, 1); linkGeo.rotateX(Math.PI / 2); // 고리의 긴 쪽 = 사슬 방향(z)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: .85, roughness: .22, emissive: 0x2a3038 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: .8 });
  const chainMat = new THREE.MeshStandardMaterial({ color: 0x8a929c, metalness: .8, roughness: .38, emissive: 0x14181c });
  const daggers = Array.from({ length: 8 }, () => {
    const g = new THREE.Group(), blade = new THREE.Mesh(bladeGeo, bladeMat), grip = new THREE.Mesh(gripGeo, gripMat), pommel = new THREE.Mesh(pommelGeo, chainMat);
    blade.position.z = -.06; grip.rotation.x = Math.PI / 2; grip.position.z = .125; pommel.position.z = .235; pommel.rotation.y = Math.PI / 2;
    g.add(blade, grip, pommel); g.visible = false; scene.add(g);
    const links = new THREE.InstancedMesh(linkGeo, chainMat, 150); links.visible = false; links.frustumCulled = false; scene.add(links);
    return { g, links, id: null, o: V(), d: V(), p: V(), last: V(), v: 40, t: 0, end: null, back: 0, total: 0, owner: null, ally: true, spin: 0, stop: Infinity, hit: false };
  });
  let daggerNext = 0;
  // owner(out) = 던진 사람의 손 위치, stop = 벽까지 거리 (부르는 쪽이 계산)
  function dagger(id, o, dir, speed, owner, ally, stop = 20) {
    const s = daggers[daggerNext]; daggerNext = (daggerNext + 1) % daggers.length;
    s.id = id; s.o.set(o[0], o[1], o[2]); s.d.set(dir[0], dir[1], dir[2]).normalize(); s.p.copy(s.o); s.last.copy(s.o); s.v = speed; s.t = 0; s.end = null; s.owner = owner; s.ally = ally; s.stop = stop; s.spin = 0; s.hit = false;
    s.g.visible = true; s.links.visible = true;
  }
  function daggerEnd(id, p, hit, back) {
    const s = daggers.find(x => x.id === id); if (!s) return;
    const c = colors(s.ally), against = V().copy(s.d).negate();
    // 서버의 back=0은 판정상 즉시 회수라는 뜻이다. 화면에서는 단검이 손으로 돌아오는 짧은 궤적을 보여 준다.
    const returnTime = back > 0 ? back : .3;
    s.end = V().set(p[0], p[1], p[2]); s.p.copy(s.end); s.back = s.total = returnTime; s.hit = hit;
    if (hit) { flare(s.end, c.main, .42, .09); spray(s.end, against, c.pale, 18, 7, .9, { life: .35 }); spray(s.end, s.d, c.main, 10, 6, .5); light(s.end, c.main, 40, .2); }
    else { spray(s.end, against, 0xffe2a8, 14, 6, .8, { life: .3 }); rubble(s.end, against, 5, 3, s.end.y - 1.5, .035); smoke(s.end, DUST, 3, .6, .14); }
  }
  const m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), p2 = V(), prevLink = V(), along = V(), hand = V(), spinQ = new THREE.Quaternion(), FORWARD = new THREE.Vector3(0, 0, 1);
  function updateDaggers(dt) {
    for (const s of daggers) {
      if (s.id === null) continue;
      const c = colors(s.ally), at = s.owner?.(hand);
      s.t += dt; s.last.copy(s.p);
      if (!s.end) {
        const flown = Math.min(s.stop, s.v * s.t); s.p.copy(s.o).addScaledVector(s.d, flown); s.spin += dt * 30;
        if (s.p.distanceToSquared(s.last) > .01) beams.emit(s.last, s.p, { color: c.pale, width: .05, life: .13, taper: .9, white: .8, cover: .4, opacity: .55 });
        if (s.t > 2) { s.end = V().copy(s.p); s.back = s.total = .3; }
      } else {
        s.back -= dt;
        const fly = Math.min(.45, s.total), k = 1 - Math.min(1, Math.max(0, s.back) / fly); // 마지막 순간에 손으로 날아온다
        if (at) s.p.lerpVectors(s.end, at, k * k);
        s.spin += dt * (k > 0 ? 36 : 0);
        if (s.back <= 0 || !at) { if (at) spray(at, UP, c.pale, 5, 2.5, 1, { life: .16 }); s.id = null; s.g.visible = s.links.visible = false; continue; }
      }
      const near = at ? Math.min(1, .2 + at.distanceTo(s.p) / 3) : 1; // 손 가까이서는 화면을 가리지 않게 작게
      s.g.scale.setScalar(1.15 * near); s.g.position.copy(s.p); q.setFromUnitVectors(a.set(0, 0, -1), s.d); s.g.quaternion.copy(q); s.g.rotateZ(s.spin);
      // 사슬: 손에서 단검까지 맞물린 고리 (살짝 처지고, 팽팽해질수록 곧아진다)
      const len = at ? at.distanceTo(s.p) : 0, n = Math.min(150, Math.floor(len / .082)), sag = s.end && !s.hit ? .4 : .05;
      if (at) prevLink.copy(at);
      for (let i = 0; i < n; i++) {
        const k = (i + 1) / (n + 1); p2.lerpVectors(at, s.p, k);
        p2.y -= Math.sin(k * Math.PI) * sag; p2.x += Math.sin(k * 26 + time * 24) * .016 * Math.sin(k * Math.PI);
        along.copy(p2).sub(prevLink).normalize(); prevLink.copy(p2);
        q.setFromUnitVectors(FORWARD, along).multiply(spinQ.setFromAxisAngle(FORWARD, i % 2 ? Math.PI / 2 : 0));
        s.links.setMatrixAt(i, m4.compose(p2, q, one));
      }
      s.links.count = n; s.links.instanceMatrix.needsUpdate = true;
    }
  }

  function update(dt) {
    time += dt;
    updateBurns(dt); updateSpins(dt); updateDaggers(dt); updateAnchors(dt); updateGhosts(dt);
    puffs.update(dt); sparks.update(dt); chips.update(dt); decals.update(dt); beams.update(dt);
    for (const s of lights) { if (!s.life) continue; s.age += dt; const k = s.age / s.life; if (k >= 1) { s.life = 0; s.l.intensity = 0; } else s.l.intensity = s.peak * (1 - k) * (1 - k); }
  }
  function clear() {
    puffs.clear(); sparks.clear(); chips.clear(); decals.clear(); beams.clear(); burns.clear(); trails.clear(); spins.clear(); spinAngle.clear();
    for (const s of ghosts) { s.life = 0; s.g.visible = false; }
    for (const s of anchors.values()) { s.t = 0; s.g.visible = false; }
    for (const s of daggers) { s.id = null; s.g.visible = s.links.visible = false; }
    for (const s of lights) { s.life = 0; s.l.intensity = 0; }
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true; clear(); puffs.dispose(); sparks.dispose(); chips.dispose(); decals.dispose(); beams.dispose();
    for (const s of ghosts) { scene.remove(s.g); s.material.dispose(); } ghosts.clear();
    for (const s of anchors.values()) { scene.remove(s.g); s.lamp.dispose(); } anchors.clear();
    for (const s of daggers) { scene.remove(s.g, s.links); s.links.dispose(); }
    for (const x of [stakeGeo, plateGeo, steel, bladeGeo, gripGeo, pommelGeo, linkGeo, bladeMat, gripMat, chainMat]) x.dispose();
    for (const s of lights) { scene.remove(s.l); s.l.dispose(); }
  }
  const stats = () => ({ puffs: puffs.count(), sparks: sparks.count(), chips: chips.count(), decals: decals.count(), beams: beams.count(), ghosts: [...ghosts].filter(s => s.life > 0).length, burns: burns.size, daggers: daggers.filter(s => s.id !== null).length });
  return { rail, slug, lucky, flame, burn, stopBurn, barrage, barrageSpin, blast, charge, brace, phaseTrail, braceAura, dagger, daggerEnd, update, clear, dispose, stats };
}
