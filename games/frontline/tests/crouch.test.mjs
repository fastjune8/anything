import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {THREE as T,TPAnimator,newCharState,buildGun,WEAPONS,root} from './animation-fixture.mjs';
const {tpAsset,CHAR_FILES}=await import('../client/js/charassets.js');
const pos=(a,n)=>a.bones.get(n).getWorldPosition(new T.Vector3());
const data=JSON.parse(readFileSync(root+'content/animations/mannequin_crouch_v1.json'));
const report={blender:{maxBoneError:0,maxSkinError:0},weapons:{},transitions:{}};
assert.equal(data.sourceSHA256,createHash('sha256').update(readFileSync(root+'content/characters/'+CHAR_FILES.tp+'.glb')).digest('hex'),'crouch must match the unchanged official mannequin');
for(const clip of data.clips)for(const t of clip.tracks)assert(t.name.endsWith('.quaternion')||t.name==='Hips.position','crouch must not scale bones or change limb lengths');
// Compare against Blender's evaluated skeleton and mesh, independently of the
// runtime solver. Keep the source coordinate conversion under regression test.
for(const sample of JSON.parse(readFileSync(root+'art/animations/crouch_v1/blender_samples.json')).samples){
 const a=TPAnimator.create();a.model.rotation.y=0;
 const clip=tpAsset.clips.get(sample.clip);assert(clip,`missing ${sample.clip}`);
 const mixer=new T.AnimationMixer(a.model),action=mixer.clipAction(clip);
 action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();action.time=sample.time;action.setEffectiveTimeScale(0);mixer.update(0);a.root.updateMatrixWorld(true);
 for(const [n,p]of Object.entries(sample.bones))report.blender.maxBoneError=Math.max(report.blender.maxBoneError,pos(a,n).distanceTo(new T.Vector3(...p)));
 const mesh=a.inst.meshes.find(m=>m.isSkinnedMesh);mesh.skeleton.update();
 for(const row of sample.skin){const p=new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,row.i);mesh.applyBoneTransform(row.i,p).applyMatrix4(mesh.matrixWorld);report.blender.maxSkinError=Math.max(report.blender.maxSkinError,p.distanceTo(new T.Vector3(...row.p)));}
}
assert(report.blender.maxBoneError<1e-4,`Blender bone error ${report.blender.maxBoneError}`);
assert(report.blender.maxSkinError<1e-4,`Blender skin error ${report.blender.maxSkinError}`);
console.log('✓ Blender crouch bone/skin samples match the runtime; official mesh and bone lengths unchanged');
function actor(w){
 const a=TPAnimator.create(),g=buildGun(w.id,false,{},false);if(w.id==='akimbo')g.twin=buildGun(w.id,false,{},false);a.setGun(g);
 const s=newCharState();s.rifle=!['melee','kunai'].includes(w.kind);for(let i=0;i<60;i++)a.update(1/60,s);a.root.updateMatrixWorld(true);return{a,s};
}
const segments=[['Hips','Spine'],['Spine','Chest'],['Chest','Neck'],['Neck','Head'],...['Left','Right'].flatMap(s=>[[s+'UpperLeg',s+'LowerLeg'],[s+'LowerLeg',s+'Foot']])];
for(const w of WEAPONS){
 const {a,s}=actor(w),lengths=segments.map(([x,y])=>pos(a,x).distanceTo(pos(a,y))),mesh=a.inst.meshes.find(m=>m.isSkinnedMesh);
 const legs=['LeftUpperLeg','LeftLowerLeg','RightUpperLeg','RightLowerLeg'].map(n=>a.bones.get(n)),plant=a.plantCrouchFeet.bind(a);let maxLegCorrection=0;
 a.plantCrouchFeet=state=>{const before=legs.map(b=>b.quaternion.clone());plant(state);legs.forEach((b,i)=>{maxLegCorrection=Math.max(maxLegCorrection,b.quaternion.angleTo(before[i]));});};
 const lower=[];for(let i=0;i<mesh.geometry.attributes.position.count;i++)if(mesh.geometry.attributes.position.getY(i)<.88)lower.push(i);
 const p=new T.Vector3();let floor=1,maxStep=0,previous=pos(a,'Hips'),maxLengthError=0;
 for(let frame=0;frame<240;frame++){
  s.crouch=frame<210;s.ads=frame>=30&&frame<90?1:0;s.reloadF=frame>=90&&frame<150?(frame-90)/60:null;
  const d=frame<60?-1:Math.floor((frame-60)/36)%4;s.fwd=d===0?1.6:d===1?-1.6:0;s.side=d===2?1.6:d===3?-1.6:0;
  a.update(1/60,s);a.root.updateMatrixWorld(true);const now=pos(a,'Hips');maxStep=Math.max(maxStep,now.distanceTo(previous));previous=now;
  segments.forEach(([x,y],i)=>{maxLengthError=Math.max(maxLengthError,Math.abs(pos(a,x).distanceTo(pos(a,y))-lengths[i]));});
  assert(a.bones.get('Head').getWorldScale(p).toArray().every(v=>Math.abs(v-1)<1e-5),`${w.id}: squashed head`);
  if(frame>24&&frame<210){
   assert(now.y>.41&&now.y<.46,`${w.id}: crouch height ${now.y}`);
   mesh.skeleton.update();for(const i of lower){p.fromBufferAttribute(mesh.geometry.attributes.position,i);mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld);floor=Math.min(floor,p.y);}
  }
 }
 assert(maxLengthError<1e-4,`${w.id}: limb length changed ${maxLengthError}`); // Existing upper-body clips contain micrometre translation noise.
 assert(floor>-.015,`${w.id}: crouched foot penetrates floor ${floor}`);
 assert(maxLegCorrection<.35,`${w.id}: contact correction reframed/twisted the leg ${maxLegCorrection}rad`);
 assert(maxStep<.08,`${w.id}: pelvis pop ${maxStep}`);
 assert(a.crouchWeight===0&&pos(a,'Hips').y>.7,`${w.id}: did not stand up`);
 report.weapons[w.id]={minSurfaceY:floor,maxPelvisStep:maxStep,maxLengthError,maxLegCorrection};
 console.log(`✓ ${w.id}: crouch, 4-way walk, aim/reload and stand; floor ${(floor*1000).toFixed(1)}mm; no proportion change`);
}
for(const scenario of ['toggle','jump','death','slideToCrouch','crouchToSlide'])for(const fps of [30,60,120]){
 const {a,s}=actor(WEAPONS[0]);let previous=pos(a,'Hips'),maxStep=0,maxHeldHip=0;
 for(let frame=0;frame<fps*2;frame++){
  const t=frame/fps;s.crouch=t<1.5;s.slide=false;s.air=false;s.alive=true;
  if(scenario==='toggle')s.crouch=t<1.5&&Math.floor(t/.1)%2===0;
  if(scenario==='jump'){s.air=t>=.5;s.vy=4;}
  if(scenario==='death')s.alive=t<.5;
  if(scenario==='slideToCrouch')s.slide=t<.6;
  if(scenario==='crouchToSlide')s.slide=t>=.6&&t<1.2;
  a.update(1/fps,s);a.root.updateMatrixWorld(true);const now=pos(a,'Hips');
  assert(now.toArray().every(Number.isFinite));maxStep=Math.max(maxStep,now.distanceTo(previous));previous=now;
  if(scenario==='slideToCrouch'&&t>.6&&t<1.5)maxHeldHip=Math.max(maxHeldHip,now.y);
 }
 assert(a.crouchWeight===0&&a.slideWeight===0,`${scenario}/${fps}: stuck pose`);
 assert(maxStep<.17,`${scenario}/${fps}: pelvis pop ${maxStep}`);
 if(scenario==='slideToCrouch')assert(maxHeldHip<.46,'must not stand up before crouching after a slide');
 report.transitions[scenario+'/'+fps]={maxPelvisStep:maxStep,maxHeldHip};
}
console.log('✓ Rapid toggles, jump, death and both crouch/slide transitions at 30/60/120Hz');
if(process.env.CROUCH_REPORT)writeFileSync(process.env.CROUCH_REPORT,JSON.stringify(report,null,2)+'\n');
