// 총 동작 (게임 1인칭 · 스튜디오 모델 에디터가 같이 쓴다 → 에디터에서 본 그대로 게임에 나온다)
//   1) 모션 클립: Blender 에서 만든 클립(재장전 등, docs/GUN_MODELING.md 11)을 진행도(0~1)로 맞춘다. 왼팔은 anim_hand_l 을 따라간다
//   2) 총 전체의 움직임: 재장전 때 총을 기울였다 되돌리는 코드 동작 (클립에는 넣지 않는다)
import * as THREE from 'three';
import { attachDecor, tickDecor } from './gundecor.js';

// 총 객체에 모션 클립을 붙인다 (guns.js buildFromModel · 모델 에디터). root = 클립의 대상들이 들어 있는 물체
export function attachClips(gun, root, clips, armL) {
  attachDecor(gun, root);
  gun.animRoot = root; gun.armL = armL || null; gun.actions = {};
  gun.reloadRig = root.getObjectByName('anim_grip') ? {
    right: root.getObjectByName('anim_hand_r'),
    leftPole: root.getObjectByName('anim_pole_l'), rightPole: root.getObjectByName('anim_pole_r'),
    grip: root.getObjectByName('anim_grip'),
    leftContact: root.getObjectByName('anim_contact_l'),
    magazineContact: root.getObjectByName('anim_mag_contact'),
    magazineVisibility: root.getObjectByName('anim_mag_visibility'),
    discardedMagazine: root.getObjectByName('discarded_part_mag'),
    roundsVisibility: root.getObjectByName('anim_round_visibility'),
    fingers: Object.fromEntries(['Left', 'Right'].map(side => [side,
      Object.fromEntries(['Thumb', 'Index', 'Middle', 'Ring', 'Little'].flatMap(f => [1, 2, 3].map(k =>
        [f + k, root.getObjectByName(`anim_finger_${side === 'Left' ? 'l' : 'r'}_${f}${k}`)]))),
    ])),
  } : null;
  gun.clips = gun.reloadRig ? clips || [] : (clips || []).map(prepareHandPath);
  gun.handTarget = null;
  root.traverse(o => { if (!gun.handTarget && /^anim_hand_l/i.test(o.name)) gun.handTarget = o; });
  gun.handRest = gun.handTarget ? gun.handTarget.position.clone() : null;
  gun.handRestQ = gun.handTarget ? gun.handTarget.quaternion.clone() : null;
  if (gun.reloadRig?.discardedMagazine) gun.reloadRig.discardedMagazine.visible = false;
  const rounds = gun.reloadRig?.roundsVisibility;
  for (const [axis, name] of Object.entries(rounds?.userData.targets || {})) {
    const part = root.getObjectByName(name);
    if (part) part.visible = rounds.position[axis] > .5;
  }
  gun.whole = restOf(root, /^anim_gun/i);  // 총 전체(팔 포함)의 움직임
  gun.spin = restOf(root, /^anim_spin/i);  // 총 모양만 돌리기 (팔은 그대로)
  gun.cover = restOf(root, /^part_cover/i); // 급탄 덮개 (그 위의 조준경이 따라간다)
  return gun;
}

// 일부 원본 장전 클립은 왼손이 1~2키 사이에 15cm 이상 이동한다.
// 공통 1/3인칭 경로를 한 번만 재샘플링해 급격한 가감속을 완화한다.
// 시작·끝과 전체 장전 시간은 유지하고, 부품/탄약 판정 시간은 바꾸지 않는다.
const handPaths = new WeakMap();
function prepareHandPath(clip) {
  if (handPaths.has(clip)) return handPaths.get(clip);
  const tracks = clip.tracks.map(track => {
    if (!/^anim_hand_l[^.]*\.position$/i.test(track.name)) return track;
    const sample = track.createInterpolant(), times = [], values = [], duration = clip.duration;
    for (let frame = 0; frame <= 120; frame++) {
      const f = frame / 120, width = Math.min(0.014, f / 3, (1 - f) / 3);
      const p = [0, 0, 0];
      for (let tap = -3; tap <= 3; tap++) {
        const v = sample.evaluate((f + tap * width) * duration), weight = (4 - Math.abs(tap)) / 16;
        for (let axis = 0; axis < 3; axis++) p[axis] += v[axis] * weight;
      }
      times.push(f * duration); values.push(...p);
    }
    return new THREE.VectorKeyframeTrack(track.name, times, values);
  });
  const result = new THREE.AnimationClip(clip.name, clip.duration, tracks);
  handPaths.set(clip, result);
  return result;
}

