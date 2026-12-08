// 스킬마다 한눈에 읽히는 "시그니처" 연출 (발로란트 요원 스킬을 참고했다. 각 스킬 옆 주석이 레퍼런스).
//   원칙은 powerfx.js 와 같다: 짧고 센 첫 순간(섬광·문양) → 날아가는 불티·파편 → 오래 남는 연기·자국. 매끈한 고리 대신 노이즈로 끊긴 문양.
//   색은 스킬마다 고정이다(요원 색처럼 스킬을 알아보게). 판정은 하지 않는다. 모든 THREE 객체는 처음에 만들어 돌려쓴다.
//   부품은 fxkit.js, 화면 가장자리 연출은 feedback.js(setSigScreen), 게임 사건과의 연결은 playerfx.js · net/events.js · powers.js.
import * as THREE from 'three';
import { rand, PUFF, DECAL, GLYPH, puffPool, streakPool, chipPool, decalPool, beamPool, glyphPool } from './fxkit.js';

// 스킬 색: main = 문양·불티, pale = 뜨거운 속·하이라이트
export const SIG_COLORS = {
  adrenaline: { main: 0xff2d55, pale: 0xffb3c4 }, // 레이나 "여제" — 붉은 맥동
  sprint: { main: 0x3fe4ff, pale: 0xf4ff6a },     // 네온 "기어 올리기" — 파랑·노랑 번개
  dash: { main: 0xdff6ff, pale: 0x8ff0ff },       // 제트 "순풍" — 흰 바람
  burst: { main: 0x8dffb0, pale: 0xe2ffec },      // 전술 홀로그램 (KAY/O 풍)
  overheat: { main: 0xff7a1a, pale: 0xffd27a },   // 피닉스 — 달궈진 총열
  momentum: { main: 0x9d8cff, pale: 0xd9d2ff },   // 네온 "고속 질주" — 운동량 잔광
  binary: { main: 0xff62e0, pale: 0xffd0f6 },
  charge: { main: 0xffc83a, pale: 0xfff1b8 },     // 체임버 "헤드헌터" — 금빛 일격
  shove: { main: 0xff8a2a, pale: 0xffd29a },      // 브리치 "균열" — 지진파
  kickback: { main: 0xffa23a, pale: 0xff5a8a },   // 레이즈 "폭발 팩" — 반동 폭발
  slug: { main: 0xffd27a, pale: 0xfff1c8 },
  incendiary: { main: 0xff7a1a, pale: 0xffc766 }, // 피닉스 "뜨거운 손" — 바닥에 남는 불
  backstep: { main: 0xffd36b, pale: 0xfff4d0 },   // 체임버 "랑데부" — 금빛 앵커
  grapple: { main: 0x7fd6ff, pale: 0xe4f7ff },
  railgun: { main: 0x38d6ff, pale: 0xcdf3ff },    // 소바 "사냥꾼의 분노" — 충전
  stealth: { main: 0x6fa8ff, pale: 0xd4e4ff },    // 요루 — 몸이 흩어진다
  slash: { main: 0xcff3ff, pale: 0x6ad8ff },      // 제트 "칼날 폭풍" — 초승달 칼날
  fanning: { main: 0xffb347, pale: 0xffe2a8 },
  bang: { main: 0xff2b3a, pale: 0xffd0d4 },       // 헤드샷 별 섬광
  roulette: { main: 0xffc22e, pale: 0xffeaa8 },
  fastreload: { main: 0x8fe8ff, pale: 0xffffff }, // 킬조이 풍 전기 불꽃
  bleed: { main: 0xc8102e, pale: 0xff5a6a },      // 레이나 "흡수" — 핏빛 표식
  launcher: { main: 0x8dff5a, pale: 0xe0ffc8 },   // 레이즈 "페인트 탄"
};
const UP = new THREE.Vector3(0, 1, 0), V = () => new THREE.Vector3();
const STONE = [0x9a958a, 0x77726a, 0x55514b], DUST = 0xb9b2a4, BRASS = 0xd9a842;
const pick = list => list[Math.floor(Math.random() * list.length)];
// 수평 옆 방향 (dir × 위)
const sideOf = (dir, out) => { out.crossVectors(dir, UP); if (out.lengthSq() < 1e-4) out.set(1, 0, 0); return out.normalize(); };

