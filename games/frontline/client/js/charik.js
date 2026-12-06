// 캐릭터 팔 IK (2-본 해석해) + 무기 쥐기. 스튜디오 캐릭터 보기가 쓰고, 나중에 게임의 3인칭·1인칭 캐릭터도 같이 쓴다.
//   규칙 (모델링/character/rigging_specification.md 4절):
//   - 무기는 오른손 그립(RightHandGrip / ViewmodelRightGrip)에 붙인다. 무기의 socket_hand_r 이 그 자리에 온다
//   - 왼손: 무기의 socket_hand_l 에 왼손 그립(LeftHandGrip)이 오도록 위팔·아래팔을 2-본 IK
//   - 팔이 닿지 않으면 목표를 총열 축을 따라 손 쪽으로 당긴다 (리치 = (위팔 + 아래팔) × 0.985)
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new THREE.Vector3();

export function setWorldQuaternion(obj, q) {
  const pq = obj.parent ? obj.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  obj.quaternion.copy(pq.invert().multiply(q));
  obj.updateMatrixWorld(true);
}

// Production rigs use +Y for segment length and X for the elbow hinge. Keep
// that frame for their small retarget offsets. Imported studio rigs may use a
// different primary axis; aim that axis instead of treating it as +Y.
function segmentAxis(child) {
  const p = child.position;
  return p.y > 0 && p.y >= Math.max(Math.abs(p.x), Math.abs(p.z))
    ? new THREE.Vector3(0, 1, 0) : p.clone().normalize();
}

// upper·lower·hand 3 뼈로 손(hand 원점)을 target(월드)에. pole = 팔꿈치가 향할 쪽(월드 점). 반환: 닿았는가
export function twoBoneIK(upper, lower, hand, target, pole, { preserveRoll = false } = {}) {
  upper.updateMatrixWorld(true);
  const a = upper.getWorldPosition(new THREE.Vector3()), b = lower.getWorldPosition(new THREE.Vector3()), c = hand.getWorldPosition(new THREE.Vector3());
  const la = a.distanceTo(b), lb = b.distanceTo(c), reach = (la + lb) * 0.985;
  const toT = target.clone().sub(a);
  const distance = toT.length();
  if (la < 1e-6 || lb < 1e-6) return false;
  const dist = Math.max(Math.abs(la - lb) + 1e-4, Math.min(distance, reach));
  const dir = distance > 1e-6 ? toT.divideScalar(distance) : c.clone().sub(a).normalize();
  if (dir.lengthSq() < 1e-8) dir.set(0, 0, -1);
  // 팔꿈치 자리: a→target 축에서 pole 쪽으로
  const cosA = Math.max(-1, Math.min(1, (la * la + dist * dist - lb * lb) / (2 * la * dist)));
  const side = pole.clone().sub(a); side.sub(dir.clone().multiplyScalar(side.dot(dir)));
  if (side.lengthSq() < 1e-8) {
    side.set(Math.abs(dir.x) < 0.8 ? 1 : 0, Math.abs(dir.x) < 0.8 ? 0 : 1, 0);
    side.addScaledVector(dir, -side.dot(dir));
  }
  side.normalize();
  const elbow = a.clone().addScaledVector(dir, cosA * la).addScaledVector(side, Math.sqrt(1 - cosA * cosA) * la);
  if (preserveRoll) {
    // Small corrections to already-authored legs must retain their axial roll.
    // Reframing them like an arm can turn the thigh inside the hip skin even
    // though the knee/ankle positions and segment lengths are correct.
    const turn = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), elbow.clone().sub(a).normalize());
    setWorldQuaternion(upper, turn.multiply(upper.getWorldQuaternion(new THREE.Quaternion())));
    const joint = lower.getWorldPosition(new THREE.Vector3()), end = hand.getWorldPosition(new THREE.Vector3());
    turn.setFromUnitVectors(end.sub(joint).normalize(), a.clone().addScaledVector(dir, dist).sub(joint).normalize());
    setWorldQuaternion(lower, turn.multiply(lower.getWorldQuaternion(new THREE.Quaternion())));
    return distance <= reach + 1e-4 && distance >= Math.abs(la - lb);
  }
  // Both segments share one hinge axis. A shortest-arc aim alone preserves the
  // clip's unrelated axial roll and bends the elbow sideways (up to 88 degrees).
  const hinge = side.clone().cross(dir).normalize();
  const frame = (direction, child) => {
    const y = direction.normalize(), z = hinge.clone().cross(y).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hinge, y, z))
      .multiply(new THREE.Quaternion().setFromUnitVectors(segmentAxis(child), new THREE.Vector3(0, 1, 0)));
  };
  setWorldQuaternion(upper, frame(elbow.clone().sub(a), lower));
  setWorldQuaternion(lower, frame(a.clone().addScaledVector(dir, dist).sub(elbow), hand));
  return distance <= reach + 1e-4 && distance >= Math.abs(la - lb);
}

