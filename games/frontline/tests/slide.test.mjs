import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { THREE as T,TPAnimator,newCharState,buildGun,WEAPONS,root } from './animation-fixture.mjs';
import { makeHandSurfaceProbe } from './hand-surface.mjs';
const { tpAsset } = await import('../client/js/charassets.js');
const pos=(a,n)=>a.bones.get(n).getWorldPosition(new T.Vector3());
const report={blender:{maxBoneError:0,maxSkinError:0},weapons:{},transitions:{}};

// Verify coordinate export against Blender's evaluated mesh, not an equivalent
// implementation of the same IK formula in this test.
const samples=JSON.parse(readFileSync(root+'art/animations/slide_v1/blender_samples.json')).samples;
for(const sample of samples) {
 const a=TPAnimator.create();a.model.rotation.y=0;
 const clip=tpAsset.clips.get(sample.clip);assert(clip,`missing ${sample.clip}`);
 const mixer=new T.AnimationMixer(a.model),action=mixer.clipAction(clip);
 action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();action.time=sample.time;action.setEffectiveTimeScale(0);mixer.update(0);a.root.updateMatrixWorld(true);
 for(const [name,p] of Object.entries(sample.bones))report.blender.maxBoneError=Math.max(report.blender.maxBoneError,pos(a,name).distanceTo(new T.Vector3(...p)));
 const mesh=a.inst.meshes.find(m=>m.isSkinnedMesh);mesh.skeleton.update();
 for(const row of sample.skin){const p=new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,row.i);mesh.applyBoneTransform(row.i,p).applyMatrix4(mesh.matrixWorld);report.blender.maxSkinError=Math.max(report.blender.maxSkinError,p.distanceTo(new T.Vector3(...row.p)));}
}
assert(report.blender.maxBoneError<1e-4,`Blender bone export ${report.blender.maxBoneError}m`);
assert(report.blender.maxSkinError<1e-4,`Blender skin export ${report.blender.maxSkinError}m`);
console.log(`✓ Blender → runtime: bone ${report.blender.maxBoneError.toExponential(2)}m; skin ${report.blender.maxSkinError.toExponential(2)}m`);

function actor(w) {
 const a=TPAnimator.create(),g=buildGun(w.id,false,{},false);
 if(w.id==='akimbo')g.twin=buildGun(w.id,false,{},false);
 a.setGun(g);const s=newCharState();s.rifle=!['melee','kunai'].includes(w.kind);s.fwd=7;
 for(let i=0;i<90;i++)a.update(1/60,s);
 return {a,s};
}
for(const w of WEAPONS) {
 const {a,s}=actor(w),mesh=a.inst.meshes.find(m=>m.isSkinnedMesh),surface=makeHandSurfaceProbe(T,mesh),p=new T.Vector3();
 const lower=[];for(let i=0;i<mesh.geometry.attributes.position.count;i++)if(mesh.geometry.attributes.position.getY(i)<.88)lower.push(i);
 let minSurfaceY=1,maxSurfaceRatio=1,maxStep=0;const feet=[];let previous;
 for(let frame=0;frame<180;frame++) {
  s.slide=frame<54;s.sprint=false;s.ads=frame>=18&&frame<43?1:0;
  a.update(1/60,s);a.root.updateMatrixWorld(true);
  const now=pos(a,'Hips');if(previous)maxStep=Math.max(maxStep,now.distanceTo(previous));previous=now;
  if(frame>=18&&frame<54) {
   assert(now.y>.27&&now.y<.34,`${w.id}: pelvis must stay low`);
   assert(pos(a,'RightLowerLeg').y>.09,`${w.id}: folded knee must remain above the floor`);
   assert(pos(a,'LeftFoot').z<-.5&&pos(a,'RightFoot').z>.15,`${w.id}: asymmetric extended/folded legs`);
   feet.push([pos(a,'LeftFoot'),pos(a,'RightFoot')]);
   mesh.skeleton.update();for(const i of lower){p.fromBufferAttribute(mesh.geometry.attributes.position,i);mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld);minSurfaceY=Math.min(minSurfaceY,p.y);}
   maxSurfaceRatio=Math.max(maxSurfaceRatio,surface().ratio);
  }
 }
 const footDrift=Math.max(...feet.flatMap(pair=>pair.map((p,i)=>p.distanceTo(feet[0][i]))));
 assert(minSurfaceY>-.015,`${w.id}: slide skin penetrates floor ${minSurfaceY}m`);
 assert(footDrift<.012,`${w.id}: running legs leaked into slide (${footDrift}m)`);
 assert(maxSurfaceRatio<4,`${w.id}: hand surface stretched ${maxSurfaceRatio}x`);
 assert(maxStep<.09,`${w.id}: pelvis popped ${maxStep}m/frame`);
 assert(a.slideWeight===0&&pos(a,'Hips').y>.65,`${w.id}: did not recover to locomotion`);
 assert(Math.abs(a.root.rotation.x)<1e-8,'slide must not tilt the entire model');
 report.weapons[w.id]={minSurfaceY,maxSurfaceRatio,maxPelvisStep:maxStep,footDrift};
 console.log(`✓ ${w.id}: low stable slide, floor ${(minSurfaceY*100).toFixed(1)}cm, foot drift ${(footDrift*1000).toFixed(2)}mm, recovered`);
}
for(const scenario of ['earlyCancel','jump','stun','death','restart','strafe','backward']) {
 for(const fps of [30,60,120]) {
  const {a,s}=actor(WEAPONS[0]);s.slide=true;
  let previous,maxStep=0;
  for(let i=0;i<fps*2;i++){
   const t=i/fps;
   s.slide=scenario==='earlyCancel'?t<.07:scenario==='restart'?t<.3||t>=.38&&t<.9:t<.6;
   s.air=scenario==='jump'&&t>=.6;s.vy=s.air?4:0;
   s.stunned=scenario==='stun'&&t>=.6;s.alive=!(scenario==='death'&&t>=.6);
   s.side=scenario==='strafe'?7:0;s.fwd=scenario==='backward'?-7:scenario==='strafe'?0:7;
   a.update(1/fps,s);a.root.updateMatrixWorld(true);const now=pos(a,'Hips');
   if(previous)maxStep=Math.max(maxStep,now.distanceTo(previous));previous=now;
   assert(now.toArray().every(Number.isFinite),scenario+' finite pose');
  }
  assert(a.slideWeight===0,`${scenario}/${fps}: slide stuck after cancellation`);
  assert(maxStep<.19,`${scenario}/${fps}: discontinuous pelvis ${maxStep}m`);
  report.transitions[scenario+'/'+fps]={maxPelvisStep:maxStep};
 }
}
console.log('✓ Cancel, jump, stun, death, repeated slide and direction changes at 30/60/120Hz');
if(process.env.SLIDE_REPORT)writeFileSync(process.env.SLIDE_REPORT,JSON.stringify(report,null,2)+'\n');
