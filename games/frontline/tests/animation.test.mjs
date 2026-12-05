// 실제 GLB/Three.js 컨트롤러를 실행한다. 합성 뼈만 검사하면 클립과 IK 사이의 튐을 놓친다.
import assert from 'node:assert/strict';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS } from './animation-fixture.mjs';
const { twoBoneIK, reachGrip } = await import('../client/js/charik.js');
const { poseClip, resetClipPose } = await import('../client/js/gunanim.js');
const { sightFor, defaultParts, SIGHTS } = await import('../client/js/weaponview.js');
const dt = 1 / 60, pos = b => b.getWorldPosition(new THREE.Vector3());
function sample(a) {
  a.root.updateMatrixWorld(true);
  return ['Left', 'Right'].map(side => ({
    elbow: pos(a.bones.get(side + 'ForeArm')),
    wrist: a.bones.get(side + 'Hand').quaternion.clone(),
    twist: a.bones.get(side + 'ForeArmTwist').quaternion.clone(),
  }));
}
for (const w of WEAPONS.filter(w => !['melee', 'kunai'].includes(w.kind))) {
  const a = TPAnimator.create(), g = buildGun(w.id, false, {}, false), s = newCharState();
  assert(a && g.clips?.length, `${w.id}: real assets loaded`);
  if (w.kind === 'akimbo') g.twin = buildGun(w.id, false, {}, false);
  a.setGun(g); s.rifle = true;
  // 한 걸음 전체와 전후좌우 이동: 총이 발밑을 보거나 상체가 뒤로 눕지 않는다.
  for (const [fwd, side] of [[1.6, 0], [4.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
    Object.assign(s, { fwd, side, ads: 0, reloadF: null });
    for (let frame = 0; frame < 120; frame++) {
      a.update(dt, s);
      if (frame < 30) continue;
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(g.group.getWorldQuaternion(new THREE.Quaternion()));
      // Viper's one-hand ready pose deliberately points upward; ADS is checked below.
      if (w.id === 'revolver') assert(forward.y > .22 && forward.y < .45, 'revolver: raised moving ready pose');
      else assert(forward.y > -0.16 && forward.y < 0.08, `${w.id}: moving muzzle pitch`);
      if (fwd > 0) assert(pos(a.bones.get('Chest')).z < pos(a.bones.get('Hips')).z + 0.015, `${w.id}: forward balance`);
    }
  }
  Object.assign(s, { fwd: 0, side: 0, ads: 0, shell: w.id === 'm870' });
  for (let frame = 0; frame < 90; frame++) a.update(dt, s);
  const restTwist = sample(a).map(b => b.twist.clone());
  let prev = sample(a), elbowStep = 0, wristStep = 0, twistStep = 0;
  const frames = Math.ceil(w.reload / dt);
  for (let frame = 0; frame <= frames; frame++) {
    s.reloadF = frame / frames; a.update(dt, s);
    const now = sample(a);
    for (let side = 0; side < 2; side++) {
      assert(now[side].elbow.toArray().every(Number.isFinite), `${w.id}: finite IK`);
      elbowStep = Math.max(elbowStep, now[side].elbow.distanceTo(prev[side].elbow));
      wristStep = Math.max(wristStep, now[side].wrist.angleTo(prev[side].wrist));
      twistStep = Math.max(twistStep, now[side].twist.angleTo(prev[side].twist));
    }
    prev = now;
  }
  assert(elbowStep < 0.095, `${w.id}: elbow jumped ${elbowStep}m`);
  assert(wristStep < 0.28, `${w.id}: wrist flipped ${wristStep}rad`);
  assert(twistStep < 0.22, `${w.id}: twist flipped ${twistStep}rad`);
  // 취소 직후 총/손을 첫 프레임으로 순간이동시키지 않고 준비 자세로 복귀한다.
  for (let frame = 0; frame < 45; frame++) { s.reloadF = frame / 60; a.update(dt, s); }
  const before = pos(a.bones.get('RightHandGrip'));
  s.reloadF = null; a.update(dt, s);
  assert(before.distanceTo(pos(a.bones.get('RightHandGrip'))) < 0.06, `${w.id}: reload cancel snap`);
  for (let frame = 0; frame < 90; frame++) a.update(dt, s);
  assert(g.motion.p.length() < 0.001 && g.motion.q.angleTo(new THREE.Quaternion()) < 0.005, `${w.id}: reload returns to rest`);
  sample(a).forEach((b, i) => assert(b.twist.angleTo(restTwist[i]) < 0.15, `${w.id}: twist returns to rest ${b.twist.angleTo(restTwist[i])}`));
  // 카메라와 몸 방향이 달라도 조준 축을 맞춘다.
  for (const yaw of [0.8, -2.5]) for (const pitch of [-0.7, 0.7]) {
    a.root.rotation.y = yaw; s.pitch = pitch; s.ads = 1;
    for (let frame = 0; frame < 60; frame++) a.update(dt, s);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(g.group.getWorldQuaternion(new THREE.Quaternion()));
    const aim = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    assert(f.angleTo(aim) < 0.035, `${w.id}: yaw/pitch aim mismatch ${f.angleTo(aim)}`);
  }
  console.log(`✓ ${w.id}: walk/strafe, reload, cancel, aim (elbow ${(elbowStep * 100).toFixed(1)}cm/frame)`);
}
// 스튜디오처럼 같은 시각을 여러 번 표시해도 보정이 누적되지 않는다.
const gun = buildGun('m249', false, {}, false);
for (let i = 0; i < 120; i++) poseClip(gun, 'reload', 0.4, true, dt);
const hold = gun.handTarget.position.clone();
for (let i = 0; i < 120; i++) poseClip(gun, 'reload', 0.4, true, dt);
assert(hold.distanceTo(gun.handTarget.position) < 1e-5, 'held reload pose does not drift');
resetClipPose(gun);
assert(gun.motion.p.length() < 0.001 && gun.handTarget.position.distanceTo(gun.handRest) < 0.001, 're-equipped weapon starts at rest');
const dual = WEAPONS.find(w => w.id === 'akimbo');
assert.equal(sightFor(dual, { optic: [0, 0] }), 'dual');
assert.deepEqual(defaultParts(dual), {});
assert.equal(SIGHTS.dual.crosshair, 1);
// 수직/동일 위치 목표: pole 과 팔 축이 겹쳐도 NaN/과신전이 없다.
const up = new THREE.Bone(), low = new THREE.Bone(), hand = new THREE.Bone(); up.add(low); low.add(hand); low.position.y = hand.position.y = 0.3;
for (const y of [0, 0.2, 0.8]) {
  const reached = twoBoneIK(up, low, hand, new THREE.Vector3(0, y, 0), new THREE.Vector3(0, -1, 0));
  assert(pos(hand).toArray().every(Number.isFinite));
  if (y === 0.8) assert.equal(reached, false);
}
console.log('✓ dual focus sight, stable held poses, IK singularities');

// Studio accepts imported armatures whose segment length is not local +Y.
// A correct wrist orientation must not hide a displaced hand origin.
for (const axis of [[1,0,0],[-1,0,0],[0,0,1],[0,-1,0]]) {
  const root=new THREE.Group(), upper=new THREE.Bone(), lower=new THREE.Bone(), hand=new THREE.Bone(), grip=new THREE.Bone();
  root.position.set(.2,.9,-.1);root.rotation.set(.1,.4,-.1);root.add(upper);upper.add(lower);lower.add(hand);hand.add(grip);
  lower.position.fromArray(axis).multiplyScalar(.27);hand.position.fromArray(axis).multiplyScalar(.25);grip.position.set(.08,-.02,0);
  const bones=new Map([['RightUpperArm',upper],['RightForeArm',lower],['RightHand',hand],['RightHandGrip',grip]]);
  root.updateMatrixWorld(true);
  const target=new THREE.Vector3(.05,1,.28), world=new THREE.Matrix4().compose(target,new THREE.Quaternion().setFromEuler(new THREE.Euler(.1,2.8,.2)),new THREE.Vector3(1,1,1));
  reachGrip('Right',bones,'RightHandGrip',world,new THREE.Vector3(-.3,.6,.2));
  assert(pos(grip).distanceTo(target)<.002,`imported ${axis} arm misses its grip`);
}
console.log('✓ imported X/Z/reversed-axis studio rigs retain hand contact');