function restOf(root, re) {
  let node = null; root.traverse(o => { if (!node && re.test(o.name)) node = o; });
  return node && { node, p: node.position.clone(), inv: node.quaternion.clone().invert() };
}
// 총이 크게 돌아가도 왼팔은 화면에서 방향을 지킨다 (손 자리만 따라간다). 같이 돌면 팔이 눈앞을 가린다
const _hand = new THREE.Vector3(), _tilt = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0);
function steadyArm(gun, turning) {
  const arm = gun.armL;
  if (!turning) { arm.quaternion.identity(); return; }
  arm.quaternion.copy(gun.motion.q).invert();
  if (gun.pistol) { // 권총은 손이 총에 겹치므로 팔을 아래에서 올라오게 눕힌다
    const k = Math.min(1, 2 * Math.acos(Math.min(1, Math.abs(gun.motion.q.w))) / 0.4);
    arm.quaternion.multiply(_tilt.setFromAxisAngle(_x, 0.6 * k));
  }
  _hand.set(0, gun.supportY ?? -0.07, gun.supportZ ?? -0.2);
  arm.position.add(_hand).sub(_hand.applyQuaternion(arm.quaternion));
}

// 총 모양을 돌려도(anim_spin) 빠져 있는 탄창은 같이 돌지 않는다 (제자리에서 벗어나 있으면 빠진 것으로 본다)
function keepLoose(gun) {
  const m = gun.mag;
  if (!m || !gun.magRest || m.parent !== gun.animRoot || m.position.distanceTo(gun.magRest) < 0.003) return;
  const k = gun.loose || (gun.loose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), on: false });
  k.p.copy(m.position); k.q.copy(m.quaternion); k.on = true;
  const root = gun.animRoot, s = root.scale.x || 1;
  _inv.copy(root.quaternion).invert();
  m.position.multiplyScalar(s).add(gun.spinRest.root).sub(root.position).applyQuaternion(_inv).divideScalar(s);
  m.quaternion.premultiply(_inv);
}
function restoreLoose(gun) {
  const k = gun.loose;
  if (k && k.on) { gun.mag.position.copy(k.p); gun.mag.quaternion.copy(k.q); k.on = false; }
}
const _inv = new THREE.Quaternion(), _grip = new THREE.Vector3();

// anim_spin: 쥔 손(그립)을 축으로 총 모양(모델·부착 파츠)만 돌린다 → 돌리는 동안에도 총이 손에서 떨어지지 않는다
function spinGun(gun) {
  const root = gun.animRoot, att = gun.att;
  if (!gun.spinRest) gun.spinRest = { root: root.position.clone(), att: att ? att.position.clone() : null };
  root.quaternion.multiplyQuaternions(gun.spin.node.quaternion, gun.spin.inv);
  _grip.set(0, gun.gripY ?? -0.085, gun.gripZ ?? 0);
  root.position.copy(gun.spinRest.root).sub(_grip).applyQuaternion(root.quaternion).add(_grip);
  if (att) { att.quaternion.copy(root.quaternion); att.position.copy(gun.spinRest.att).sub(_grip).applyQuaternion(root.quaternion).add(_grip); }
  keepLoose(gun);
}

// 급탄 덮개에 단 조준경 파츠를 덮개의 경첩 둘레로 같이 움직인다
function followCover(gun) {
  const { node, p, inv } = gun.cover, o = gun.opticGroup, s = gun.modelScale || 1;
  o.quaternion.multiplyQuaternions(node.quaternion, inv);
  o.position.copy(o.userData.base).addScaledVector(p, -s).applyQuaternion(o.quaternion).addScaledVector(node.position, s);
}
export const hasClip = (gun, name) => !!clipAction(gun, name);

// 이름으로 클립 동작 (없으면 null). 시간은 poseClip 이 직접 맞춘다
export function clipAction(gun, name) {
  if (!gun.actions) gun.actions = {};
  if (gun.actions[name] !== undefined) return gun.actions[name];
  const clip = (gun.clips || []).find(c => c.name === name);
  if (!clip || !gun.animRoot) return (gun.actions[name] = null);
  if (!gun.mixer) gun.mixer = new THREE.AnimationMixer(gun.animRoot);
  const a = gun.mixer.clipAction(clip); a.play(); a.paused = true;
  return (gun.actions[name] = a);
}

