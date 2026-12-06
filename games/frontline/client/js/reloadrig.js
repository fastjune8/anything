// Blender-authored reload controls shared by first and third person.
// Hand controls use gun-local metres; elbow poles are offsets in body space.
// anim_spin deliberately affects only the weapon, never the wrist.
import * as THREE from 'three';
import { elbowPole, palmToBore, curlHand } from './charik.js';

export const RELOAD_LIMITS = { maxBend: 0.55, maxTwist: 1.75 };
export const reloadLimits = gun => gun?.reloadRig?.grip.userData.wristLimits || RELOAD_LIMITS;

export function reloadHand(g, side, gunWorld = g.group.matrixWorld) {
  const control = side === 'Left' ? g.handTarget : g.reloadRig?.right;
  const p = control ? control.position.clone().multiplyScalar(g.modelScale || 1) : new THREE.Vector3(0,
    side === 'Left' ? g.supportY ?? -0.05 : g.gripY ?? -0.085,
    side === 'Left' ? g.supportZ ?? -0.2 : g.gripZ ?? 0);
  // Decompose only proper (non-reflected) transforms. Mirrored guns pass a proper matrix.
  const q = new THREE.Quaternion(); gunWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3());
  if (g.reloadRig && control) {
    const stabilizer = side === 'Left' && g.holdPose?.leftStabilizer;
    if (stabilizer) {
      const weight = 1 - (g.holdPoleMix ?? 0), sq = new THREE.Quaternion().slerp(stabilizer.q, weight);
      p.applyQuaternion(sq).addScaledVector(stabilizer.p, weight); q.multiply(sq);
    }
    q.multiply(control.quaternion);
  }
  else if (side === 'Left') palmToBore(q, p, g.barrelY ?? 0, q);
  return new THREE.Matrix4().compose(p.applyMatrix4(gunWorld), q, new THREE.Vector3(1, 1, 1));
}

export function reloadPole(g, bones, side, forward, controlSide = side) {
  const c = g.reloadRig?.[controlSide === 'Left' ? 'leftPole' : 'rightPole'];
  if (!c) return elbowPole(bones, side, forward);
  const offset = c.position.clone();
  if (g.holdPose) {
    offset.lerp(g.holdPose.poles[controlSide], 1 - (g.holdPoleMix ?? 0));
  }
  const fit = bones.get(`${side}UpperArm`)?.userData.magazinePoles?.[g.reloadRig?.grip.userData.poleProfile || g.model];
  if (fit && controlSide === 'Left') {
    const f = g.reloadPhase || 0;
    const weight = THREE.MathUtils.smoothstep(f, 0, .12) * (1 - THREE.MathUtils.smoothstep(f, .64, .77)) * (g.reloadWeight ?? 1);
    offset.lerp(new THREE.Vector3(...fit), weight);
  }
  const back = forward.clone().negate().normalize(), right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
  return bones.get(`${side}UpperArm`).getWorldPosition(new THREE.Vector3())
    .addScaledVector(right, Math.abs(offset.x) * (side === 'Left' ? -1 : 1))
    .add(new THREE.Vector3(0, offset.y, 0)).addScaledVector(back, offset.z);
}

// Long fore-ends allow the support palm to sit a little closer to the receiver.
// Magazine/bolt contacts never slide: only the forward support zone does.
export function supportSlide(g, world = g.group.matrixWorld) {
  const p = g.handTarget?.position;
  if (!p || p.z > -0.17 || Math.abs(p.x) > 0.09 || p.y < -0.09) return null;
  return new THREE.Vector3(0, 0, 1).transformDirection(world);
}

// Each phalanx has a Blender-authored local delta, including thumb opposition.
// All controls use a canonical left hand; mirror local Y/Z for a right hand.
export function reloadFingerPose(g, bones, side, controlSide = side, weight = 1) {
  const controls = g?.reloadRig?.fingers?.[controlSide];
  if (!controls?.Index1) return false;
  const q = new THREE.Quaternion();
  for (const [name, control] of Object.entries(controls)) {
    const bone = bones.get(side + name);
    if (!control || !bone?.userData.rest) continue;
    q.copy(control.quaternion);
    const offset = bone.userData.reloadFingerOffset;
    if (offset) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...offset)));
    if (side === 'Right') q.set(q.x, -q.y, -q.z, q.w);
    q.slerp(new THREE.Quaternion(), 1 - weight);
    bone.quaternion.copy(bone.userData.rest).multiply(q);
  }
  bones.get(side + 'Hand')?.updateMatrixWorld(true);
  return true;
}

// A shell is held between the finger pads, not at the generic palm socket.
// Blend both the IK effector and its target so contact/release remains continuous.
export function reloadContact(g, bones, side, gripName, target) {
  const control = side === 'Left' ? g.reloadRig?.leftContact : null;
  if (!control) return { target };
  const hand = bones.get(side + 'Hand'), grip = bones.get(gripName);
  const index = bones.get(side + 'Index3'), thumb = bones.get(side + 'Thumb3');
  if (!hand || !grip || !index || !thumb) return { target };
  hand.updateWorldMatrix(true, true);
  const pinch = index.localToWorld(new THREE.Vector3(0, .015, 0))
    .add(thumb.localToWorld(new THREE.Vector3(0, .017, 0))).multiplyScalar(.5);
  const palmOffset = hand.worldToLocal(grip.getWorldPosition(new THREE.Vector3()));
  const pinchOffset = hand.worldToLocal(pinch);
  const effectorOffset = palmOffset.clone(), base = new THREE.Vector3().setFromMatrixPosition(target), p = base.clone();
  // Independent channels let the same hand brace the cylinder, carry the loader,
  // then close the cylinder. Authors crossfade contact weights without overlaps.
  const contacts = { x: control.userData, ...control.userData.additionalTargets };
  let remaining = 1;
  for (const [axis, spec] of Object.entries(contacts)) {
    const weight = Math.max(0, Math.min(remaining, control.position[axis] || 0));
    const part = g.animRoot.getObjectByName(spec.target);
    if (!part || weight < 1e-5) continue;
    part.updateWorldMatrix(true, false);
    const point = part.localToWorld(new THREE.Vector3(...(spec.point || [0, 0, 0])));
    p.addScaledVector(point.sub(base), weight);
    if (spec.effector !== 'palm') effectorOffset.addScaledVector(pinchOffset.clone().sub(palmOffset), weight);
    remaining -= weight;
  }
  return { target: target.clone().setPosition(p), effectorOffset };
}

export function reloadFingers(g, bones, weight = 1) {
  if (!g.reloadRig) return false;
  const v = g.reloadRig.grip.position;
  if (!reloadFingerPose(g, bones, 'Right', 'Right', weight)) curlHand(bones, 'Right', v.y * weight, v.z * weight);
  const left = g.twin?.reloadRig?.grip.position;
  if (!reloadFingerPose(left ? g.twin : g, bones, 'Left', left ? 'Right' : 'Left', weight)) {
    curlHand(bones, 'Left', (left ? left.y : v.x) * weight, left ? left.z * weight : null);
  }
  return true;
}

// Keep the weapon on its authored path while both arms solve toward it.
// Reattaching before the next mixer update reconstructs the unmodified base pose.
export function placeGun(g, parent, world) {
  parent.add(g.group); parent.updateWorldMatrix(true, false);
  new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(world)
    .decompose(g.group.position, g.group.quaternion, g.group.scale);
  g.group.updateMatrixWorld(true);
}
