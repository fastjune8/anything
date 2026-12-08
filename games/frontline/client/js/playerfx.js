// 내 시뮬레이션 사건의 연출: 걸음·착지·재장전·스킬·사격 → 소리, 궤적, 탄흔, 총구 불빛, 총 모델 반동, 맞힌 표시.
//   predict.js(예측·넷코드)는 이 모듈을 모른다 — 사건만 onSimEvents 로 흘려보내고, 여기서 받아 그린다. 피해는 서버가 판정한다.
//   시선·화면 흔들림 수치는 recoil.js, 조준 방식별 배율은 weaponview.js.
import * as THREE from 'three';
import { castRay, castMelee } from '/shared/sim/hitscan.js';
import { KIND_NAME } from '/shared/sim/thread.js';
import { colliders, camera } from './scene.js';
import { sfx, swingSound, reloadSound } from './sfx.js';
import { impact, addTracer, muzzleLight } from './fx.js';
import { skillFeedback, sigPulse } from './feedback.js';
import { castSkillFx, powerVfx, sigVfx } from './vfx.js';
import { railShot, barrageWave, flameShot, feetFn, handAt } from './powers.js';
import { skillAt, modeOn } from '/shared/sim/firemodes.js';
import { myMuzzle } from './muzzlefx.js';
import { startDashFx } from './dashfx.js';
import { flashSkill } from './hud.js';
import { liveTargets } from './remotes.js';
import { guns, muzzleAnchor } from './viewmodel.js';
import { onSimEvents } from './predict.js';
import { momentumOf } from '/shared/sim/player.js';
import { noteShot, applyRecoil, updateRecoil } from './recoil.js';
import { viewOf } from './weaponview.js';
import { me, wp, game } from './state.js';
import { lerp } from './util.js';
import { WEAPONS } from '/shared/weapons.js';
import { reloadSoundSpec } from './gunanim.js';

const MOVEMENT_SKILLS = new Set(['dash', 'slash', 'backstep', 'phase']);
// 켜고 끄기·다음 사격 강화의 안내와 몸 주위 빛
const CAST = { burst: ['점사', 0x8dffb0], binary: ['바이너리 트리거', 0xff62e0], brace: ['자세고정', 0x38d6ff], slug: ['슬러그 장전', 0xffd27a], incendiary: ['소이탄 장전', 0xff7a1a], railgun: ['레일건 충전', 0x38d6ff], roulette: ['러시안 룰렛', 0xffc22e], launcher: ['유탄 모드', 0x8dff5a], barrage: ['난사!', 0xff9a30], phase: ['위상 질주', 0x7a6aff], adrenaline: [null, 0xff4a4a] };
const KUNAI = WEAPONS.find(w => w.kind === 'kunai');

// 시전 연출을 sigfx.js 가 따로 그리는 스킬은 공용 감김 줄기(powerVfx.charge)를 겹치지 않는다
const SIG_CAST = new Set(['adrenaline', 'burst', 'binary', 'slug', 'incendiary', 'railgun', 'roulette', 'launcher']);
// 1인칭 화면에서 한 번 번쩍이는 것 (feedback.css #fx-sig)
const SIG_ONCE = { slash: 'slash' };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _mz = new THREE.Vector3();
let fanUntil = 0;

