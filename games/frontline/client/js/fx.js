// 이펙트: 총알 궤적, 탄흔, 파편/피, 총구 불빛 (풀링해서 매번 새로 만들지 않는다)
import * as THREE from 'three';
import { createWeaponVfx } from './weaponVfx.js';
import { normalOf, allowsImpact } from '/shared/collision.js';
import { scene, colliders } from './scene.js';
import { stepGrenade } from '/shared/skills.js';
import { rayWorld } from '/shared/collision.js';
import { skillVfx, powerVfx } from './vfx.js';
import { softTex } from './textures.js';
import { SKILL_COLORS } from './skillVfx.js';
import { isAlly } from './state.js';
import { V3 } from './util.js';

export const muzzleLight = new THREE.PointLight(0xffb060, 0, 16, 2);
scene.add(muzzleLight);

// 총기 효과 전용 풀 (기존 fx.js API 유지)
export const weaponVfx = createWeaponVfx(scene);
export const addTracer = weaponVfx.tracer;
export const updateTracers = weaponVfx.update;

// ───── 탄흔 ─────
const decals = [];
const decalGeo = new THREE.CircleGeometry(0.045, 8);
const decalMat = new THREE.MeshBasicMaterial({ color: 0x0b0b0b, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
for (let i = 0; i < 120; i++) { const m = new THREE.Mesh(decalGeo, decalMat); m.name = 'Bullet mark'; m.visible = false; scene.add(m); decals.push(m); }
let decalI = 0;
export function clearImpacts() { for (const d of decals) d.visible = false; decalI = 0; }

// ───── 파편/연기/피 ─────
const parts = [];
for (let i = 0; i < 160; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, transparent: true, depthWrite: false }));
  s.visible = false; scene.add(s);
  parts.push({ s, v: new V3(), life: 0, max: 1, size: 0.1, grow: 0, grav: 0, op: 1 });
}
let partI = 0;
function puff(pos, vel, color, size, grow, life, grav, op) {
  const p = parts[partI = (partI + 1) % parts.length];
  p.s.position.copy(pos); p.v.copy(vel); p.s.material.color.setHex(color);
  p.size = size; p.grow = grow; p.life = p.max = life; p.grav = grav; p.op = op; p.s.visible = true;
}
export function updateParts(dt) {
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { p.s.visible = false; continue; }
    p.v.y -= p.grav * dt; p.v.multiplyScalar(1 - 2.2 * dt);
    p.s.position.addScaledVector(p.v, dt);
    const k = 1 - p.life / p.max;
    p.s.scale.setScalar(p.size + p.grow * k);
    p.s.material.opacity = p.op * (1 - k);
  }
}

// 총알이 닿은 곳: n = 면 방향 번호(탄흔+먼지), 6 = 사람(피), 음수 = 아무것도 안 함
const _n = new V3(), _v = new V3();
export function impact(point, n) {
  if (n === 6) { // 피격
    for (let i = 0; i < 6; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(2.2);
      puff(point, _v, 0x6a0808, 0.05, 0.22, 0.35, 5, 0.85);
    }
    return;
  }
  if (!allowsImpact(point, n, colliders)) return;
  _n.fromArray(normalOf(n));
  weaponVfx.impact(point, _n);
  const d = decals[decalI = (decalI + 1) % decals.length];
  d.position.copy(point).addScaledVector(_n, 0.012);
  d.lookAt(_v.copy(d.position).add(_n));
  d.scale.setScalar(0.7 + Math.random() * 0.7);
  d.visible = true;
  const ground = n === 2 && point.y < 0.02;
  for (let i = 0; i < 5; i++) {
    _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.6).addScaledVector(_n, 1.6 + Math.random() * 1.5);
    puff(point, _v, ground ? 0x8a7c62 : 0xa39e94, 0.07, 0.5 + Math.random() * 0.4, 0.5 + Math.random() * 0.35, 1.5, 0.55);
  }
}

