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
  if (g.reloadRig && control) q.multiply(control.quaternion);
  else if (side === 'Left') palmToBore(q, p, g.barrelY ?? 0, q);
  return new THREE.Matrix4().compose(p.applyMatrix4(gunWorld), q, new THREE.Vector3(1, 1, 1));
}

export function reloadPole(g, bones, side, forward, controlSide = side) {
  const c = g.reloadRig?.[controlSide === 'Left' ? 'leftPole' : 'rightPole'];
  if (!c) return elbowPole(bones, side, forward);
  const back = forward.clone().negate().normalize(), right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
  return bones.get(`${side}UpperArm`).getWorldPosition(new THREE.Vector3())
    .addScaledVector(right, Math.abs(c.position.x) * (side === 'Left' ? -1 : 1))
    .add(new THREE.Vector3(0, c.position.y, 0)).addScaledVector(back, c.position.z);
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
  const weight = Math.max(0, Math.min(1, control?.position.x || 0));
  const part = control && g.animRoot.getObjectByName(control.userData.target);
  if (!part || weight < 1e-5) return { target };
  const hand = bones.get(side + 'Hand'), grip = bones.get(gripName);
  const index = bones.get(side + 'Index3'), thumb = bones.get(side + 'Thumb3');
  if (!hand || !grip || !index || !thumb) return { target };
  hand.updateWorldMatrix(true, true); part.updateWorldMatrix(true, false);
  const pinch = index.localToWorld(new THREE.Vector3(0, .015, 0))
    .add(thumb.localToWorld(new THREE.Vector3(0, .017, 0))).multiplyScalar(.5);
  const effectorOffset = hand.worldToLocal(grip.getWorldPosition(new THREE.Vector3()))
    .lerp(hand.worldToLocal(pinch), weight);
  const p = new THREE.Vector3().setFromMatrixPosition(target)
    .lerp(part.localToWorld(new THREE.Vector3(...(control.userData.point || [0, 0, 0]))), weight);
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