let reloadEv = 0, reloading = false, sprinting = false;
const pendingShots = [];
// The shot counter first places the revolver at its discharge key. Emit sound
// and muzzle effects after that frame's viewmodel update, at the current socket.
export function flushPlayerShots() {
  for (const shot of pendingShots) if (game.joined) onShot(shot, false);
  pendingShots.length = 0;
}
// 시뮬레이션 사건 → 소리·궤적·반동·화면 표시 (predict.js 의 onSimEvents 로 받는다)
function onEvents(ev) {
  const mv = ev.move;
  if (mv) {
    if (mv.vaultStart) sfx.step(0.8);
    if (mv.vaultDone) sfx.land(0.45);
    if (mv.landed) sfx.land(mv.landed);
    if (mv.slideStart) { sfx.whoosh(0); sfx.step(0.9); if (mv.slideBoost > 1) startDashFx(); }
    if (mv.jumped) sfx.step(0.5);
    if (mv.slideJump) sfx.whoosh(0);
    if (mv.ledgePop) { sfx.whoosh(0); sfx.step(0.7); } // 줄 끝에서 턱 넘기
    if (mv.ledgeDone) sfx.land(0.35);
    if (mv.moved > 0.0005) {
      wp.stepDist += mv.moved; wp.bobPhase += mv.moved * (wp.sprinting ? 2.6 : 3.1);
      if (wp.stepDist > (wp.sprinting ? 2.4 : me.crouch ? 1.6 : 2.0)) { wp.stepDist = 0; if (me.slide <= 0) sfx.step(me.crouch ? 0.3 : wp.sprinting ? 1 : 0.7); }
    }
  }
  if (ev.swap) { sfx.stopGroup('reload:self'); sfx.mech('draw'); reloadEv = 0; }
  if (ev.reload) { sfx.stopGroup('reload:self'); reloadEv = 0; const sk = me.lo[me.ps.cur].skill; if (sk?.effect === 'fastreload') { sigVfx.reloadSnap(handAt(me.id, _b)); sigPulse('snap'); sfx.skill('fastreload'); } }
  if (ev.dry) sfx.mech('dry');
  if (ev.shell) reloadEv = 0; // 한 발씩 장전: 다음 발의 소리 순서를 처음부터
  // 장전 소리: 무기의 장전 동작에 맞춘 순서 (weapons.json snd.reload)
  const ws = me.ps.w[me.ps.cur];
  if (reloading && ws.rl <= 0) sfx.stopGroup('reload:self');
  reloading = ws.rl > 0;
  if (ws.rl > 0) reloadEv = reloadSound(reloadSoundSpec(guns[wp.cur],me.lo[me.ps.cur].w), 1 - ws.rl / ws.rlT, reloadEv, ws.rlT);
  if (me.ps.sprinting && !sprinting && me.lo[me.ps.cur].skill?.effect === 'sprint') { sigVfx.sprintStart(me.pos, _a.set(me.ps.vx, 0, me.ps.vz).normalize()); skillFeedback('sprint'); sfx.skill('sprint'); }
  sprinting = me.ps.sprinting;
  if (ev.skills) for (const s of ev.skills) onSkill(s.effect, s.on, s.slot);
  if (ev.grapple) sigVfx.grappleHook(muzzleWorld(_mz), _b.set(ev.grapple.x, ev.grapple.y, ev.grapple.z));
  if (ev.grenade) { // 유탄 모드의 한 발
    muzzleWorld(_mz); noteShot(); wp.shots++; wp.vmKick = 1.7; wp.flashT = .06; sfx.power('launch');
    powerVfx.slug(_mz, _b.copy(_mz).addScaledVector(camera.getWorldDirection(_a), 1.4)); applyRecoil({ ...me.lo[ev.grenade.slot].w, recoilV: 1.6, recoilH: .4 });
  }
  if (ev.barrage) for (const w of ev.barrage) { barrageWave(_b.set(me.ps.x, me.ps.y, me.ps.z), me.lo[w.slot].skill.radius, true, me.lo[w.slot].wi, 0, 0, 1); wp.vmKick = 1.3; wp.flashT = .05; wp.shots++; wp.side = w.wave % 2; }
  if (ev.knife) { sfx.power('knife'); wp.swing = 1; }
  if (ev.click) { sfx.mech('dry', 1); sfx.mech('hammer', .7, 0, .05, 'revolver'); wp.vmKick = .35; flashSkill('찰칵 — 빈 칸'); }
  if (ev.rouReady) { sfx.mech('cylclose', 1, 0, 0, 'revolver'); powerVfx.charge(_b.set(me.ps.x, me.ps.y + 1, me.ps.z), 0xffc22e); }
  if (ev.grappleMiss) flashSkill('닿는 곳이 없다');
  // 쿠나이 (shared/sim/kunai.js 의 사건)
  if (ev.kuThrow) for (const h of ev.kuThrow) { swingSound(KUNAI, 1, h ? 0.3 : -0.3); wp.kThrow[h] = 1; }
  if (ev.kuAnchor) for (const h of ev.kuAnchor) { const k = me.ps.ku[h]; _b.set(k.x, k.y, k.z); impact(_b, k.n); sfx.mech('magin', 0.45); }
  if (ev.kuRecall) sfx.whoosh(0);
  if (ev.kuReady) sfx.mech('draw', 0.35);
  if (ev.kmode !== undefined) { flashSkill(ev.kmode ? '설치 모드 — 와이어' : '기동 모드 — 끌려가기'); sfx.mech('dry', 0.6); }
  if (ev.kunaiFail) flashSkill(ev.kunaiFail);
  if (ev.wire) { sfx.mech('bolt', 1); flashSkill(KIND_NAME[ev.threadKind] ? `${KIND_NAME[ev.threadKind]} 설치` : '와이어 설치'); }
  if (ev.pin) { sfx.mech('magin', 0.6); for (const s of ev.pin) { const p = me.ps.pins[s]; _b.set(p.x, p.y, p.z); impact(_b, p.n); } }
  if (ev.areaEnd) flashSkill('영역이 풀렸다');
  for (const shot of ev.shots) {
    if (WEAPONS[shot.wi].id === 'revolver') { wp.shots++; pendingShots.push(shot); }
    else onShot(shot);
  }
}
function onSkill(effect, on, slot) {
  const ps = me.ps, sk = me.lo[slot ?? ps.cur]?.skill;
  _a.set(-Math.sin(ps.yaw) * Math.cos(ps.pitch), Math.sin(ps.pitch), -Math.cos(ps.yaw) * Math.cos(ps.pitch));
  if (ps.mo && MOVEMENT_SKILLS.has(effect)) _a.set(ps.mo.vx, 0, ps.mo.vz).normalize();
  if (effect === 'backstep') _a.negate();
  _b.set(ps.x, ps.y + 1, ps.z);
  castSkillFx(effect, { pos: _b, dir: _a, team: me.team, self: true, id: me.id, on, dur: sk?.dur, dist: sk?.dist, at: feetFn(me.id) }); skillFeedback(effect);
  if (SIG_ONCE[effect]) sigPulse(SIG_ONCE[effect]);
  if (effect === 'fanning') fanUntil = performance.now() + 700;
  else if (effect === 'phase') powerVfx.phaseStart(me.id, me.pos, _a, true);
  if (on === false) sfx.power(effect === 'brace' ? 'unbrace' : 'off'); else sfx.skill(effect);
  const cast = CAST[effect];
  if (cast) {
    if (effect === 'brace') powerVfx.brace(_c.set(ps.x, ps.y, ps.z), true, on);
    else if (on !== false && !SIG_CAST.has(effect)) powerVfx.charge(_c.set(ps.x, ps.y + 1, ps.z), cast[1]);
    if (cast[0]) flashSkill(on === undefined ? cast[0] : `${cast[0]} ${on ? '켜짐' : '꺼짐'}`);
  }
  if (MOVEMENT_SKILLS.has(effect)) startDashFx();
  else if (effect === 'grapple') sfx.mech('bolt', 1);
  else if (effect === 'kunai' && me.ps.mo?.k === 'kpull') startDashFx();
}
function muzzleWorld(out) {
  const anchor = muzzleAnchor();
  if (guns[wp.cur]?.rigidParts && anchor) {
    anchor.getWorldPosition(out); return camera.localToWorld(out);
  }
  const k = wp.adsT; return out.set(lerp(0.13, 0, k) * (wp.side ? -1 : 1), lerp(-0.11, -0.04, k), -0.75).applyQuaternion(camera.quaternion).add(camera.position);
}