// 손 뼈의 자식 그립(grip)이 월드 변환 gripWorld(Matrix4) 에 오도록 팔을 맞춘다
//   손 목표 = gripWorld × (손 기준 그립 행렬)^-1 → IK 로 손 위치, 그다음 손 회전
//   slide(월드 방향, 선택): 닿지 않으면 목표를 이 방향(총열을 따라 손잡이 쪽)으로 닿는 데까지 당긴다 (규칙 4절)
//   손목이 꺾이지 않게 (2026-11-27):
//   - 팔꿈치: 몸 기준 바깥·아래·뒤 pole 을 유지한다. 손바닥 회전으로 굽힘 면을 뒤집지 않는다
//   - 손목 꺾임 한계: opt.maxBend(rad). 왼손(받치는 손)은 기본 0.6 rad, 오른손은 총이 손에 붙어 있어 한계 없음
//   - 비틀림: 손을 돌린 만큼의 일부를 아래팔(꼬임 뼈 ForeArmTwist 가 있으면 그 뼈)이 나눠 받는다 → 손목 한 점에서 꼬이지 않는다
// 반환: { reached(원래 목표에 닿았나), slid(당긴 거리 m) } — 뼈가 없으면 null
const Y = new THREE.Vector3(0, 1, 0);
export function reachGrip(side, bones, gripName, gripWorld, pole, slide = null, opt = {}) {
  const S = side, upper = bones.get(`${S}UpperArm`), lower = bones.get(`${S}ForeArm`), hand = bones.get(`${S}Hand`), grip = bones.get(gripName);
  if (!upper || !lower || !hand || !grip) return false;
  hand.updateMatrixWorld(true);
  _m.copy(hand.matrixWorld).invert().multiply(grip.matrixWorld); // 손 기준 그립
  if (opt.effectorOffset) _m.setPosition(opt.effectorOffset);
  _m2.copy(gripWorld).multiply(_m.invert());                       // 손이 있어야 할 월드 변환
  const target = new THREE.Vector3(), q = new THREE.Quaternion();
  _m2.decompose(target, q, _s);
  upper.updateMatrixWorld(true);
  const a = upper.getWorldPosition(new THREE.Vector3()), b = lower.getWorldPosition(new THREE.Vector3()), c = hand.getWorldPosition(new THREE.Vector3());
  const la = a.distanceTo(b), lb = b.distanceTo(c);
  let slid = 0;
  if (slide) { // 어깨에서 리치 밖이면 slide 방향으로 당긴다: |target + slide·t − 어깨| = 리치 의 가장 작은 t
    const reach = (la + lb) * 0.985;
    const d = target.clone().sub(a), u = slide.clone().normalize();
    if (d.length() > reach) {
      const B = 2 * d.dot(u), C = d.lengthSq() - reach * reach, disc = B * B - 4 * C;
      if (disc >= 0) { const t = (-B - Math.sqrt(disc)) / 2; if (t > 0) { target.addScaledVector(u, t); slid = t; } }
    }
  }
  // 팔꿈치의 굽힘 면은 몸 기준 pole 이 정한다. 손바닥 회전은 손목에서 해결한다.
  // 손 방향을 pole 로 쓰면 장전 중 손바닥이 반 바퀴 도는 순간 팔꿈치가 반대편으로 튄다.
  const rest = hand.userData.rest || (hand.userData.rest = hand.quaternion.clone());
  const bend = pole;
  // 손바닥(그립)이 손 기준 어디에 있는지 (월드 길이) — 손목 꺾임을 줄이면 손바닥이 밀리므로 손목 목표를 옮겨 다시 푼다
  const o = opt.effectorOffset ? opt.effectorOffset.clone().multiply(hand.getWorldScale(new THREE.Vector3()))
    : grip.getWorldPosition(new THREE.Vector3()).sub(c).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()).invert());
  const gp = new THREE.Vector3().setFromMatrixPosition(gripWorld).add(target.clone().sub(new THREE.Vector3().setFromMatrixPosition(_m2)));
  const maxBend = opt.maxBend ?? (S === 'Left' ? 0.6 : Infinity);
  const wristTarget = target.clone();
  let okReach = false, want = null, twist = null;
  for (let it = 0; it < 8; it++) {
    okReach = twoBoneIK(upper, lower, hand, target, bend);
    // 손 회전 = 아래팔 × 쉬는 회전 × (꺾임 · 비틀림). 꺾임은 한계까지
    const fq = lower.getWorldQuaternion(new THREE.Quaternion());
    const d = fq.clone().multiply(rest).invert().multiply(q);           // 쉬는 손 기준 남은 회전
    twist = new THREE.Quaternion(0, d.y, 0, d.w); if (twist.lengthSq() < 1e-10) twist.identity(); else twist.normalize();
    const swing = d.clone().multiply(twist.clone().invert());
    const rawTwist = 2 * Math.atan2(twist.y, twist.w);
    const twistAngle = Math.atan2(Math.sin(rawTwist), Math.cos(rawTwist));
    const maxTwist = opt.maxTwist ?? Infinity;
    const twistLimited = Math.abs(twistAngle) > maxTwist;
    if (twistLimited) twist.setFromAxisAngle(Y, Math.max(-maxTwist, Math.min(maxTwist, twistAngle)));
    const ang = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
    if (ang > maxBend) swing.slerp(new THREE.Quaternion(), 1 - maxBend / ang);
    want = fq.multiply(rest).multiply(swing).multiply(twist);
    // 손목의 swing/twist 분해가 반 바퀴 경계를 지날 때도 한 프레임에 뒤집지 않는다.
    // 로컬 회전을 기억하므로 플레이어 yaw/카메라 이동은 지연시키지 않는다.
    if (opt.dt > 0 && hand.userData.ikWrist) {
      const old = rest.clone().invert().multiply(hand.userData.ikWrist);
      const oldTwist = new THREE.Quaternion(0, old.y, 0, old.w).normalize();
      const oldSwing = old.clone().multiply(oldTwist.clone().invert());
      const oldRaw = 2 * Math.atan2(oldTwist.y, oldTwist.w);
      const oldAngle = Math.max(-maxTwist, Math.min(maxTwist, Math.atan2(Math.sin(oldRaw), Math.cos(oldRaw))));
      const nextAngle = Math.max(-maxTwist, Math.min(maxTwist, twistAngle));
      const distance = oldSwing.angleTo(swing) + Math.abs(nextAngle - oldAngle);
      // Short authored cuts can rotate faster without changing bend/twist limits.
      const k = Math.min(1, opt.dt * (opt.wristSpeed ?? 8) / Math.max(1e-8, distance));
      // Interpolate the bounded twist angle, not the shortest quaternion arc.
      // +100 -> -100 degrees must pass through neutral, never through +/-180.
      const local = rest.clone().multiply(oldSwing.slerp(swing, k))
        .multiply(new THREE.Quaternion().setFromAxisAngle(Y, oldAngle + (nextAngle - oldAngle) * k));
      want = hand.parent.getWorldQuaternion(new THREE.Quaternion()).multiply(local);
    }
    // Retargeted joint offsets are not exactly on local Y. Even an unlimited
    // wrist must correct the actual palm residual after the hinge solve.
    const palm = hand.getWorldPosition(new THREE.Vector3()).add(o.clone().applyQuaternion(want));
    const err = gp.clone().sub(palm); if (err.lengthSq() < 1e-6) break;
    // 손목 한계에 걸린 목표를 반복 보정할 때 어깨 너머로 발산하지 않게 한다.
    err.clampLength(0, 0.025).multiplyScalar(0.65);
    // A bounded wrist can move the palm by up to twice its wrist offset.
    // A fixed 6cm cap left the LMG cover hand detached after limiting its bend.
    target.add(err).sub(wristTarget).clampLength(0, Math.min(0.12, 2 * o.length())).add(wristTarget);
  }
  if (!bones.get(`${S}ForeArmTwist`)) { // 꼬임 뼈가 없는 모델: 아래팔 전체가 일부를 받는다 (있으면 driveTwist 가 그 뼈에 준다)
    lower.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(segmentAxis(hand), 0.35 * 2 * Math.atan2(twist.y, twist.w)));
    lower.updateMatrixWorld(true);
  }
  setWorldQuaternion(hand, want);
  if (opt.dt > 0) hand.userData.ikWrist = hand.quaternion.clone();
  return { reached: okReach && slid === 0, slid };
}

