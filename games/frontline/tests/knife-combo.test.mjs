import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {THREE as T,TPAnimator,newCharState,buildGun} from './animation-fixture.mjs';
import {makeLoadout,newPlayerSim,stepPlayer,copySim,respawnSim} from '../shared/sim/player.js';
import {BTN} from '../shared/sim/config.js';
import {KNIFE_COMBO_RESET,nextKnifeCut} from '../shared/knifecombo.js';
const lo=makeLoadout([{id:'knife',skill:'stealth'},{id:'ar',skill:'dash'}]),report={};
assert.equal(KNIFE_COMBO_RESET,1.2);
for(const hz of [30,60,120]){
 const dt=1/hz,ps=newPlayerSim(7,lo);ps.drawT=0;
 const step=(fire=0,slot=0,p=ps)=>stepPlayer(p,{fwd:0,side:0,btn:fire?BTN.fire:0,yaw:0,pitch:0,slot},lo,[],dt);
 const cuts=[],frames=[];for(let i=0;i<hz*2.5;i++){const e=step(1);for(const s of e.shots){cuts.push(s.meleeCut);frames.push(i);}}
 assert.deepEqual(cuts,[0,1,0,1,0]);for(let i=1;i<frames.length;i++)assert(Math.abs((frames[i]-frames[i-1])/hz-.6)<=dt+1e-8,'attack cooldown changed');
 const clone=copySim({},JSON.parse(JSON.stringify(ps)));for(let i=0;i<hz*.7;i++)assert.deepEqual(step(0),step(0,0,clone));
 const short=step(1);assert.deepEqual(short,step(1,0,clone),'reconciled prediction must choose the same next cut');
 assert.deepEqual(short.shots.map(s=>s.meleeCut),[1],'short pause should continue the combo');
 for(let i=0;i<Math.ceil(hz*1.25);i++)step();assert.deepEqual(step(1).shots.map(s=>s.meleeCut),[0],'long pause must restart horizontal');
 step(0,1);for(let i=0;i<hz*.6;i++)step(0,1);step(0,0);for(let i=0;i<hz*.4;i++)step();assert.deepEqual(step(1).shots.map(s=>s.meleeCut),[0],'switch back must restart horizontal');
 respawnSim(ps,lo,0,0,0,0);ps.drawT=0;assert.deepEqual(step(1).shots.map(s=>s.meleeCut),[0]);
 const a=TPAnimator.create(),g=buildGun('knife',false,{},false),s=newCharState();a.setGun(g);for(let i=0;i<hz;i++)a.update(dt,s);
 const metrics=[],readyBlade=g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3()).sub(g.group.getWorldPosition(new T.Vector3())).normalize();
 for(const cut of [0,1,0,1]){
  s.meleeCut=cut;s.shots++;const all=new T.Box3(),stroke=new T.Box3();const track=[],blade=[];
  for(let f=0;f<hz*.6;f++){a.update(dt,s);a.root.updateMatrixWorld(true);const p=g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3());all.expandByPoint(p);if(a.knifeTime>=8/96&&a.knifeTime<=20/96){stroke.expandByPoint(p);track.push(p.toArray());blade.push(p.clone().sub(g.group.getWorldPosition(new T.Vector3())).normalize().toArray());}assert.equal(a.knifeCut,cut);}
  const size=stroke.getSize(new T.Vector3());
  if(cut===0)assert(size.x>.6&&size.x>4*size.y,'horizontal stroke must be wide and level');
  else assert(size.y>.5&&size.x>.35,'rising cut must travel up and across: '+size.toArray());
  if(cut===0)assert(track.at(-1)[0]<track[0][0],'horizontal direction reversed');
  else assert(track.at(-1)[1]>track[0][1]&&track.at(-1)[0]>track[0][0],'rising cut must move lower-left to upper-right');
  if(cut===0){assert(blade.every(d=>Math.abs(d[1])<.3&&d[0]>.7),'actual horizontal blade must lie sideways and point right after IK');assert(blade.every(d=>new T.Vector3(...d).angleTo(readyBlade)>.7),'horizontal blade only translated, without rolling');}
  metrics.push({cut,blade,full:all.getSize(new T.Vector3()).toArray(),stroke:size.toArray(),track});
 }
 const joins=[];
 for(const delay of [.6,1.05,1.15,1.3]){
  for(let f=0;f<hz*1.3;f++)a.update(dt,s);
  s.meleeCut=0;s.shots++;a.update(dt,s);
  for(let f=0;f<Math.round(hz*delay);f++)a.update(dt,s);
  a.root.updateMatrixWorld(true);const before=a.bones.get('RightHandGrip').getWorldPosition(new T.Vector3());
  if(delay===.6)assert(before.x<-.15,'horizontal must hold the left follow-through for the rising cut');
  s.meleeCut=nextKnifeCut(1,delay);s.shots++;a.update(dt,s);a.root.updateMatrixWorld(true);
  const jump=before.distanceTo(a.bones.get('RightHandGrip').getWorldPosition(new T.Vector3()));assert(jump<.025,'late follow-up snapped the hand');joins.push({delay,jump});
 }
 report[hz]={cuts,metrics,joins};console.log('✓ Knife combo',hz,'Hz:',cuts,'stroke extents',metrics.map(m=>m.stroke));
}
assert.equal(nextKnifeCut(1,1.2-1/60),1);assert.equal(nextKnifeCut(1,1.2),0);
if(process.env.FANG_COMBO_REPORT)writeFileSync(process.env.FANG_COMBO_REPORT,JSON.stringify(report,null,2));
