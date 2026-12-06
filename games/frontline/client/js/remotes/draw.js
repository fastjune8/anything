// 원격 플레이어 그리기: 보간·애니메이션·상태 연출·그림자 대상
import * as THREE from 'three';
import { WEAPONS } from '/shared/weapons.js';
import { PF } from '/shared/sim/config.js';
import { clock } from '../clock.js';
import { sample, expectedTravel } from '../interp.js';
import { diag } from '../netdiag.js';
import { holdsGun } from '../charanim.js';
import { camera } from '../scene.js';
import { sfx, otherAt } from '../sfx.js';
import { isAlly } from '../state.js';
import { V3, lerp, smooth } from '../util.js';
import { TAG_H, TAG_RANGE, TAG_W, bubbleMat, drawTag } from './rig.js';
import { remotes } from './state.js';
import { spinAngle } from '../barragespin.js';

export const RIFLE_INDEX = new Set(WEAPONS.map((w, i) => (holdsGun(w) ? i : -1)).filter(i => i >= 0));

// ───── 내가 쏠 때 예측 판정용: 지금 화면에 보이는 적 ─────
export function liveTargets() {
  const out = [];
  for (const r of remotes.values()) {
    if (!r.alive || !r.hasPos || isAlly(r.team) || (r.flags & (PF.protect | PF.invuln))) continue;
    out.push({ id: r.id, x: r.pos.x, y: r.pos.y, z: r.pos.z, crouch: r.crouch });
  }
  return out;
}