// 무기의 부착 지점 월드 변환 (무기 축 그대로)
export function socketWorld(gun, name) {
  const s = gun.getObjectByName(name);
  if (!s) return null;
  gun.updateMatrixWorld(true);
  const p = s.getWorldPosition(new THREE.Vector3()), q = gun.getWorldQuaternion(new THREE.Quaternion());
  return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}

// 팔꿈치 방향: 어깨에서 바깥·아래·뒤 (forward = 캐릭터 정면)
export function elbowPole(bones, side, forward) {
  const up = bones.get(`${side}UpperArm`), chest = bones.get('Chest') || bones.get('ViewmodelChest');
  if (!up) return new THREE.Vector3();
  const sp = up.getWorldPosition(new THREE.Vector3()), cp = chest ? chest.getWorldPosition(new THREE.Vector3()) : sp.clone();
  const out = sp.clone().sub(cp); out.y = 0; if (out.lengthSq() < 1e-6) out.set(side === 'Left' ? 1 : -1, 0, 0); out.normalize();
  return sp.addScaledVector(out, 0.35).add(new THREE.Vector3(0, -0.45, 0)).addScaledVector(forward, -0.3);
}

// 손가락 쥐기 (캐릭터 손가락 뼈: {side}{Index|Middle|Ring|Little}{1..3} 는 로컬 −X 로 굽는다, 쉬는 회전 기준)
//   curl 0 = 편 손, 1 = 꽉 쥔 손. trigger = 검지만 따로 (방아쇠 손가락). 움직이는 손은 펴고 멈춘 손은 쥔다 → handCurl
const FINGERS = ['Index', 'Middle', 'Ring', 'Little'], BENDS = [0.95, 1.15, 0.75], _x = new THREE.Vector3(1, 0, 0), _zt = new THREE.Vector3(0, 0, 1), _fq = new THREE.Quaternion();
export function curlHand(bones, side, curl, trigger = null) {
  for (const f of FINGERS) {
    const c = f === 'Index' && trigger !== null ? trigger : curl;
    for (let k = 0; k < 3; k++) {
      const b = bones.get(`${side}${f}${k + 1}`); if (!b || !b.userData.rest) continue;
      b.quaternion.copy(b.userData.rest).multiply(_fq.setFromAxisAngle(_x, -c * BENDS[k]));
    }
  }
  // 엄지: 뿌리(로컬 +Z)는 검지 쪽으로 모으고, 끝마디는 감는다 → 쥘 때 엄지가 옆으로 튀어나오지 않는다
  const t1 = bones.get(`${side}Thumb1`);
  if (t1 && t1.userData.rest) t1.quaternion.copy(t1.userData.rest).multiply(_fq.setFromAxisAngle(_zt, (side === 'Left' ? 1 : -1) * 0.6 * curl));
  for (let k = 2; k <= 3; k++) {
    const b = bones.get(`${side}Thumb${k}`); if (b && b.userData.rest) b.quaternion.copy(b.userData.rest).multiply(_fq.setFromAxisAngle(_x, -0.45 * curl));
  }
  const h = bones.get(`${side}Hand`); if (h) h.updateMatrixWorld(true);
}
// 손이 빠르게 움직이면 펴고(잡으러 가는 중), 멈추면 쥔다(잡고 있다). key = 손마다 기억할 곳
export function handCurl(store, pos, dt, hold = 0.8, open = 0.2) {
  if (!store.p) { store.p = pos.clone(); store.c = hold; }
  const v = dt > 0 ? store.p.distanceTo(pos) / dt : 0; store.p.copy(pos);
  const want = hold - (hold - open) * Math.min(1, Math.max(0, (v - 0.4) / 1.4));
  store.c += (want - store.c) * (1 - Math.exp(-dt * 14));
  return store.c;
}

