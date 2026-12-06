// Real mannequin and weapon sockets: catch wide dual holds and rifle-like LMG carry.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {THREE as T,TPAnimator,newCharState,buildGun,root} from './animation-fixture.mjs';
import {measureRevolverGrip,assertRevolverGrip} from './revolver-grip.mjs';
const {holdPose,holdSource}=await import('../client/js/weaponstance.js');
const {reloadHand}=await import('../client/js/reloadrig.js');
assert.equal(holdSource.characterSHA256,createHash('sha256').update(readFileSync(root+'content/characters/'+holdSource.character+'.glb')).digest('hex'));
assert.equal(holdPose({weaponId:'ar'},1,1,'tp'),null,'other weapons retain their existing hold');
const report={},p=(a,n)=>a.bones.get(n).getWorldPosition(new T.Vector3());
for(const id of ['akimbo','m249','revolver']){
 const a=TPAnimator.create(),g=buildGun(id,false,{},false),s=newCharState();s.rifle=true;if(id==='akimbo')g.twin=buildGun(id,false,{},false);a.setGun(g);
 const settle=()=>{for(let i=0;i<120;i++)a.update(1/60,s);a.root.updateMatrixWorld(true);};settle();
 const r=report[id]={idleGunY:g.group.getWorldPosition(new T.Vector3()).y,maxGripStep:0,maxLengthError:0};
 if(id!=='akimbo')r.maxContact=0;
 const segments=['Left','Right'].flatMap(side=>[[side+'UpperArm',side+'ForeArm'],[side+'ForeArm',side+'Hand']]);
 const lengths=segments.map(([x,y])=>p(a,x).distanceTo(p(a,y)));
 for(const ads of [0,1]){
  s.ads=ads;settle();
  const right=p(a,'RightHandGrip'),left=p(a,'LeftHandGrip');
  if(id==='akimbo'){
   const width=right.x-left.x;r[ads?'aimWidth':'idleWidth']=width;
   assert(width>.25&&width<.35,`dual grip spread ${width}`);
   assert(Math.abs(right.y-left.y)<.004&&Math.abs(right.z-left.z)<.004,'dual hands share one forward plane');
   assert(Math.abs(p(a,'LeftUpperArm').z-p(a,'RightUpperArm').z)<.015,'dual shoulders must not retain the rifle torso twist');
   for(const side of ['Left','Right'])assert(Math.abs(p(a,side+'ForeArm').x)<.24,'dual elbow flares out');
  }else{
   const contact=new T.Vector3().setFromMatrixPosition(reloadHand(g,'Left'));r.maxContact=Math.max(r.maxContact,left.distanceTo(contact));
   if(ads)r.aimGunY=g.group.getWorldPosition(new T.Vector3()).y;
   if(id==='revolver'){
    r[ads?'aimHandGap':'idleHandGap']=left.distanceTo(right);
    if(ads){assert(left.distanceTo(right)<.08,'Viper support hand must join the firing hand');r.grip=measureRevolverGrip(T,a.bones,g);assertRevolverGrip(assert,r.grip);}
    else assert(left.y<right.y-.13&&left.distanceTo(right)>.28,'Viper free hand must rest below the one-hand ready hold');
   }
  }
  for(const side of ['Left','Right'])assert(p(a,side+'ForeArm').y<p(a,side+'UpperArm').y-.09,'elbow raised above natural hold');
 }
 if(id==='revolver')assert(r.maxContact<.004,'Viper hold detached from authored hand controls');
 if(id==='m249'){
  assert(r.aimGunY-r.idleGunY>.14,'LMG needs a distinct supported low carry, raised for aim');
  assert(r.maxContact<.012,`LMG support hand detached ${r.maxContact}`);
  const fp=holdPose(g,1,0,'fp');assert(fp.position.length()<1e-6&&fp.quaternion.angleTo(new T.Quaternion())<1e-5,'LMG ADS optic remains centered');
 }
 // Smooth ADS input, as supplied by selfview/remotes; sprint is a boolean and
 // must be blended by the animator. Check yaw/pitch and crouch during transitions.
 s.ads=0;settle();let previous=p(a,'RightHandGrip');
 for(let frame=0;frame<360;frame++){
  const t=frame/60;s.ads=t<1?Math.min(1,t*3):t<2?Math.max(0,1-(t-1)*3):0;s.sprint=t>=2&&t<3;s.fwd=s.sprint?7:0;
  s.crouch=t>=4&&t<5;s.pitch=t>=3?.5*Math.sin((t-3)*2):0;a.root.rotation.y=t>=3?.6*Math.sin((t-3)*2):0;
  a.update(1/60,s);a.root.updateMatrixWorld(true);const now=p(a,'RightHandGrip');r.maxGripStep=Math.max(r.maxGripStep,now.distanceTo(previous));previous=now;
  for(const [i,[x,y]]of segments.entries())r.maxLengthError=Math.max(r.maxLengthError,Math.abs(p(a,x).distanceTo(p(a,y))-lengths[i]));
  assert(now.toArray().every(Number.isFinite));
 }
 assert(r.maxGripStep<.06,`${id}: hold transition pop ${r.maxGripStep}`);
 assert(r.maxLengthError<1e-4,`${id}: hold scaled an arm ${r.maxLengthError}`);
 // New hold anchors must still react to the existing shot counter, once.
 Object.assign(s,{ads:1,pitch:0,fwd:0,sprint:false,crouch:false});a.root.rotation.y=0;settle();
 const before=g.group.position.clone();s.shots++;a.update(1/60,s);a.update(1/60,s);
 r.shotDisplacement=g.group.position.distanceTo(before);
 if(id!=='revolver')assert(r.shotDisplacement>.012&&r.shotDisplacement<.025,'missing or doubled TP recoil');
 // Viper now has a lowered discharge frame and a later recoil peak; the full
 // angular trajectory/contact/retrigger checks live in revolverfire.test.mjs.
 else {for(let i=0;i<5;i++)a.update(1/60,s);r.shotDisplacement=g.group.position.distanceTo(before);assert(r.shotDisplacement>.015&&r.shotDisplacement<.045,'missing Viper ADS kick');}
 settle();assert(g.group.position.distanceTo(before)<.004,'recoil did not settle');
 console.log('✓',id,JSON.stringify(r));
}
if(process.env.STANCE_REPORT)writeFileSync(process.env.STANCE_REPORT,JSON.stringify(report,null,2)+'\n');