// ───── 그리기 ─────
function animateBody(e, dt) {
  const rig = e.rig, s = rig.soldier, cs = rig.cs;
  const sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
  cs.fwd = -e.vel.x * sy - e.vel.z * cy; cs.side = e.vel.x * cy - e.vel.z * sy;
  cs.air = !!(e.flags & PF.air) && !(e.flags & PF.grapple); cs.vy = e.vel.y; cs.sprint = !!(e.flags & PF.sprint);
  cs.slide=!!(e.flags & PF.slide);cs.crouch=!!(e.flags & PF.crouch);cs.stunned=!!(e.flags & PF.stun);
  e.adsT = lerp(e.adsT, e.flags & PF.ads ? 1 : 0, 1 - Math.exp(-dt * 12));
  cs.ads = e.adsT; cs.pitch = e.pitch; cs.alive = e.alive; cs.rifle = RIFLE_INDEX.has(e.weapon);
  const now = performance.now(), rf = e.reload ? (now - e.reload.start) / 1000 / e.reload.total : 0;
  if (e.reload && (e.reload.wi !== e.weapon || !e.alive)) { e.reload = null; e.endAt = 0; }
  // 한 발씩 장전은 다음 발 소식이 조금 늦을 수 있어 잠깐 기다렸다가 마무리 동작으로 넘어간다
  if (e.reload && rf >= (e.reload.shell ? 1.35 : 1)) { if (e.reload.shell) { e.endAt = now; e.endWi = e.reload.wi; } e.reload = null; }
  const ef = e.endAt && e.endWi === e.weapon && e.alive ? (now - e.endAt) / 550 : 1;
  if (ef >= 1) e.endAt = 0;
  cs.reloadF = e.reload ? Math.min(1, rf) : null; cs.shell = !!(e.reload && e.reload.shell); cs.endF = ef < 1 ? ef : null; cs.shots = e.shots; cs.meleeCut = e.meleeCut ?? 0;
  const prep = e.firePrep;
  cs.firePrep = prep && prep.wi === e.weapon && e.alive && !e.reload && now - prep.start < 1000 ? Math.min(1, (now - prep.start) / 1000 / prep.total) : null;
  if (rig.anim) rig.anim.setGun(rig.guns[e.weapon] || null);
  // Rigged slides use authored hips/legs. Rigid tilt is only the missing-model fallback.
  e.slideK = lerp(e.slideK, e.flags & PF.slide ? 1 : 0, 1 - Math.exp(-dt * 14));
  e.stunK = lerp(e.stunK, e.flags & PF.stun ? 1 : 0, 1 - Math.exp(-dt * 16));
  const root = s.root;
  const slidePose=rig.anim?rig.anim.slideWeight:e.slideK;
  root.scale.set(1, rig.anim?1:lerp(1, 0.74, Math.min(1, e.crouch) * (1 - slidePose)), 1);
  let rx = (rig.anim?0:-0.75*e.slideK) + 1.1 * e.stunK, dy = (rig.anim?0:-0.25*e.slideK) - 0.2 * e.stunK;
  if (!e.alive) {
    e.deadT = Math.min(1, e.deadT + dt * 2.6);
    const t = smooth(0, 1, e.deadT);
    rx = t * Math.PI / 2; dy = t * 0.14;
    cs.fwd = cs.side = 0; cs.ads = 0; cs.reloadF = cs.endF = null;
  } else e.deadT = 0;
  root.rotation.x = rx; root.position.y = e.pos.y + dy;
  if (e.introT < 1) { e.introT = Math.min(1, e.introT + dt / 0.7); const k = smooth(0, 1, e.introT); root.scale.multiplyScalar(lerp(0.4, 1, k)); }
  if (rig.anim) {
    const dist = e.pos.distanceTo(camera.position);
    e.animAcc = (e.animAcc || 0) + dt;
    const every = dist > 60 ? 1 / 15 : dist > 30 ? 1 / 30 : 0;
    if (e.fireEffects?.length || root.visible && (e.animAcc >= every || !e.animInit)) { rig.anim.update(Math.min(e.animAcc, 0.1), cs); e.animAcc = 0; e.animInit = true; }
  } else rig.guns.forEach((g, i) => { g.group.visible = i === e.weapon; });
}
function finish(e, dt) {
  const rig = e.rig, c = e.crouch;
  const dist = e.pos.distanceTo(camera.position);
  rig.bar.position.set(e.pos.x, e.pos.y + lerp(rig.anim ? 1.72 : 1.85, 1.35, Math.min(1, c)), e.pos.z);
  const f = Math.min(3.4, Math.max(1, dist / 14)), w = 0.75 * f;
  rig.bar.scale.set(w, w * TAG_H / TAG_W, 1);
  const key = `${e.name}|${e.hp}|${isAlly(e.team)}`;
  if (rig.tagKey !== key) { drawTag(rig, e.name, e.hp, isAlly(e.team)); rig.tagKey = key; }
  rig.flashT -= dt; rig.flash.visible = rig.flashT > 0;
  const held = rig.guns[e.weapon]; // 던진 단검은 돌아올 때까지 손에 없다
  if (held && e.knifeGone && WEAPONS[e.weapon].kind === 'melee') { held.group.visible = performance.now() >= e.knifeGone; if (held.group.visible) e.knifeGone = 0; }
  // 부활 보호 막 (기획 5.3: 외형으로 보호 상태를 알 수 있게)
  const prot = e.alive && !!(e.flags & PF.protect);
  rig.bubble.visible = prot || (e.alive && !!(e.flags & PF.invuln) && !(e.flags & PF.phase)); // 위상 질주는 막 대신 잔상 (powers.js)
  if (rig.bubble.visible) { rig.bubble.position.set(e.pos.x, e.pos.y + 0.95, e.pos.z); bubbleMat.opacity = 0.12 + 0.06 * Math.sin(performance.now() / 120); }
  // 그래플 줄
  rig.rope.visible = e.alive && !!(e.flags & PF.grapple) && !!e.hook;
  if (rig.rope.visible) { const p = rig.rope.geometry.attributes.position; p.setXYZ(0, e.pos.x, e.pos.y + 1.3, e.pos.z); p.setXYZ(1, e.hook.x, e.hook.y, e.hook.z); p.needsUpdate = true; }
}