// 아래팔 꼬임 뼈(ForeArmTwist, 모델 V.10~): 손이 아래팔 축으로 돈 만큼의 k 를 받는다 → 비틀림이 손목 한 점이 아니라 아래팔에 퍼진다.
//   매 프레임 마지막(클립·IK 뒤)에 부른다. 손 뼈의 축(Y)과 아래팔 축이 같다 (손의 쉬는 회전은 축 둘레 90°)
const _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion();
export function driveTwist(bones, k = 0.55) {
  for (const S of ['Left', 'Right']) {
    const tb = bones.get(`${S}ForeArmTwist`), h = bones.get(`${S}Hand`);
    if (!tb || !h || !h.userData.rest) continue;
    _tq.copy(h.userData.rest).invert().multiply(h.quaternion);
    const raw = 2 * Math.atan2(_tq.y, _tq.w);
    const previous = tb.userData.twistAngle ?? 0;
    // 같은 회전인 q/-q 와 ±π 경계에서 꼬임 뼈가 198° 뒤집히지 않도록 각도를 이어 준다.
    const a = previous + Math.atan2(Math.sin(raw - previous), Math.cos(raw - previous));
    tb.userData.twistAngle = a;
    tb.quaternion.copy(tb.userData.rest || _tq2.identity()).multiply(_tq2.setFromAxisAngle(Y, a * k));
    tb.updateMatrixWorld(true);
  }
  driveJointSupports(bones);
}

