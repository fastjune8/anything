import assert from 'node:assert/strict';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS } from './animation-fixture.mjs';
import { poseClip } from '../client/js/gunanim.js';
import { reloadFingerPose } from '../client/js/reloadrig.js';

const tip = (bones, side, finger) => bones.get(side + finger + '3')
  .localToWorld(new THREE.Vector3(0, finger === 'Thumb' ? .017 : .015, 0));
const delta = b => b.userData.rest.clone().invert().multiply(b.quaternion);
const flex = b => -new THREE.Euler().setFromQuaternion(delta(b), 'XYZ').x;

for (const w of WEAPONS.filter(w => !['melee','kunai'].includes(w.kind))) {
  const a = TPAnimator.create(), g = buildGun(w.id, false, {}, false), s = newCharState();
  if (w.id === 'akimbo') g.twin = buildGun(w.id, false, {}, false);
  a.setGun(g); s.rifle = true;
  for (const c of g.clips) for (const side of ['l','r']) for (const finger of ['Thumb','Index','Middle','Ring','Little']) for (let k = 1; k <= 3; k++) {
    assert(c.tracks.some(t => t.name === `anim_finger_${side}_${finger}${k}.quaternion`), `${w.id}: missing independent ${side} ${finger}${k}`);
  }
  for (let i = 0; i < 120; i++) a.update(1/60, s);
  let min = Infinity, max = 0, maxStep = 0, previous = null, contactError = 0, contactSamples = 0;
  const count = Math.ceil(w.reload * 60), loops = w.id === 'm870' ? 3 : 1;
  for (let loop = 0; loop < loops; loop++) for (let i = 0; i <= count; i++) {
    const f = i / count; s.reloadF = f; s.shell = w.id === 'm870';
    a.update(1/60,s); a.root.updateMatrixWorld(true);
    const index = a.bones.get('LeftIndex1'), ring = a.bones.get('LeftRing1');
    min = Math.min(min,flex(index)); max = Math.max(max,flex(index));
    const now = ['Thumb','Index','Middle','Ring','Little'].flatMap(finger => [1,2,3].map(k => delta(a.bones.get('Left'+finger+k))));
    for (const q of now) assert(q.toArray().every(Number.isFinite) && Math.abs(q.length()-1)<1e-5);
    if (previous) maxStep = Math.max(maxStep, ...now.map((q,k) => q.angleTo(previous[k])));
    previous = now;
    if (['ar','mp5','awm'].includes(w.id) && f > .46 && f < .61) {
      // A magazine is wider than a clenched fist: wrap the PIP joints around
      // its front edge instead of forcing the knuckles deep into the mesh.
      assert(flex(index) > .55 && flex(ring) > .64
        && flex(a.bones.get('LeftIndex2')) > 1.20 && flex(a.bones.get('LeftRing2')) > 1.25,
      `${w.id}: magazine transport must retain a wrapped grip`);
      assert(Math.abs(flex(index)-flex(ring)) > .06, `${w.id}: fingers should not move as one rigid claw`);
    }
    if (w.id === 'm870' && g.reloadRig.leftContact.position.x > .97 && f > .32 && f < .49) {
      contactSamples++;
      const ix = tip(a.bones,'Left','Index'), th = tip(a.bones,'Left','Thumb');
      const shell = g.animRoot.getObjectByName('part_shell').getWorldPosition(new THREE.Vector3());
      const gap = ix.distanceTo(th);
      assert(gap > .017 && gap < .030, `shell pad spacing ${gap}`);
      contactError = Math.max(contactError,ix.add(th).multiplyScalar(.5).distanceTo(shell));
    }
  }
  assert(max-min > .20, `${w.id}: hand must articulate through the reload`);
  assert(maxStep < .55, `${w.id}: finger snap ${maxStep}`);
  assert(contactError < .004, `shell floats outside pinch: ${contactError}`);
  if (w.id === 'm870') assert(contactSamples > 3, 'shell contact must activate after idle and through repeated insertion');
  console.log(`✓ ${w.id}: independent finger motion, retained grips, continuous release (step ${maxStep.toFixed(3)}rad${w.id==='m870' ? `, shell ${(contactError*1000).toFixed(1)}mm` : ''})`);
}

// Right-handed and mirrored akimbo arms must oppose their thumbs toward the
// same physical grip; the old shared +Z thumb curl opened the right thumb.
const a = TPAnimator.create(), g = buildGun('akimbo',false,{},false);
poseClip(g,'reload',.3,false,0);
for (const side of ['Left','Right']) reloadFingerPose(g,a.bones,side,'Right');
a.root.updateMatrixWorld(true);
for (const finger of ['Thumb','Index','Middle','Ring','Little']) {
  const l=a.bones.get('LeftHand').worldToLocal(tip(a.bones,'Left',finger));
  const r=a.bones.get('RightHand').worldToLocal(tip(a.bones,'Right',finger));r.x=-r.x;
  assert(l.distanceTo(r)<1e-5, `mirrored ${finger} fingertip`);
}
assert(flex(a.bones.get('LeftIndex1')) > flex(a.bones.get('LeftMiddle1'))+.4, 'spin keeps the index hooked while other fingers release');
console.log('✓ Mirrored thumb opposition and akimbo spin finger retention');