let lastFrameAt = 0;
// 그림자 대상 줄이기 (world.beginShadowCull 이 부른다): 그림자가 화면에 보일 수 없는 캐릭터는 이번 프레임 그림자 맵에서 뺀다.
// 모델·애니메이션·재질은 그대로이고 castShadow 만 껐다 켠다 (꺼진 것은 userData.csOff 로 기억해 정확히 되돌린다)
const _cb = new THREE.Box3();
function setCasting(rig, on) {
  if (rig.casting === on) return;
  rig.casting = on;
  const apply = o => {
    if (!o.isMesh) return;
    if (on) { if (o.userData.csOff) { o.castShadow = true; o.userData.csOff = false; } }
    else if (o.castShadow) { o.castShadow = false; o.userData.csOff = true; }
  };
  rig.soldier.root.traverse(apply);
  for (const g of rig.guns) { g.group.traverse(apply); if (g.twin) g.twin.group.traverse(apply); }
}
export function cullRemoteShadows(casts) {
  for (const e of remotes.values()) {
    const root = e.rig.soldier.root;
    if (!root.visible) continue;
    const p = root.position; // 발 위치. 자세·총 길이를 넉넉히 덮는 상자
    _cb.min.set(p.x - 1.6, p.y - 0.5, p.z - 1.6); _cb.max.set(p.x + 1.6, p.y + 2.8, p.z + 1.6);
    setCasting(e.rig, casts(_cb));
  }
}

export function updateRemotes(dt) {
  const rt = clock.render();
  const nowT = performance.now(), realDt = lastFrameAt ? (nowT - lastFrameAt) / 1000 : dt; lastFrameAt = nowT; // 진단용: 잘라내지 않은 실제 프레임 시간
  for (const e of remotes.values()) {
    const rig = e.rig, s = rig.soldier;
    if (!e.hasPos) { s.root.visible = false; rig.bar.visible = false; continue; }
    const p = sample(e.buf, rt);
    const px = e.pos.x, pz = e.pos.z;
    if (p && e.alive) {
      if (e.pos.distanceToSquared(new V3(p.x, p.y, p.z)) > 64) e.pos.set(p.x, p.y, p.z); // 순간이동·부활
      else e.pos.set(p.x, p.y, p.z);
      e.yaw = p.yaw; e.pitch = p.pitch; e.flags = p.f; e.weapon = p.w; e.hp = p.hp;
      e.vel.lerp(new V3(p.vx, p.vy, p.vz), 1 - Math.exp(-dt * 12));
      e.crouch = lerp(e.crouch, p.c, 1 - Math.exp(-dt * 14));
    }
    // 투명(스텔스): 적에게는 보이지 않는다 (가까우면 희미한 일렁임만)
    const stealth = e.alive && !!(e.flags & PF.stealth), ally = isAlly(e.team);
    const blink = e.alive && (e.flags & PF.protect) && Math.floor(performance.now() / 140) % 2;
    s.root.visible = !(stealth && !ally) && !blink;
    const dist = e.pos.distanceTo(camera.position);
    rig.bar.visible = e.alive && dist < TAG_RANGE && !(stealth && !ally);
    s.root.position.copy(e.pos); s.root.rotation.y = e.yaw + (spinAngle.get(e.id) || 0); // 난사 중에는 몸이 빙글 돈다 (보이는 모습만)
    animateBody(e, dt);
    for (const effect of e.fireEffects || []) effect();
    if (e.fireEffects) e.fireEffects.length = 0;
    finish(e, dt);
    // 진단: 이번 프레임에 이만큼 움직였는데 실제 속도로 갈 거리는 이만큼 (F3 의 "튐")
    if (p && e.alive) {
      if (e.renderTick != null) diag.remote(Math.hypot(e.pos.x - px, e.pos.z - pz), expectedTravel(e.buf, e.renderTick, rt, realDt), p.under);
      e.renderTick = rt;
    }
    // 발소리
    const moved = Math.hypot(e.pos.x - px, e.pos.z - pz);
    if (e.alive && moved > 0.001 && !(e.flags & (PF.air | PF.crouch | PF.slide)) && !stealth) {
      e.stepDist += moved;
      if (e.stepDist > 2.1) { e.stepDist = 0; const a = otherAt(e.pos); sfx.step(0.9 * a.att, a.pan); }
    }
  }
}