// Mid-rotation joints carry the crease vertices instead of averaging two
// widely separated skin matrices. Their pivots stay at the actual joint.
const JOINT_SUPPORTS = [
  ['ShoulderSupport', 'UpperArm', 'Shoulder'],
  ['ElbowSupport', 'ForeArm', 'UpperArm'],
  ['WristSupport', 'Hand', 'ForeArmTwist'],
  ...['Thumb', 'Index', 'Middle', 'Ring', 'Little'].flatMap(f => [
    [f + '1Support', f + '1', 'Hand'], [f + '2Support', f + '2', f + '1'],
  ]),
];
export function driveJointSupports(bones) {
  for (const side of ['Left', 'Right']) {
    for (const [support, joint, parent] of JOINT_SUPPORTS) {
      const helper = bones.get(side + support), child = bones.get(side + joint);
      const from = bones.get(side + parent) || child?.parent;
      if (!helper || !child || !from) continue;
      const base = from.getWorldQuaternion(new THREE.Quaternion()).multiply(child.userData.rest);
      const target = child.getWorldQuaternion(new THREE.Quaternion());
      setWorldQuaternion(helper, base.slerp(target, .5));
    }
  }
}

// 받치는 손의 방향: 총 축(-Z) 둘레로 손바닥이 총열 쪽을 보게 돌린다. at = 총 그룹 좌표의 손 자리 (총열 아래면 그대로, 위면 뒤집어 덮는다)
const _z = new THREE.Vector3(0, 0, 1), _rq = new THREE.Quaternion();
export function palmToBore(gunQ, at, boreY = 0, out = new THREE.Quaternion()) {
  const x = at.x, y = at.y - boreY, r = Math.hypot(x, y);
  const roll = Math.atan2(x, -y) * Math.min(1, r / 0.03); // 총열 바로 옆(3cm 안)은 그대로 둔다
  return out.copy(gunQ).multiply(_rq.setFromAxisAngle(_z, roll));
}
