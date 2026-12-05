import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {THREE as T,TPAnimator,newCharState,buildGun,root,WEAPONS} from './animation-fixture.mjs';
import {knifeSource,knifeHand} from '../client/js/knifeanim.js';
import {makeHandSurfaceProbe} from './hand-surface.mjs';
import {knifeContact} from './knife-contact.mjs';
const hash=p=>createHash('sha256').update(readFileSync(root+p)).digest('hex');
assert.equal(hash('content/guns/knife_fang_v_3.glb'),knifeSource.modelSHA256);
for(const c of Object.values(knifeSource.characters))assert.equal(hash('content/characters/'+c.id+'.glb'),c.sha256);
assert.equal(knifeSource.duration,1/3.2);assert.equal(WEAPONS.find(w=>w.id==='knife').rpm,100);
const report={};
for(const hz of [30,60,120]){
 const a=TPAnimator.create(),g=buildGun('knife',false,{},false),s=newCharState(),dt=1/hz;a.setGun(g);
 const update=()=>{a.update(dt,s);a.root.updateMatrixWorld(true);};for(let i=0;i<hz;i++)update();
 const position=n=>a.bones.get(n).getWorldPosition(new T.Vector3()),tip=()=>g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3());
 const segments=['Right','Left'].flatMap(side=>[[side+'UpperArm',side+'ForeArm'],[side+'ForeArm',side+'Hand']]),lengths=segments.map(([x,y])=>position(x).distanceTo(position(y)));
 const surface=a.inst.meshes.map(m=>makeHandSurfaceProbe(T,m));
 const r=report[hz]={grip:0,angle:0,surface:1,maxStep:0,lengthError:0,attacks:0,contact:knifeContact(T,a.inst.meshes[0],g)};
 for(const [finger,c]of Object.entries(r.contact)){
  assert(c.gap<.003&&c.penetration<.003&&c.near>0,`${finger}: hand does not wrap the actual handle ${JSON.stringify(c)}`);
  if(finger==='Thumb')assert(c.padToPommel<.001,'thumb pad must cover the pommel');
  else {assert(c.wrapAngle>1.1,'finger must turn around the handle');for(const k of [2,3])assert(c.segments[k].gap<.003&&c.segments[k].near>0,`${finger} phalanx ${k} only rests above the handle`);}
 }
 const blade=tip().sub(g.group.getWorldPosition(new T.Vector3())).normalize(),across=position('RightLittle1').sub(position('RightIndex1')).normalize();
 assert(blade.dot(across)>.85,'reverse blade must exit the little-finger side');
 assert(position('Chest').y-position('RightHandGrip').y>.14,'knife ready hand should remain below chest');
 assert(position('RightHandGrip').y-position('LeftHandGrip').y>.05,'ready hands should not be raised symmetrically');
 const initial=tip(),bounds=new T.Box3();let previous=position('RightHandGrip');
 for(let frame=0;frame<hz*5;frame++){
  const t=frame/hz;Object.assign(s,{fwd:t>=1&&t<2?2:t>=2&&t<3?7:0,sprint:t>=2&&t<3,crouch:t>=3&&t<4,slide:t>=4&&t<4.4,pitch:t>=1?.5*Math.sin(t*2):0});
  a.root.rotation.y=t>=1?.5*Math.sin(t):0;
  if(frame%Math.round(hz*.6)===0){s.meleeCut=r.attacks%2;s.shots++;r.attacks++;}update();
  const wanted=knifeHand(g),p=new T.Vector3(),q=new T.Quaternion();wanted.decompose(p,q,new T.Vector3());
  r.grip=Math.max(r.grip,p.distanceTo(position('RightHandGrip')));r.angle=Math.max(r.angle,q.normalize().angleTo(a.bones.get('RightHandGrip').getWorldQuaternion(new T.Quaternion()).normalize()));
  const hand=position('RightHandGrip');r.maxStep=Math.max(r.maxStep,hand.distanceTo(previous));previous=hand;
  for(const [i,[x,y]]of segments.entries())r.lengthError=Math.max(r.lengthError,Math.abs(position(x).distanceTo(position(y))-lengths[i]));
  if(frame%4===0)for(const probe of surface)r.surface=Math.max(r.surface,probe().ratio);
  if(t<.6)bounds.expandByPoint(tip());
 }
 Object.assign(s,{fwd:0,sprint:false,crouch:false,slide:false,pitch:0});a.root.rotation.y=0;for(let i=0;i<hz;i++)update();r.recovery=tip().distanceTo(initial);r.sweep=bounds.getSize(new T.Vector3()).toArray();
 assert(r.grip<1e-5&&r.angle<1e-4,`knife must remain rigidly seated in the palm: ${JSON.stringify(r)}`);assert(r.lengthError<1e-5,'arm length changed');assert(r.surface<4,'hand surface stretched');
 assert(r.sweep[0]>.25&&r.sweep[1]>.08,'missing TP slash');assert(r.recovery<.02,'slash did not return to ready');
 // A prior firearm shot must not turn into a knife attack on equip, nor replay on re-entry.
 a.setGun(buildGun('ar',false,{},false));s.rifle=true;s.shots++;update();a.setGun(g);s.rifle=false;update();assert(!Number.isFinite(a.knifeTime),'stale firearm shot started a knife swing');
 for(let i=0;i<hz;i++)update();assert(tip().distanceTo(initial)<.02,'weapon switch failed to recover');
 console.log('✓ Fang TP',hz,'Hz: seated grip, five-finger contact, slash/recovery, movement and weapon-switch cancellation');
}
if(process.env.FANG_REPORT)writeFileSync(process.env.FANG_REPORT,JSON.stringify(report,null,2)+'\n');