function onShot(shot, count = true) {
  const w = me.lo[shot.slot].w, targets = liveTargets();
  noteShot(); if (count) wp.shots++; wp.side = w.kind === 'akimbo' ? shot.n % 2 : 0;
  if (shot.melee) {
    wp.swing = 1; wp.meleeCut = shot.meleeCut ?? 0; swingSound(w);
    const h = castMelee(shot.o, me.ps.yaw, me.ps.pitch, shot.range, colliders, targets);
    if (h) { impact(_b.set(h.end.x, h.end.y, h.end.z), 6); sfx.impact(1, 0); }
    return;
  }
  muzzleWorld(_mz);
  const heavy = shot.kind === 'slug' || shot.kind === 'rail' || shot.kind === 'flame';
  let first = true;
  for (const d of shot.dirs) {
    const r = castRay(shot.o, d, shot.range, colliders, targets, shot.pierce, -1, shot.kind === 'rail');
    _b.set(r.end.x, r.end.y, r.end.z);
    if (shot.kind !== 'rail') impact(_b, r.hits.length ? 6 : r.n);
    if (shot.kind === 'rail') railShot(_mz, _b, true);
    else if (shot.kind === 'slug') powerVfx.slug(_mz, _b);
    else if (shot.kind === 'roulette') powerVfx.lucky(_mz, _b);
    else {
      // 바이너리 트리거: 두 번째 탄은 옆 총열에서
      _c.copy(_mz); if (!first && modeOn(me.ps, me.lo, shot.slot, 'binary')) _c.addScaledVector(_a.set(1, 0, 0).applyQuaternion(camera.quaternion), -.09);
      addTracer(_c, _b);
    }
    first = false;
  }
  if (shot.cone) flameShot(_mz, _a.set(shot.aim.x, shot.aim.y, shot.aim.z), shot.cone.range, shot.cone.angle);
  const kick = shot.kick * (heavy ? 1.5 : 1);
  if (!shot.steady) applyRecoil(kick === 1 ? w : { ...w, recoilV: w.recoilV * kick, recoilH: w.recoilH * kick }); // 시선·화면 반동 (recoil.js). 점사는 반동이 없다
  wp.vmKick = shot.charged || heavy ? 1.8 : shot.steady ? .45 : 1; wp.flashT = 0.045;
  if (heavy) sfx.power(shot.kind); else if (shot.kind === 'roulette') { sfx.power('lucky'); flashSkill('실탄!'); }
  const ads = viewOf(wp.cur).ads, g = guns[wp.cur]; // 조준 방식별 화염 배율 (weaponview.js)
  const flashScale = (w.pellets > 1 || w.scope ? 1.5 : 1) * (1 - ads.flash * wp.adsT) * (shot.charged ? 1.6 : 1);
  if (g) { g.flash.rotation.z = Math.random() * Math.PI; g.flash.scale.setScalar(flashScale * (0.8 + Math.random() * 0.5)); }
  const anchor = muzzleAnchor();
  if (anchor) myMuzzle(anchor, flashScale);
  muzzleLight.position.copy(_mz); muzzleLight.intensity = 60 * (1 - ads.light * wp.adsT);
  sfx.shot(w);
  // 스킬별 사격 연출 (sigfx.js): 차지 샷·백스텝 강화탄·과열·반동 이동·모멘텀·패닝
  const skill = me.lo[shot.slot].skill?.effect, aim = camera.getWorldDirection(_a);
  if (shot.charged) { sfx.mech('bolt', 1); if (skill === 'backstep') sigVfx.empoweredShot(_mz, _b); else sigVfx.chargedShot(_mz, aim); skillFeedback('charge'); }
  if (heavy) skillFeedback('charge');
  if (skill === 'overheat') sigVfx.overheatShot(_mz, aim, me.ps.w[shot.slot].heat);
  else if (skill === 'kickback') sigVfx.kickbackShot(_mz, aim, me.pos);
  else if (skill === 'fanning' && performance.now() < fanUntil) { sigVfx.fanningShot(_mz, aim); fanUntil = performance.now() + 250; }
  const mom = skillAt(me.lo, shot.slot, 'momentum');
  if (mom && momentumOf(me.ps, mom) > .45) sigVfx.momentumShot(_mz, aim);
  if (w.bolt) sfx.mech('bolt', 1, 0, 0.5, w.id);
  if (w.shell && !w.snd.pump) sfx.mech('pump', 1, 0, 0.28, w.id); // 펌프를 별도 단계음으로 재생
}

// 매 프레임: 반동·흔들림·총구 불빛이 풀린다
export function updatePlayerFx(dt) {
  updateRecoil(dt);
  if (!me.alive || me.ps.w[me.ps.cur].rl <= 0) { sfx.stopGroup('reload:self'); reloading = false; }
  wp.vmKick *= Math.exp(-dt * 16); wp.swing = Math.max(0, wp.swing - dt * 3.2);
  wp.flashT -= dt;
  const g = guns[wp.cur];
  if (g) g.flash.visible = wp.flashT > 0;
  muzzleLight.intensity *= Math.exp(-dt * 40);
  if (wp.flashT <= 0) muzzleLight.intensity = 0;
  if (muzzleLight.intensity < 0.05) muzzleLight.intensity = 0;
}

onSimEvents(onEvents);