// 장전 취소/완료나 산탄 재장전 반복도 마지막 표시 자세에서 짧게 이어 준다.
// 믹서 원본 값을 먼저 복원해야 같은 샘플을 반복할 때 보정이 누적되지 않는다.
function restorePose(gun) {
  if (!gun.poseNodes) return;
  for (const v of gun.poseNodes) { v.node.position.copy(v.rawP); v.node.quaternion.copy(v.rawQ); }
}
function softenPose(gun, dt, handWeight, spinning) {
  if (!gun.poseNodes) {
    const names = new Set(gun.clips.flatMap(c => c.tracks.map(t => t.name.split('.')[0])));
    gun.poseNodes = [...names].map(n => gun.animRoot.getObjectByName(n)).filter(Boolean).map(node => ({
      node, rawP: node.position.clone(), rawQ: node.quaternion.clone(), p: node.position.clone(), q: node.quaternion.clone(),
    }));
  }
  // Save the unmodified mixer result even for static/reset samples. Three's
  // constant-track optimization otherwise keeps a contact weight at zero after
  // the first idle blend, because it does not rewrite an unchanged track.
  // The lower Viper ready pose needs a slightly softer return from reload.
  // Active manipulation/contact timing keeps the original blend.
  const tau = gun.weaponId === 'revolver' && !spinning ? .055 : .045;
  const k = dt > 0 ? 1 - Math.exp(-dt / tau) : 1;
  // Hold/reload elbow directions need the same cancellation blend as the hand.
  // Update once per pose sample so solving two arms cannot double the speed.
  const f = gun.reloadPhase || 0;
  const poleMix = THREE.MathUtils.smoothstep(f, 0, .12) * (1 - THREE.MathUtils.smoothstep(f, .88, 1)) * handWeight;
  gun.holdPoleMix = THREE.MathUtils.lerp(gun.holdPoleMix ?? 0, poleMix, k);
  for (const v of gun.poseNodes) {
    v.rawP.copy(v.node.position); v.rawQ.copy(v.node.quaternion);
    if (v.node === gun.handTarget && handWeight < 1) {
      v.node.position.lerp(gun.handRest, 1 - handWeight);
      v.node.quaternion.slerp(gun.handRestQ, 1 - handWeight);
    }
    if (v.node === gun.reloadRig?.leftContact) v.node.position.multiplyScalar(handWeight);
    if (handWeight < 1 && v.node.userData.idleRotation) {
      v.node.quaternion.slerp(new THREE.Quaternion().fromArray(v.node.userData.idleRotation), 1-handWeight);
    }
    if (handWeight < 1 && v.node.userData.idlePosition) {
      v.node.position.lerp(new THREE.Vector3().fromArray(v.node.userData.idlePosition), 1-handWeight);
    }
    // Optional Blender hold controls share the existing cancellation smoothing.
    // Reload contacts and manipulation keys take over during the active phase.
    const hold = gun.holdPose?.controls?.[v.node.name];
    if (hold) {
      v.node.position.lerp(hold.p, 1 - poleMix);
      v.node.quaternion.slerp(hold.q, 1 - poleMix);
    }
    v.node.position.copy(v.p.lerp(v.node.position, k)); v.node.quaternion.copy(v.q.slerp(v.node.quaternion, spinning && v.node === gun.spin?.node ? 1 : k));
  }
}

