import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {THREE as T,TPAnimator,newCharState,buildGun,WEAPONS} from './animation-fixture.mjs';
import {reloadHand} from '../client/js/reloadrig.js';
import {makeHandSurfaceProbe} from './hand-surface.mjs';

const report=[];
for(const hz of [30,60,120]){
 const a=TPAnimator.create(),g=buildGun('revolver',false,{},false),s=newCharState(),dt=1/hz;s.rifle=true;a.setGun(g);
 // Self view/remotes may repeatedly offer the same gun. That must not reset a shot.
 const update=()=>{a.setGun(g);a.update(dt,s);a.root.updateMatrixWorld(true);};
 const p=name=>a.bones.get(name).getWorldPosition(new T.Vector3());
 const pitch=()=>Math.asin(new T.Vector3(0,0,-1).applyQuaternion(g.group.getWorldQuaternion(new T.Quaternion())).y);
 const settle=()=>{for(let i=0;i<hz;i++)update();};settle();
 const start=p('RightHandGrip'),left=p('LeftHandGrip'),readyQ=g.group.quaternion.clone(),segments=['Left','Right'].flatMap(side=>[[side+'UpperArm',side+'ForeArm'],[side+'ForeArm',side+'Hand']]);
 const lengths=segments.map(([x,y])=>p(x).distanceTo(p(y))),surface=a.inst.meshes.map(mesh=>makeHandSurfaceProbe(T,mesh));
 const r={hz,readyPitch:pitch(),peak:0,peakTime:0,lowered:Infinity,lowerTime:0,maxTurnRate:0,contact:0,leftDrift:0,surface:1,lengthError:0,bend:0,twist:0};
 let previousQ=readyQ.clone();
 for(let frame=0;frame<=Math.ceil(hz*.6);frame++){
  s.firePrep=frame<hz*.1?frame/(hz*.1):null;if(frame===Math.round(hz*.1))s.shots++;
  update();const angle=pitch();if(frame===Math.round(hz*.1))assert(Math.abs(angle)<.001,'TP discharge must be at the lowered key');if(frame===0)r.startJump=g.group.quaternion.angleTo(readyQ);
  r.maxTurnRate=Math.max(r.maxTurnRate,g.group.quaternion.angleTo(previousQ)/dt);previousQ.copy(g.group.quaternion);
  if(frame/hz<=.12&&angle<r.lowered){r.lowered=angle;r.lowerTime=frame/hz;}
  if(angle>r.peak){r.peak=angle;r.peakTime=frame/hz;}
  r.contact=Math.max(r.contact,p('RightHandGrip').distanceTo(new T.Vector3().setFromMatrixPosition(reloadHand(g,'Right'))));
  r.leftDrift=Math.max(r.leftDrift,p('LeftHandGrip').distanceTo(left));
  for(const side of ['Left','Right']){
   const h=a.bones.get(side+'Hand'),d=h.userData.rest.clone().invert().multiply(h.quaternion),tw=new T.Quaternion(0,d.y,0,d.w).normalize();
   const raw=2*Math.atan2(tw.y,tw.w);r.twist=Math.max(r.twist,Math.abs(Math.atan2(Math.sin(raw),Math.cos(raw))));r.bend=Math.max(r.bend,d.multiply(tw.invert()).angleTo(new T.Quaternion()));
  }
  for(const[i,[x,y]]of segments.entries())r.lengthError=Math.max(r.lengthError,Math.abs(p(x).distanceTo(p(y))-lengths[i]));
  if(frame%3===0)for(const probe of surface)r.surface=Math.max(r.surface,probe().ratio);
 }
 r.recovery=g.group.quaternion.angleTo(readyQ);assert(r.startJump<.004,'TP must start at the visible ready pose');
 assert(r.lowered<.05&&r.lowerTime>=.06&&r.lowerTime<=.12,'TP must ease down before kicking upward');
 assert(r.maxTurnRate<26,'TP firing pose snapped between frames');
 assert(r.peak>.58&&r.peak<.72&&r.peakTime>=.14&&r.peakTime<=.22,'TP needs a fast visible upward kick after lowering');
 assert(r.recovery<.004&&p('RightHandGrip').distanceTo(start)<.004,'TP shot failed to return to approved ready hold');
 assert(r.contact<.004&&r.leftDrift<.012,'firing hand detached or free hand swung with the weapon');
 assert(r.surface<4&&r.lengthError<1e-4&&r.bend<.30&&r.twist<1.17,'firing distorted the mannequin');
 // Preparation can start during recovery without snapping; the actual shot
 // commits only when the low key is reached.
 for(const interval of [.5,.2])for(let shot=0;shot<4;shot++){
  const before=g.group.quaternion.clone();s.firePrep=0;update();assert(g.group.quaternion.angleTo(before)<.004,'preparation snapped back to ready');
  for(let frame=1;frame<Math.round(hz*interval);frame++){
   s.firePrep=frame<hz*.1?frame/(hz*.1):null;if(frame===Math.round(hz*.1))s.shots++;update();
  }
 }
 s.firePrep=null;
 s.reloadF=.3;for(let i=0;i<Math.ceil(hz*.15);i++)update();s.reloadF=null;settle();assert(g.group.quaternion.angleTo(readyQ)<.004,'reload cancellation replayed a prior shot');
 // Switching and shot-counter rollback must not invent a new firing gesture.
 a.setGun(buildGun('ar',false,{},false));a.update(dt,s);a.setGun(g);update();assert(Math.abs(pitch()-r.readyPitch)<.01,'weapon switch replayed another gun shot');
 s.shots=0;update();assert(Math.abs(pitch()-r.readyPitch)<.01,'counter rollback started a shot');
 s.ads=1;settle();s.shots++;update();assert(Math.abs(pitch())<.015,'ADS must start aligned');
 let aimPeak=0;for(let i=0;i<hz*.6;i++){update();aimPeak=Math.max(aimPeak,pitch());}r.aimPeak=aimPeak;
 assert(aimPeak>.16&&aimPeak<.23,'ADS kick should be smaller than the one-hand gesture');
 assert(Math.abs(pitch())<.01,'ADS failed to settle on target');
 console.log('✓ Viper TP firing',JSON.stringify(r));report.push(r);
}
const w=WEAPONS.find(w=>w.id==='revolver');assert.equal(w.rpm,120);assert.equal(w.reload,1.8);assert.equal(w.mag,6);
if(process.env.REVOLVER_FIRE_REPORT)writeFileSync(process.env.REVOLVER_FIRE_REPORT,JSON.stringify(report,null,2)+'\n');
