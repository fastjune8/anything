import assert from 'node:assert/strict';
import { THREE as T, TPAnimator, newCharState, buildGun, WEAPONS } from './animation-fixture.mjs';
import { poseClip, resetClipPose } from '../client/js/gunanim.js';

const handOrientation = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
  new T.Vector3(0,1,0), new T.Vector3(0,0,-1), new T.Vector3(-1,0,0)));
const flex = bone => -new T.Euler().setFromQuaternion(bone.userData.rest.clone().invert().multiply(bone.quaternion), 'XYZ').x;
for (const id of ['ar','mp5','awm','m249']) {
  const g = buildGun(id,false,{},false), a = TPAnimator.create(), s = newCharState();
  const control = g.reloadRig.magazineContact, stages = control.userData.stages;
  assert(stages.grasp < stages.extract && stages.extract < stages.exchange
    && stages.exchange < stages.newGrip && stages.newGrip < stages.seat && stages.seat < stages.release);
  const rest = g.mag.position.clone();
  poseClip(g,'reload',stages.grasp + .02,false,0);
  assert(g.mag.position.distanceTo(rest)<.001, `${id}: magazine must remain seated until grasp completes`);
  poseClip(g,'reload',stages.extract + .04,false,0);
  assert(g.mag.position.distanceTo(rest)>.02, `${id}: extraction follows the grasp`);
  poseClip(g,'reload',.42,false,0);
  assert(g.mag.visible && g.reloadRig.discardedMagazine.visible, `${id}: separate old and replacement magazines`);
  assert(g.mag.position.distanceTo(g.reloadRig.discardedMagazine.position)>.06, `${id}: old magazine must leave the pickup point`);
  // Part upgrades retain their scale through the exchange and cancellation.
  g.mag.scale.y = 1.3;
  poseClip(g,'reload',.45,false,0);
  assert.equal(g.mag.scale.y,1.3); assert.equal(g.reloadRig.discardedMagazine.scale.y,1.3);
  g.mag.scale.y = 1; resetClipPose(g);
  assert(g.mag.visible && !g.reloadRig.discardedMagazine.visible, `${id}: reset hides discarded prop`);
  a.setGun(g); s.rifle = true;
  for (let i=0;i<120;i++) a.update(1/60,s);
  const count = Math.ceil(WEAPONS.find(w=>w.id===id).reload*60);
  let samples=0, error=0, angle=0;
  for (let i=0;i<=count;i++) {
    const f=i/count; s.reloadF=f; a.update(1/60,s); a.root.updateMatrixWorld(true);
    if (control.position.x>.98 && ((f>.27 && f<.325) || (f>.47 && f<.61))) {
      samples++;
      const anchor=g.mag.localToWorld(new T.Vector3(...control.userData.anchor));
      error=Math.max(error,anchor.distanceTo(a.bones.get('LeftHandGrip').getWorldPosition(new T.Vector3())));
      if (id!=='m249') {
        angle=Math.max(angle,a.bones.get('LeftHand').getWorldQuaternion(new T.Quaternion())
          .angleTo(g.mag.getWorldQuaternion(new T.Quaternion()).multiply(handOrientation)));
        for (const finger of ['Index','Middle','Ring','Little']) {
          assert(flex(a.bones.get('Left'+finger+'1'))>.5, `${id}: open knuckle while carrying`);
          assert(flex(a.bones.get('Left'+finger+'2'))>1.18, `${id}: open finger while carrying`);
        }
      }
    }
  }
  assert(samples>8,`${id}: contact checks must run during both magazine transports`);
  assert(error<.012,`${id}: magazine detached from palm ${error}`);
  assert(angle<.34,`${id}: palm no longer faces magazine side ${angle}`);
  s.reloadF=null;
  for (let i=0;i<90;i++) a.update(1/60,s);
  assert(g.mag.visible && !g.reloadRig.discardedMagazine.visible,`${id}: return to support resets props`);
  console.log(`✓ ${id}: grasp before extraction, separate replacement, retained wrap (${(error*1000).toFixed(1)}mm palm error), release after seating`);
}
