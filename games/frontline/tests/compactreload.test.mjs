import assert from 'node:assert/strict';
import { THREE as T, TPAnimator, newCharState, buildGun, WEAPONS } from './animation-fixture.mjs';
import { poseClip, resetClipPose } from '../client/js/gunanim.js';
const point=o=>o.getWorldPosition(new T.Vector3());
const tip=(B,f)=>B.get('Left'+f+'3').localToWorld(new T.Vector3(0,f==='Thumb'?.017:.015,0));
for(const id of ['m870','revolver']) {
  const a=TPAnimator.create(),g=buildGun(id,false,{},false),s=newCharState();a.setGun(g);s.rifle=true;
  // The revolver now uses a relaxed free hand at hip; its support grip is ADS.
  if(id==='revolver')s.ads=1;
  for(let i=0;i<120;i++)a.update(1/60,s);
  const index=a.bones.get('LeftIndex1'),delta=index.userData.rest.clone().invert().multiply(index.quaternion);
  if(id==='revolver')assert(tip(a.bones,'Index').distanceTo(tip(a.bones,'Thumb'))>.012&&g.reloadRig.leftContact.position.x===0,'ADS support hand must wrap instead of pinching the loader');
  else assert(Math.abs(-new T.Euler().setFromQuaternion(delta,'XYZ').x-.88)<.015,`${id}: support hold must not use reload pinch`);
  s.ads=0;for(let i=0;i<120;i++)a.update(1/60,s);
  const duration=WEAPONS.find(w=>w.id===id).reload,n=Math.ceil(duration*60);
  let bend=0,twist=0,contact=0,samples=0,braceError=0;
  const braceSamples=[0,0];
  for(let loop=0;loop<(id==='m870'?3:1);loop++)for(let i=0;i<=n;i++) {
    const f=i/n;s.shell=id==='m870';s.reloadF=f;a.update(1/60,s);a.root.updateMatrixWorld(true);
    for(const side of ['Left','Right']) {
      const hand=a.bones.get(side+'Hand'),d=hand.userData.rest.clone().invert().multiply(hand.quaternion);
      const t=new T.Quaternion(0,d.y,0,d.w).normalize(),sw=d.clone().multiply(t.clone().invert());
      bend=Math.max(bend,2*Math.acos(Math.min(1,Math.abs(sw.w))));
      const angle=2*Math.atan2(t.y,t.w);twist=Math.max(twist,Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle))));
    }
    if(id==='revolver' && f>.40 && f<.61 && g.reloadRig.leftContact.position.x>.98) {
      samples++;
      const target=g.animRoot.getObjectByName('part_speedloader').localToWorld(new T.Vector3(0,0,.032));
      contact=Math.max(contact,tip(a.bones,'Index').add(tip(a.bones,'Thumb')).multiplyScalar(.5).distanceTo(target));
    }
    if(id==='revolver' && g.reloadRig.leftContact.position.y>.98) {
      const target=g.animRoot.getObjectByName('part_cylinder').localToWorld(new T.Vector3(-.021,0,.004));
      braceError=Math.max(braceError,point(a.bones.get('LeftHandGrip')).distanceTo(target));
      braceSamples[f<.5?0:1]++;
    }
  }
  assert(bend<.30 && twist<1.17,`${id}: neutral wrist limit exceeded (${bend}, ${twist})`);
  if(id==='revolver') {
    assert(braceSamples.every(n=>n>4) && braceError<.004,`opening and closing require palm contact (${braceSamples}, ${braceError}m)`);
    assert(samples>10 && contact<.004,`loader must remain in the finger pads (${samples} samples, ${contact}m)`);
    const carrier=g.animRoot.getObjectByName('part_reload_rounds'),loaded=g.animRoot.getObjectByName('part_loaded_rounds');
    assert.equal(carrier.children.length,6);assert.equal(loaded.children.length,6);
    const cylinder=g.animRoot.getObjectByName('part_cylinder');
    let previous=Infinity;
    for(const f of [.45,.48,.51,.54,.55]) {
      poseClip(g,'reload',f,false,0);g.group.updateMatrixWorld(true);
      assert(carrier.visible,'all six cartridges remain on the loader until the seating phase');
      const p=cylinder.worldToLocal(point(carrier));
      assert(Math.hypot(p.x,p.y)<.002,'loader must align with cylinder before insertion');
      assert(p.z<previous,'single forward insertion without repeated poking');previous=p.z;
      if (f === .55) assert(Math.abs(p.z-.021)<.004,'cartridge heads must reach the rear chamber face before release');
      const q=cylinder.getWorldQuaternion(new T.Quaternion()).invert().multiply(carrier.getWorldQuaternion(new T.Quaternion()));
      assert(q.angleTo(new T.Quaternion())<.002,'all six rounds align with the chamber ring');
    }
    poseClip(g,'reload',.60,false,0);assert(!carrier.visible && loaded.visible,'all six rounds remain seated after loader release');
    previous=0;
    for(const f of [.60,.62,.64,.66,.67]) {
      poseClip(g,'reload',f,false,0);g.group.updateMatrixWorld(true);
      const p=cylinder.worldToLocal(point(carrier));
      assert(Math.hypot(p.x,p.y)<.002 && p.z>=previous,'withdraw straight before moving the loader sideways');previous=p.z;
    }
    poseClip(g,'reload',.82,false,0,0);
    assert.equal(g.reloadRig.leftContact.position.y,0,'cancellation fades cylinder contact too');
    resetClipPose(g);assert(!g.animRoot.getObjectByName('part_speedloader').visible && loaded.visible,'cancel restores loaded weapon');
  } else {
    resetClipPose(g);assert(!g.animRoot.getObjectByName('part_shell').visible,'idle hides the loose shell');
  }
  console.log(`✓ ${id}: resting support, wrist ${(bend*180/Math.PI).toFixed(1)}°, twist ${(twist*180/Math.PI).toFixed(1)}°${id==='revolver'?`, six-round insertion, loader contact ${(contact*1000).toFixed(1)}mm`:''}`);
}