export function createSigVfx(scene, power = null) {
  const puffs = puffPool(scene, 360), sparks = streakPool(scene, 800), chips = chipPool(scene, 90), decals = decalPool(scene, 14), beams = beamPool(scene, 36), glyphs = glyphPool(scene, 120);
  const t0 = V(), t1 = V(), t2 = V(), t3 = V();
  const light = (p, color, peak, life) => power?.light?.(p, color, peak, life);
  const glyph = (p, o) => glyphs.emit(p, o);
  const flare = (p, color, size, life = .08) => puffs.emit(p.x, p.y, p.z, 0, 0, 0, { kind: PUFF.flare, color, size, grow: size * 1.35, life, drag: 0, spin: 0 });
  function spray(p, dir, color, count, speed, cone, o = {}) {
    for (let i = 0; i < count; i++) {
      const x = dir.x + rand(-cone, cone), y = dir.y + rand(-cone, cone), z = dir.z + rand(-cone, cone), k = speed * rand(.3, 1) / (Math.hypot(x, y, z) || 1);
      sparks.emit(p.x, p.y, p.z, x * k, y * k, z * k, { color: Array.isArray(color) ? pick(color) : color, width: rand(.012, .03), tail: rand(.02, .05), life: .35, ...o });
    }
  }
  // 몸을 타고 감겨 오르는 줄기 (y 범위는 가슴 기준)
  function coil(p, color, count, r0 = .4, r1 = .65, y0 = -.95, y1 = .5, up = 1) {
    for (let i = 0; i < count; i++) {
      const th = rand(0, 6.283), r = rand(r0, r1);
      sparks.emit(p.x + Math.cos(th) * r, p.y + rand(y0, y1), p.z + Math.sin(th) * r, -Math.sin(th) * 3 - Math.cos(th) * .6, up * rand(2.2, 4.4), Math.cos(th) * 3 - Math.sin(th) * .6, { color: Array.isArray(color) ? pick(color) : color, width: rand(.01, .022), tail: .06, life: .26, grav: 0, drag: 2.5 });
    }
  }
  // 바깥 반지름에서 p 로 모여드는 불티 (충전·재등장)
  function converge(p, color, count, radius, life = .24) {
    for (let i = 0; i < count; i++) {
      t3.set(rand(-1, 1), rand(-.6, 1), rand(-1, 1)).normalize();
      const s = radius / life;
      sparks.emit(p.x + t3.x * radius, p.y + t3.y * radius, p.z + t3.z * radius, -t3.x * s, -t3.y * s, -t3.z * s, { color: Array.isArray(color) ? pick(color) : color, width: rand(.01, .02), tail: .05, life, grav: 0, drag: 0 });
    }
  }
  // 번개 한 줄기: 짧게 꺾이며 토막나 사라진다
  const bolt = (from, to, color, o = {}) => beams.emit(from, to, { color, width: .026, life: .16, jitter: from.distanceTo(to) * .12, spread: 1.4, erode: .85, taper: .4, cover: .55, ...o });
  function dust(p, radius, count, color = DUST, opacity = .45) {
    const start = rand(0, 6.3);
    for (let i = 0; i < count; i++) {
      const th = start + (i + rand(-.4, .4)) / count * Math.PI * 2, v = radius * rand(1.6, 3.2);
      puffs.emit(p.x + Math.cos(th) * .3, p.y + rand(.08, .25), p.z + Math.sin(th) * .3, Math.cos(th) * v, rand(0, .4), Math.sin(th) * v, { color, size: rand(.16, .3), grow: rand(.6, 1.1), life: rand(.5, .9), drag: 4.2, rise: .25, opacity });
    }
  }
  function rubble(p, dir, count, speed, floor, size = .045) {
    for (let i = 0; i < count; i++) chips.emit(p.x, p.y, p.z, (dir.x + rand(-.9, .9)) * speed * rand(.3, 1), (dir.y + rand(-.2, 1.1)) * speed * rand(.3, 1), (dir.z + rand(-.9, .9)) * speed * rand(.3, 1), { color: pick(STONE), size, life: rand(.5, 1), floor });
  }
  const feetOf = (p, out) => out.set(p.x, p.y - 1, p.z); // 시전 위치(가슴) → 발

  // ───── 몸에 붙어 이어지는 연출 (아드레날린 맥동·출혈·바닥 불) ─────
  const auras = new Map(); // key → { kind, at(out) → 발 위치 | null, t, acc, beat, self, p }
  function attach(key, kind, at, dur, self = false) { const a = auras.get(key) || { p: V() }; Object.assign(a, { kind, at, t: dur, acc: 0, beat: 0, self }); auras.set(key, a); }
  function updateAuras(dt) {
    for (const [key, a] of auras) {
      a.t -= dt;
      if (a.t <= 0 || !a.at(a.p)) { auras.delete(key); continue; }
      const p = a.p;
      if (a.kind === 'adren') {
        const c = SIG_COLORS.adrenaline;
        a.beat -= dt;
        if (a.beat <= 0) { // 심장 박동: 두 번 뛰고 쉰다
          a.beat = a.acc++ % 2 ? .5 : .16;
          glyph(t0.set(p.x, p.y + .05, p.z), { shape: GLYPH.ring, color: c.main, size: .2, grow: a.acc % 2 ? 1.6 : 1.15, life: .36, normal: UP, opacity: .85 });
          if (!a.self) for (let i = 0; i < 8; i++) { const th = rand(0, 6.283); sparks.emit(p.x + Math.cos(th) * .28, p.y + rand(.3, 1.5), p.z + Math.sin(th) * .28, Math.cos(th) * .4, rand(1.8, 3), Math.sin(th) * .4, { color: pick([c.main, c.pale]), width: .022, tail: .1, life: .4, grav: -1, drag: 1.5 }); }
        }
      } else if (a.kind === 'bleed') {
        const c = SIG_COLORS.bleed;
        a.acc += dt * 16;
        for (; a.acc >= 1; a.acc--) sparks.emit(p.x + rand(-.18, .18), p.y + rand(.7, 1.45), p.z + rand(-.18, .18), rand(-.3, .3), rand(-.2, .4), rand(-.3, .3), { color: pick([c.main, c.pale, 0x7a0618]), width: rand(.018, .03), tail: .06, life: .6, grav: 9, drag: .4, floor: p.y + .02 });
      } else if (a.kind === 'fire') {
        const c = SIG_COLORS.incendiary, fade = Math.min(1, a.t / .5);
        a.acc += dt * 20 * fade;
        for (; a.acc >= 1; a.acc--) {
          const th = rand(0, 6.283), r = rand(0, .4);
          puffs.emit(p.x + Math.cos(th) * r, p.y + .05, p.z + Math.sin(th) * r, rand(-.1, .1), rand(.4, .9), rand(-.1, .1), { kind: PUFF.fire, color: pick([0xe8480a, 0xff6a10]), size: rand(.12, .24), grow: .05, life: rand(.3, .5), drag: 1, rise: 1.8, rot: rand(-.25, .25), spin: 0 });
          if (Math.random() < .2) sparks.emit(p.x, p.y + .1, p.z, rand(-.6, .6), rand(1, 2.4), rand(-.6, .6), { color: c.pale, width: .01, tail: .04, life: .5, grav: -.5, drag: 1.4 });
        }
      }
    }
  }
  // 일정 간격으로만 true (매 프레임 부르는 연출의 박자)
  const clocks = new Map();
  function every(key, gap, dt) { const t = (clocks.get(key) ?? 0) - dt; if (t > 0) { clocks.set(key, t); return false; } clocks.set(key, t + gap > 0 ? t + gap : gap); return true; }

  // ───── 시전 (Q/E) ─────
  // o = { id, pos(가슴), dir(조준·이동 방향), self(내 화면), on(켜고 끄기), dur, dist, at(out) → 발 위치 }
  const CASTS = {
    adrenaline(o) { // 레이나: 발밑에서 붉은 충격파 + 솟는 화살표 셋 + 감겨 오르는 핏줄 → 지속 시간 동안 심장 박동
      const c = SIG_COLORS.adrenaline, feet = feetOf(o.pos, t1);
      glyph(t0.copy(feet).setY(feet.y + .05), { shape: GLYPH.ring, color: c.main, size: .3, grow: 2.6, life: .5, normal: UP });
      glyph(t0, { shape: GLYPH.ring, color: c.pale, size: .2, grow: 1.7, life: .42, normal: UP, delay: .07 });
      if (!o.self) for (let i = 0; i < 3; i++) { const th = i * 2.094 + rand(-.3, .3); glyph(t0.set(o.pos.x + Math.cos(th) * .5, o.pos.y - .45, o.pos.z + Math.sin(th) * .5), { shape: GLYPH.chevron, color: c.main, size: .24, life: .7, up: UP, vel: t2.set(0, 2.6, 0), drag: 1.2, delay: i * .06 }); }
      coil(o.pos, [c.main, c.pale], o.self ? 10 : 22, .4, .65, -.95, o.self ? -.45 : .5);
      light(o.pos, c.main, 28, .25);
      if (o.at) attach(`${o.id}:adren`, 'adren', o.at, o.dur ?? 3, o.self);
    },
    dash(o) { // 제트: 떠난 자리에 회오리와 흰 바람 연기, 진행 방향으로 바람 줄기
      const c = SIG_COLORS.dash, feet = feetOf(o.pos, t1).setY(o.pos.y - .95);
      glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.spiral, color: c.main, size: .5, grow: 1.9, life: .55, normal: UP, spin: 6, opacity: .85 });
      glyph(t0, { shape: GLYPH.ring, color: c.pale, size: .3, grow: 2.2, life: .35, normal: UP, opacity: .7 });
      for (let i = 0; i < 12; i++) { const th = i / 12 * 6.283 + rand(-.2, .2), v = rand(2.5, 4); puffs.emit(feet.x + Math.cos(th) * .2, feet.y + rand(.05, .4), feet.z + Math.sin(th) * .2, Math.cos(th) * v - o.dir.x, rand(.1, .6), Math.sin(th) * v - o.dir.z, { color: 0xe6f3f7, size: .18, grow: rand(.7, 1), life: rand(.45, .7), drag: 3.6, rise: .5, opacity: .3 }); }
      for (let i = 0; i < 16; i++) { const th = rand(0, 6.283), r = rand(.2, .5); sparks.emit(feet.x + Math.cos(th) * r, feet.y + rand(0, .6), feet.z + Math.sin(th) * r, -Math.sin(th) * 4 + o.dir.x * 6, rand(1.5, 3.5), Math.cos(th) * 4 + o.dir.z * 6, { color: pick([c.main, c.pale]), width: .012, tail: .08, life: .35, grav: 0, drag: 3 }); }
      if (!o.self) {
        const side = sideOf(o.dir, t2), len = o.dist ?? 6;
        for (let i = 0; i < 6; i++) {
          t0.copy(feet).addScaledVector(side, rand(-.45, .45)).setY(feet.y + rand(.15, 1.6)); t3.copy(t0).addScaledVector(o.dir, len * rand(.55, 1));
          beams.emit(t0, t3, { color: c.main, width: .035, life: .28, taper: .9, white: .8, cover: .25, opacity: .55, erode: .5 });
        }
      }
    },
    burst(o) { // 점사: 총 앞의 초록 홀로그램 화살표 셋 (켜짐) / 흩어지는 육각 (꺼짐)
      const c = SIG_COLORS.burst, p = t1.copy(o.pos).addScaledVector(o.dir, .75);
      if (o.on === false) { glyph(p, { shape: GLYPH.hex, color: c.main, size: .3, grow: .12, life: .3, opacity: .55 }); return; }
      for (let i = 0; i < 3; i++) glyph(t0.copy(p).addScaledVector(o.dir, i * .3), { shape: GLYPH.chevron, color: c.main, size: .16, life: .5, up: o.dir, delay: i * .05 });
      glyph(p, { shape: GLYPH.hex, color: c.main, size: .2, grow: .55, life: .55 });
      spray(p, o.dir, c.pale, 10, 5, .4, { life: .2, grav: 0 });
    },
    binary(o) { // 바이너리: 나란한 자홍 광선 두 줄과 쌍화살표
      const c = SIG_COLORS.binary, p = t1.copy(o.pos).addScaledVector(o.dir, .7), side = sideOf(o.dir, t2);
      if (o.on === false) { glyph(p, { shape: GLYPH.hex, color: c.main, size: .3, grow: .12, life: .3, opacity: .55 }); return; }
      for (const k of [-1, 1]) {
        t0.copy(p).addScaledVector(side, k * .09); t3.copy(t0).addScaledVector(o.dir, 1.6);
        beams.emit(t0, t3, { color: c.main, width: .04, life: .34, taper: .5, white: .7, cover: .5 });
        glyph(t0.copy(p).addScaledVector(side, k * .17), { shape: GLYPH.chevron, color: c.main, size: .14, life: .45, up: o.dir, delay: .04 });
      }
      glyph(p, { shape: GLYPH.hex, color: c.main, size: .2, grow: .52, life: .5 });
    },
    shove(o) { // 브리치: 발밑이 갈라지며 주황빛 지진파가 차오른다 (다음 사격에 실린다)
      const c = SIG_COLORS.shove, feet = feetOf(o.pos, t1);
      glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.fracture, color: c.main, size: 1.1, life: .8, normal: UP });
      glyph(t0, { shape: GLYPH.ring, color: c.pale, size: .2, grow: 1.4, life: .35, normal: UP });
      coil(o.pos, [c.main, c.pale], o.self ? 10 : 18, .35, .55, -.95, o.self ? -.4 : .4);
      rubble(feet, UP, 6, 2.6, feet.y + .02, .04);
      light(feet, c.main, 24, .25);
    },
    slug(o) { const c = SIG_COLORS.slug; glyph(t1.copy(o.pos).addScaledVector(o.dir, .7), { shape: GLYPH.hex, color: c.main, size: .2, grow: .5, life: .45 }); converge(t1, [c.main, c.pale], 16, 1); },
    incendiary(o) { // 장전: 총구 앞에서 불길이 넘실댄다
      const p = t1.copy(o.pos).addScaledVector(o.dir, .7);
      for (let i = 0; i < 12; i++) puffs.emit(p.x + rand(-.15, .15), p.y + rand(-.1, .1), p.z + rand(-.15, .15), rand(-.3, .3), rand(.5, 1.2), rand(-.3, .3), { kind: PUFF.fire, color: pick([0xe8480a, 0xff6a10]), size: rand(.06, .12), grow: .03, life: rand(.3, .5), drag: 1, rise: 2, delay: i * .02 });
      light(p, SIG_COLORS.incendiary.main, 22, .3);
    },
    backstep(o) { // 체임버: 떠난 자리에 금빛 앵커 마름모가 남는다
      const c = SIG_COLORS.backstep, feet = feetOf(o.pos, t1);
      glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.diamond, color: c.main, size: .35, grow: 1.1, life: 1.2, normal: UP, up: o.dir, opacity: .95 });
      glyph(t0, { shape: GLYPH.ring, color: c.pale, size: .2, grow: 1.6, life: .35, normal: UP });
      if (!o.self) glyph(t0.copy(o.pos), { shape: GLYPH.diamond, color: c.main, size: .2, grow: .38, life: .4 });
      spray(t0.copy(feet).setY(feet.y + .1), UP, [c.main, c.pale], 16, 4.5, .6, { life: .4, grav: 3 });
      dust(feet, .5, 6, 0xd8c9a0, .3);
      light(o.pos, c.main, 24, .25);
    },
    grapple() { return true; }, // 갈고리는 박힌 순간(grappleHook)에 그린다
    railgun(o) { // 소바: 사방에서 푸른 불티가 총으로 빨려 든다
      const c = SIG_COLORS.railgun, p = t1.copy(o.pos).addScaledVector(o.dir, o.self ? .9 : .5);
      converge(p, [c.main, c.pale], 32, 1.4, .3);
      glyph(p, { shape: GLYPH.hex, color: c.main, size: .62, grow: .18, life: .4 });
      light(p, c.main, 26, .3);
    },
    stealth(o) { // 요루: 몸이 푸른 조각으로 흩어지며 사라진다
      const c = SIG_COLORS.stealth, feet = feetOf(o.pos, t1);
      glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.ring, color: c.main, size: .2, grow: 1.5, life: .35, normal: UP });
      if (o.self) return;
      for (let i = 0; i < 40; i++) { const th = rand(0, 6.283); sparks.emit(feet.x + Math.cos(th) * .3, feet.y + rand(.1, 1.8), feet.z + Math.sin(th) * .3, Math.cos(th) * rand(1, 2.5), rand(.2, 1), Math.sin(th) * rand(1, 2.5), { color: pick([c.main, c.pale]), width: .014, tail: .1, life: .5, grav: -1, drag: 2 }); }
      for (let i = 0; i < 8; i++) puffs.emit(feet.x + rand(-.3, .3), feet.y + rand(.2, 1.6), feet.z + rand(-.3, .3), rand(-.4, .4), rand(0, .4), rand(-.4, .4), { color: 0x1a2450, size: .25, grow: .7, life: .7, drag: 2.5, rise: .2, opacity: .35 });
      glyph(t0.copy(o.pos).setY(o.pos.y - .1), { shape: GLYPH.hex, color: c.main, size: .9, life: .3, stretch: [.55, 1.15], opacity: .6 });
    },
    slash(o) { // 제트 "칼날 폭풍": 몸 앞을 가르는 초승달 칼날 둘 + 지나간 길의 칼바람
      const c = SIG_COLORS.slash, side = sideOf(o.dir, t2), len = o.dist ?? 7;
      for (const [k, at, delay] of [[1, 1.1, 0], [-1, len * .55, .1]]) {
        const tilt = .38 * k; t3.copy(UP).multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt));
        glyph(t0.copy(o.pos).addScaledVector(o.dir, at).setY(o.pos.y + (o.self ? .15 : 0)), { shape: GLYPH.crescent, color: k > 0 ? c.main : c.pale, size: k > 0 ? 1.25 : 1.4, life: .32, normal: t3.clone(), up: o.dir, stretch: [1.25, .8], delay });
      }
      glyph(t0.copy(o.pos).addScaledVector(o.dir, len), { shape: GLYPH.star, color: c.pale, size: .1, grow: .45, life: .16, delay: .22, spin: 4 });
      if (!o.self) for (let i = 0; i < 5; i++) {
        t0.copy(o.pos).addScaledVector(side, rand(-.5, .5)).setY(o.pos.y + rand(-.5, .4)); t3.copy(t0).addScaledVector(o.dir, len * rand(.7, 1));
        beams.emit(t0, t3, { color: c.main, width: .022, life: .22, taper: .9, white: 1, cover: .3, opacity: .8 });
      }
      light(o.pos, c.pale, 20, .2);
    },
    fanning(o) { // 리볼버 실린더 문양이 빠르게 돌고 탄피가 쏟아진다
      const c = SIG_COLORS.fanning, p = t1.copy(o.pos).addScaledVector(o.dir, .65);
      glyph(p, { shape: GLYPH.cylinder, color: c.main, size: .3, grow: .45, life: .6, spin: 14 });
      for (let i = 0; i < 6; i++) chips.emit(p.x, p.y, p.z, rand(-1.5, 1.5), rand(1, 2.5), rand(-1.5, 1.5), { color: BRASS, size: .013, long: 2.6, life: 1, floor: o.pos.y - 1 });
      for (let i = 0; i < 3; i++) puffs.emit(p.x, p.y, p.z, rand(-.5, .5), rand(.2, .6), rand(-.5, .5), { color: 0xcfc6b8, size: .06, grow: .35, life: .6, drag: 3, opacity: .4 });
    },
    roulette(o) { // 실린더를 돌린다: 금빛 실린더 문양이 휘돈다
      const c = SIG_COLORS.roulette, p = t1.copy(o.pos).addScaledVector(o.dir, .65);
      glyph(p, { shape: GLYPH.cylinder, color: c.main, size: .3, grow: .42, life: .85, spin: 22 });
      spray(p, UP, [c.main, c.pale], 8, 2.5, 1, { life: .3, grav: 4 });
    },
    launcher(o) { // 레이즈: 초록 육각과 앞을 가리키는 화살표, 모여드는 불티
      const c = SIG_COLORS.launcher, p = t1.copy(o.pos).addScaledVector(o.dir, .7);
      glyph(p, { shape: GLYPH.hex, color: c.main, size: .58, grow: .22, life: .45 });
      for (let i = 0; i < 2; i++) glyph(t0.copy(p).addScaledVector(o.dir, .2 + i * .28), { shape: GLYPH.chevron, color: c.main, size: .16, life: .45, up: o.dir, delay: .08 + i * .05 });
      converge(p, [c.main, c.pale], 14, .8);
    },
  };
  function cast(effect, o) { const f = CASTS[effect]; if (!f) return false; f(o); return true; }

  // ───── 패시브·사격 연출 ─────
  // 질주 시작 (네온): 발밑에서 뒤로 뻗는 번개
  function sprintStart(feet, dir) {
    const c = SIG_COLORS.sprint, side = sideOf(dir, t2);
    glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.ring, color: c.main, size: .2, grow: 1.3, life: .3, normal: UP });
    for (let i = 0; i < 4; i++) { t0.copy(feet).setY(feet.y + .1); t3.copy(feet).addScaledVector(dir, -rand(1, 2)).addScaledVector(side, rand(-.7, .7)).setY(feet.y + .05); bolt(t0, t3, i % 2 ? c.pale : c.main, { width: .045, life: .24 }); }
    spray(t0.copy(feet).setY(feet.y + .1), t3.set(-dir.x, .4, -dir.z), [c.main, c.pale], 14, 4, .8, { life: .3, grav: 6, floor: feet.y });
  }
  // 질주 중: 발밑을 따라 튀는 번개 (vel = 수평 속도)
  function sprintTick(id, feet, vel, dt) {
    const sp = Math.hypot(vel.x, vel.z);
    if (sp < 3 || !every(`${id}:spr`, .07, dt)) return;
    const c = SIG_COLORS.sprint;
    t2.set(-vel.x / sp, 0, -vel.z / sp);
    t0.set(feet.x + rand(-.25, .25), feet.y + rand(.05, .45), feet.z + rand(-.25, .25)); t3.copy(t0).addScaledVector(t2, rand(.8, 1.5)); t3.y += rand(-.15, .1);
    bolt(t0, t3, Math.random() < .35 ? c.pale : c.main, { width: .034, life: .16 });
    sparks.emit(t0.x, feet.y + .05, t0.z, t2.x * 2 + rand(-1, 1), rand(.5, 1.8), t2.z * 2 + rand(-1, 1), { color: c.pale, width: .01, tail: .03, life: .25, grav: 7, floor: feet.y });
  }
  // 모멘텀 (네온 "고속 질주"): 빠를수록 몸 뒤로 늘어지는 보랏빛 잔광 + 바닥의 화살표 (k = 0~1)
  function momentumTick(id, feet, vel, k, dt, self = false) {
    if (k < .3) return;
    const c = SIG_COLORS.momentum;
    if (every(`${id}:mom`, .06 / k, dt)) for (let i = 0; i < 2; i++) sparks.emit(feet.x + rand(-.25, .25), feet.y + (self ? rand(.05, .4) : rand(.2, 1.6)), feet.z + rand(-.25, .25), vel.x * .9, vel.y * .5, vel.z * .9, { color: pick([c.main, c.pale]), width: .024, tail: .15, life: .32, grav: 0, drag: 3 });
    if (!self && every(`${id}:moml`, .09 / k, dt)) { t0.set(feet.x, feet.y + rand(.3, 1.5), feet.z).add(t3.set(rand(-.2, .2), 0, rand(-.2, .2))); t3.copy(t0).addScaledVector(vel, -.22); beams.emit(t3, t0, { color: c.main, width: .05, life: .16, taper: .7, white: .6, cover: .35, opacity: .7 * k }); }
    if (every(`${id}:momc`, .2, dt)) glyph(t0.set(feet.x, feet.y + .04, feet.z), { shape: GLYPH.chevron, color: c.main, size: .36, life: .5, normal: UP, up: t2.set(vel.x, 0, vel.z), opacity: .9 * k });
  }
  function momentumShot(muzzle, dir) {
    const c = SIG_COLORS.momentum;
    for (let i = 0; i < 3; i++) { t3.copy(muzzle).addScaledVector(dir, rand(.4, .8)).add(t2.set(rand(-.12, .12), rand(-.12, .12), rand(-.12, .12))); bolt(muzzle, t3, i ? c.main : c.pale, { width: .014, life: .08 }); }
  }
  // 과열 (피닉스): 열이 오를수록 총구에 불씨와 아지랑이
  function overheatShot(muzzle, dir, heat) {
    if (heat < .3) return;
    const c = SIG_COLORS.overheat;
    puffs.emit(muzzle.x, muzzle.y, muzzle.z, dir.x * .5, .6, dir.z * .5, { color: 0x8a7a70, size: .05, grow: .3, life: .6, drag: 3, rise: .6, opacity: .2 * heat });
    spray(muzzle, dir, heat > .8 ? [c.pale, 0xfff0c0] : c.main, Math.floor(heat * 3), 5, .6, { life: .4, grav: 3 });
    if (heat > .85) flare(muzzle, c.main, .08, .06);
  }
  // 과열됨: 총열에서 증기가 옆으로 뿜어지고 벌건 불티
  function overheatVent(muzzle, dir, self = false) {
    const c = SIG_COLORS.overheat, side = sideOf(dir, t2);
    for (let i = 0; i < 16; i++) { const k = Math.random() < .5 ? -1 : 1; puffs.emit(muzzle.x, muzzle.y, muzzle.z, side.x * k * rand(1.5, 3) + dir.x * .4, rand(.8, 2), side.z * k * rand(1.5, 3) + dir.z * .4, { color: 0xe9ecef, size: .06, grow: rand(.4, .8), life: rand(.7, 1.2), drag: 2.5, rise: 1, opacity: self ? .28 : .55 }); }
    spray(muzzle, UP, [c.main, c.pale], 18, 4, 1.2, { life: .5, grav: 6 });
    glyph(muzzle, { shape: GLYPH.ring, color: c.main, size: .08, grow: .55, life: .3 });
    light(muzzle, c.main, 25, .3);
  }
  // 차지 샷 준비됨: 총구에 금빛 별 반짝임 / 준비된 동안(남의 화면) 손에서 금빛 불티
  function chargeReady(p) { const c = SIG_COLORS.charge; glyph(p, { shape: GLYPH.star, color: c.main, size: .06, grow: .34, life: .4, spin: 3 }); spray(p, UP, c.pale, 6, 1.5, 1, { life: .3, grav: 0 }); }
  function chargeTick(id, hand, dt) { if (every(`${id}:chg`, .3, dt)) spray(hand, UP, SIG_COLORS.charge.main, 2, 1, .4, { life: .45, grav: -1, width: .01 }); }
  // 강화된 한 발 (차지 샷): 총구 앞에 금빛 충격파 둘 + 앞으로 뻗는 불티
  function chargedShot(muzzle, dir) {
    const c = SIG_COLORS.charge;
    glyph(t0.copy(muzzle).addScaledVector(dir, .3), { shape: GLYPH.ring, color: c.main, size: .12, grow: 1, life: .3, normal: dir });
    glyph(t0, { shape: GLYPH.ring, color: c.pale, size: .08, grow: .6, life: .22, normal: dir, delay: .04 });
    glyph(muzzle, { shape: GLYPH.star, color: c.pale, size: .3, life: .12 });
    spray(muzzle, dir, [c.main, c.pale], 18, 20, .25, { life: .25, grav: 0 });
    light(muzzle, c.main, 50, .15);
  }
  // 백스텝 뒤의 두 배 한 발 (체임버): 금빛 마름모와 탄도
  function empoweredShot(muzzle, end) {
    const c = SIG_COLORS.backstep, dir = t2.copy(end).sub(muzzle).normalize();
    glyph(t0.copy(muzzle).addScaledVector(dir, .3), { shape: GLYPH.diamond, color: c.main, size: .15, grow: .7, life: .3, normal: dir.clone() });
    beams.emit(muzzle, end, { color: c.main, width: .06, life: .22, taper: .8, white: 1, cover: .7 });
    glyph(end, { shape: GLYPH.star, color: c.pale, size: .4, life: .15, spin: 2 });
    spray(end, t3.copy(dir).negate(), [c.main, c.pale], 14, 6, .8, { life: .35 });
    light(muzzle, c.main, 40, .15);
  }
  // 넉백 명중 (브리치): 맞은 자리의 충격파, 발밑이 갈라지며 돌이 튄다. from = 쏜 사람(있으면 그 반대쪽으로 튄다)
  function shoveHit(chest, from = null) {
    const c = SIG_COLORS.shove, feet = t1.set(chest.x, chest.y - 1.2, chest.z), dir = t2.set(rand(-1, 1), 0, rand(-1, 1));
    if (from) dir.set(chest.x - from.x, 0, chest.z - from.z); dir.normalize().setY(.25);
    glyph(chest, { shape: GLYPH.ring, color: c.main, size: .2, grow: 1.5, life: .35 });
    glyph(chest, { shape: GLYPH.star, color: c.pale, size: .35, life: .12 });
    glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.fracture, color: c.main, size: 1.5, life: 1.4, normal: UP });
    glyph(t0, { shape: GLYPH.ring, color: c.pale, size: .3, grow: 2.6, life: .45, normal: UP });
    decals.stamp(feet, UP, { kind: DECAL.crack, size: 1.2, life: 5 });
    rubble(feet, UP, 10, 3.4, feet.y + .02); dust(feet, .9, 12);
    spray(chest, dir, [c.main, c.pale], 22, 9, .8, { life: .45, grav: 8 });
    light(chest, c.main, 40, .25);
  }
  // 반동 이동 (레이즈 "폭발 팩"): 총구의 폭발 고리와 연기. 아래로 쏘면 발밑 먼지
  function kickbackShot(muzzle, dir, feet = null) {
    const c = SIG_COLORS.kickback, p = t1.copy(muzzle).addScaledVector(dir, .35);
    glyph(p, { shape: GLYPH.ring, color: c.main, size: .1, grow: .8, life: .25, normal: dir, opacity: .85 });
    for (let i = 0; i < 8; i++) puffs.emit(p.x, p.y, p.z, dir.x * rand(3, 6) + rand(-1, 1), dir.y * rand(3, 6) + rand(-1, 1), dir.z * rand(3, 6) + rand(-1, 1), { color: 0xd9cdbd, size: .08, grow: .5, life: .55, drag: 4, opacity: .4 });
    spray(p, dir, [c.main, c.pale], 10, 8, .5, { life: .25 });
    if (feet && dir.y < -.45) { glyph(t0.copy(feet).setY(feet.y + .04), { shape: GLYPH.ring, color: c.main, size: .3, grow: 2, life: .35, normal: UP }); dust(feet, .8, 10); }
  }
  // 소이탄: 불길이 지나간 바닥에 잠깐 남는 불 (points = 바닥 위치들)
  let fireN = 0;
  function groundFire(points, dur = 1.6) {
    for (const p of points) {
      decals.stamp(p, UP, { size: rand(.45, .75), life: 6, ember: 0xff6a10 });
      const at = p.clone(); attach(`fire:${fireN++ % 24}`, 'fire', out => out.copy(at), dur * rand(.8, 1.15));
    }
  }
  // 갈고리가 박힌 순간: 줄이 번쩍 지나가고, 박힌 자리에 육각 집게와 불티
  function grappleHook(from, to) {
    const c = SIG_COLORS.grapple, back = t2.copy(from).sub(to).normalize();
    beams.emit(from, to, { color: c.main, width: .05, life: .18, taper: .5, white: 1, cover: .6 });
    glyph(t0.copy(to).addScaledVector(back, .05), { shape: GLYPH.hex, color: c.main, size: .1, grow: .6, life: .55, normal: back.clone() });
    glyph(to, { shape: GLYPH.star, color: c.pale, size: .45, life: .14, spin: 3 });
    spray(to, back, [c.main, c.pale], 16, 6, .8, { life: .35 });
    rubble(to, back, 5, 3, to.y - 2, .035);
    puffs.emit(to.x, to.y, to.z, back.x, back.y, back.z, { color: DUST, size: .12, grow: .5, life: .6, drag: 3, opacity: .45 });
  }
  // 스텔스가 풀린 자리: 흩어졌던 조각이 모여 몸이 돌아온다
  function stealthEnd(feet) {
    const c = SIG_COLORS.stealth;
    converge(t0.set(feet.x, feet.y + 1, feet.z), [c.main, c.pale], 24, .9, .22);
    glyph(t0, { shape: GLYPH.star, color: c.pale, size: .45, life: .16, delay: .18 });
    glyph(t1.set(feet.x, feet.y + .04, feet.z), { shape: GLYPH.ring, color: c.main, size: .15, grow: 1.4, life: .32, normal: UP, delay: .15 });
  }
  // 스텔스 중인 아군은 희미한 반짝임으로만 보인다
  function stealthTick(id, feet, dt) { if (every(`${id}:stl`, .08, dt)) for (let i = 0; i < 2; i++) sparks.emit(feet.x + rand(-.3, .3), feet.y + rand(.1, 1.7), feet.z + rand(-.3, .3), 0, rand(.2, .6), 0, { color: SIG_COLORS.stealth.main, width: .01, tail: .1, life: .35, grav: 0, drag: 1 }); }
  // 슬래시 돌진 중: 몸을 따라 흩날리는 칼바람
  function slashTick(id, chest, vel, dt) {
    if (!every(`${id}:sls`, .03, dt)) return;
    const c = SIG_COLORS.slash;
    for (let i = 0; i < 3; i++) sparks.emit(chest.x + rand(-.4, .4), chest.y + rand(-.6, .5), chest.z + rand(-.4, .4), vel.x * .6, rand(-.3, .3), vel.z * .6, { color: pick([c.main, c.pale]), width: .014, tail: .07, life: .2, grav: 0, drag: 5 });
  }
  // 패닝 한 발: 총구 연기와 탄피
  function fanningShot(muzzle, dir) {
    const c = SIG_COLORS.fanning;
    flare(muzzle, c.main, .14, .06);
    for (let i = 0; i < 2; i++) puffs.emit(muzzle.x, muzzle.y, muzzle.z, dir.x + rand(-.4, .4), rand(.2, .6), dir.z + rand(-.4, .4), { color: 0xcfc6b8, size: .05, grow: .35, life: .6, drag: 3, opacity: .35 });
    const side = sideOf(dir, t2); chips.emit(muzzle.x, muzzle.y, muzzle.z, side.x * rand(1.5, 2.5), rand(1.2, 2.2), side.z * rand(1.5, 2.5), { color: BRASS, size: .013, long: 2.6, life: 1, floor: muzzle.y - 1.5 });
  }
  // 뱅!: 헤드샷이 들어간 머리에 붉은 별 섬광
  function bangHit(head) {
    const c = SIG_COLORS.bang;
    glyph(head, { shape: GLYPH.star, color: c.main, size: .2, grow: .9, life: .34, spin: 2 });
    glyph(head, { shape: GLYPH.ring, color: c.main, size: .1, grow: .95, life: .3 });
    spray(head, UP, [c.main, c.pale, 0xffffff], 20, 6, 1.4, { life: .35, grav: 4 });
  }
  // 빠른 재장전: 손에서 튀는 전기 불꽃과 작은 육각
  function reloadSnap(p) {
    const c = SIG_COLORS.fastreload;
    glyph(p, { shape: GLYPH.hex, color: c.main, size: .08, grow: .42, life: .3 });
    for (let i = 0; i < 4; i++) { t0.copy(p).add(t2.set(rand(-.15, .15), rand(-.15, .15), rand(-.15, .15))); t3.copy(p).add(t2.set(rand(-.35, .35), rand(-.3, .3), rand(-.35, .35))); bolt(t0, t3, i % 2 ? c.pale : c.main, { width: .02, life: .14 }); }
    spray(p, UP, [c.main, c.pale], 14, 3.5, 1, { life: .3, grav: 5 });
  }
  // 출혈 (레이나 "흡수"): 머리 위 할퀸 표식이 따라다니고, 몸에서 핏방울이 떨어진다. at(out) → 발 위치
  function bleedStart(id, at, dur = 2) {
    const c = SIG_COLORS.bleed;
    glyph(t0.set(0, 0, 0), { shape: GLYPH.claw, color: 0xff1f3d, size: .36, life: dur, follow: at, offset: t1.set(0, 2.1, 0), cover: .55 });
    if (at(t0)) spray(t0.setY(t0.y + 1.1), UP, [c.main, c.pale], 14, 4, 1.2, { life: .5, grav: 12, width: .02 });
    attach(`${id}:bleed`, 'bleed', at, dur);
  }

  function update(dt, camera) {
    updateAuras(dt);
    puffs.update(dt); sparks.update(dt); chips.update(dt); decals.update(dt); beams.update(dt); glyphs.update(dt, camera);
  }
  function clear() { puffs.clear(); sparks.clear(); chips.clear(); decals.clear(); beams.clear(); glyphs.clear(); auras.clear(); clocks.clear(); }
  let disposed = false;
  function dispose() { if (disposed) return; disposed = true; clear(); for (const p of [puffs, sparks, chips, decals, beams, glyphs]) p.dispose(); }
  const stats = () => ({ puffs: puffs.count(), sparks: sparks.count(), chips: chips.count(), decals: decals.count(), beams: beams.count(), glyphs: glyphs.count(), auras: auras.size });
  return {
    cast, sprintStart, sprintTick, momentumTick, momentumShot, overheatShot, overheatVent, chargeReady, chargeTick, chargedShot, empoweredShot,
    shoveHit, kickbackShot, groundFire, grappleHook, stealthEnd, stealthTick, slashTick, fanningShot, bangHit, reloadSnap, bleedStart,
    stopAura: key => auras.delete(key), update, clear, dispose, stats,
  };
}