// 클립의 f(0~1) 지점 자세로 맞추고, 왼팔이 왼손 목표(anim_hand_l)를 따라가게 한다. 반환: 클립이 있었는가
//   anim_gun 이 있으면 그 움직임을 총 그룹에 준다 (whole = false 면 gun.motion 에만 남기고 부르는 쪽이 적용).
//   anim_spin 이 있으면 그 회전을 총 모양(모델·부착 파츠)에만 준다
export function poseClip(gun, name, f, whole = true, dt = 0, handWeight = 1) {
  const a = clipAction(gun, name);
  if (!a) return false;
  if (name.startsWith('reload') && handWeight > 0) gun.cycleBlocked = true;
  tickDecor(gun, dt);
  for (const other of Object.values(gun.actions)) if (other && other !== a) other.weight = 0;
  restoreLoose(gun); // 지난 장면에서 회전을 상쇄한 탄창은 믹서 값으로 되돌린 뒤 다시 계산한다
  restorePose(gun);
  a.weight = 1; a.time = Math.max(0, Math.min(1, f)) * a.getClip().duration; gun.mixer.update(0);
  gun.reloadPhase = f;
  gun.reloadWeight = handWeight;
  softenPose(gun, dt, handWeight, f > 0);
  if (gun.armL && gun.handTarget) gun.armL.position.subVectors(gun.handTarget.position, gun.handRest).multiplyScalar(gun.modelScale || 1); // 모델 안 좌표 → 총 그룹 좌표 (guns.js WEAPON_SCALE)
  const w = gun.whole;
  if (w) {
    const m = gun.motion || (gun.motion = { p: new THREE.Vector3(), q: new THREE.Quaternion() });
    m.p.subVectors(w.node.position, w.p).multiplyScalar(gun.modelScale || 1);
    m.q.multiplyQuaternions(w.node.quaternion, w.inv);
    if (whole && gun.group) { gun.group.position.copy(m.p); gun.group.quaternion.copy(m.q); }
  }
  if (gun.armL) steadyArm(gun, whole && w);
  if (gun.cover && gun.opticGroup) followCover(gun);
  if (gun.spin) spinGun(gun);
  const visibility = gun.reloadRig?.magazineVisibility, discarded = gun.reloadRig?.discardedMagazine;
  if (visibility && gun.mag) {
    gun.mag.visible = visibility.position.x > .5;
    if (discarded) {
      discarded.visible = visibility.position.y > .5;
      // Visibility must not overwrite the equipped extended/short magazine scale.
      discarded.scale.copy(gun.mag.scale);
    }
  }
  const rounds = gun.reloadRig?.roundsVisibility;
  if (rounds) for (const [axis, name] of Object.entries(rounds.userData.targets || {})) {
    const part = gun.animRoot.getObjectByName(name);
    if (part) part.visible = rounds.position[axis] > .5;
  }
  return true;
}

// A mechanical cycle follows the existing shot counter, not an independent
// recoil animation. Reload/cancel takes precedence and both views use this clock.
export function poseCycle(gun, elapsed, dt = 0, whole = false, shotId) {
  if (shotId !== undefined) {
    if (gun.lastCycleShot !== undefined && shotId > gun.lastCycleShot) gun.cycleBlocked = false;
    gun.lastCycleShot = shotId;
  } else if (elapsed < gun.lastCycleTime) gun.cycleBlocked = false;
  gun.lastCycleTime = elapsed;
  const duration = gun.reloadRig?.grip.userData.cycleDuration;
  if (!duration || gun.cycleBlocked || elapsed >= duration || elapsed < 0) return false;
  return poseClip(gun, 'cycle', elapsed / duration, whole, dt, 1);
}

export function reloadSoundSpec(gun, weapon) {
  const reload = gun?.reloadRig?.grip.userData.reloadSounds;
  return reload ? { ...weapon, snd: { ...weapon.snd, reload } } : weapon;
}

// 무기를 다시 꺼낼 때 숨기기 전 장전 자세를 이어 쓰지 않는다.
export function resetClipPose(gun) {
  gun.cycleBlocked = true; gun.lastCycleTime = -Infinity;
  restorePose(gun);
  gun.poseNodes = null;
  if (!poseClip(gun, 'reload', 0, false, 0, 0)) poseClip(gun, 'reload_shell', 0, false, 0, 0);
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 재장전 때 총 전체의 움직임 (진행도 f 0~1). shell = 산탄총 한 발씩 장전, first = 그중 첫 발
// 반환: { x, y, z, rx, ry, rz, magDrop } — 위치(m)·회전(rad) 더할 값, magDrop = 클립이 없는 총의 탄창 내림 정도(0~1)
export function reloadMotion(f, shell = false, first = true) {
  let down, magDrop = 0, z = 0, rz = 0;
  if (shell) {
    down = first ? smooth(0, 0.8, f) : 1;
    z = Math.sin(Math.PI * f) * 0.015 * (first ? 0 : 1);
  } else {
    down = smooth(0, 0.14, f) * (1 - smooth(0.86, 1, f));
    magDrop = smooth(0.15, 0.28, f) * (1 - smooth(0.5, 0.62, f));
    rz = Math.sin(f * Math.PI * 3) * 0.05 * down;
  }
  return { x: -0.03 * down, y: -0.075 * down, z, rx: 0.32 * down, ry: 0.15 * down, rz: rz + 0.42 * down, magDrop };
}