// ───── 유탄 (유탄 모드) ─────
// 서버가 알려 준 시작점·속도로 같은 계산(shared/skills.js)을 해서 그린다. 터지는 순간은 서버의 boom 이 정한다
const grenades = new Map();
const glGeo = new THREE.SphereGeometry(0.07, 10, 8), glMat = new THREE.MeshStandardMaterial({ color: 0x2b2f2a, roughness: 0.6, metalness: 0.4 });
const grenadePool = Array.from({ length: 24 }, () => {
  const m = new THREE.Mesh(glGeo, glMat); m.visible = false; scene.add(m);
  return { m, id: null, team: -1, self: false, trailT: 0, age: 0, g: { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, t: 0, done: false } };
});
let grenadeNext = 0;
export function spawnGrenade(id, o, v, team = -1, self = false) {
  const old = grenades.get(id); if (old) { old.m.visible = false; old.id = null; }
  const gr = grenadePool[grenadeNext]; grenadeNext = (grenadeNext + 1) % grenadePool.length;
  if (gr.id !== null) grenades.delete(gr.id);
  gr.id = id; gr.team = team; gr.self = self; gr.trailT = gr.age = 0;
  gr.g.p.x = o[0]; gr.g.p.y = o[1]; gr.g.p.z = o[2];
  gr.g.v.x = v[0]; gr.g.v.y = v[1]; gr.g.v.z = v[2];
  gr.g.t = 0; gr.g.done = false; gr.m.position.fromArray(o); gr.m.visible = true;
  grenades.set(id, gr);
}
const boomLight = new THREE.PointLight(0xffa040, 0, 30, 2); scene.add(boomLight);
export function explode(id, p, r = 4, team = -1, self = false) {
  const gr = grenades.get(id);
  if (gr) { gr.m.visible = false; gr.id = null; grenades.delete(id); }
  _n.fromArray(p); _v.set(0, 1, 0);
  const below = rayWorld({ x: p[0], y: p[1] + .2, z: p[2] }, { x: 0, y: -1, z: 0 }, colliders, 8).t; // 바닥 높이 (먼지·그을음)
  powerVfx.blast(_n, r, (gr?.self ?? self) || isAlly(gr?.team ?? team), Math.max(0, p[1] + .2 - below));
  boomLight.position.copy(_n); boomLight.intensity = 400;
}
export function updateGrenades(dt) {
  for (const [id, gr] of grenades) {
    if (!gr.g.done) stepGrenade(gr.g, dt, colliders);
    gr.m.position.set(gr.g.p.x, gr.g.p.y, gr.g.p.z);
    gr.trailT += dt; gr.age += dt;
    if (gr.trailT >= .04) { gr.trailT = 0; _v.set(0, 1, 0); skillVfx.trail(gr.m.position, _v, gr.self || isAlly(gr.team) ? SKILL_COLORS.ally : SKILL_COLORS.enemy, 2, .6, .22, 0); }
    if (gr.age > 6) { gr.m.visible = false; gr.id = null; grenades.delete(id); } // 서버 소식이 끊겼을 때 정리
  }
  boomLight.intensity *= Math.exp(-dt * 10);
}
export function clearGrenades() { for (const gr of grenadePool) { gr.m.visible = false; gr.id = null; } grenades.clear(); grenadeNext = 0; }

// 경기 전환에서는 GPU 자산을 재사용하고, 페이지 종료 때만 dispose한다.
export function clearWeaponFx() {
  weaponVfx.clear(); clearImpacts();
  for (const p of parts) { p.life = 0; p.s.visible = false; }
  muzzleLight.intensity = boomLight.intensity = 0;
}
export function disposeFx() {
  clearWeaponFx(); clearGrenades(); weaponVfx.dispose();
  for (const d of decals) scene.remove(d);
  for (const p of parts) { scene.remove(p.s); p.s.material.dispose(); }
  for (const gr of grenadePool) scene.remove(gr.m);
  decalGeo.dispose(); decalMat.dispose(); glGeo.dispose(); glMat.dispose();
  scene.remove(muzzleLight, boomLight); muzzleLight.dispose(); boomLight.dispose();
}
