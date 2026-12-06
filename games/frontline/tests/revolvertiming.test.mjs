import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeLoadout,newPlayerSim,stepPlayer,copySim} from '../shared/sim/player.js';
import {snapshot} from '../shared/delta.js';
import {BTN,DT} from '../shared/sim/config.js';
import {REVOLVER_LOWER_TIME} from '../shared/revolverfire.js';
const lo=makeLoadout([{id:'revolver',skill:'bang'},{id:'ar',skill:'dash'}]);
const cmd=(btn=0,slot=0)=>({btn,slot,fwd:0,side:0,yaw:0,pitch:0});
const step=(ps,btn=0,slot=0)=>stepPlayer(ps,cmd(btn,slot),lo,[],DT);
const ready=()=>{const ps=newPlayerSim(42,lo);for(let i=0;i<120;i++)step(ps);return ps;};
const clip=JSON.parse(readFileSync(new URL('../content/animations/weapon_stances_v1.json',import.meta.url))).profiles.revolver.shot;
assert.equal(clip.lowering,REVOLVER_LOWER_TIME);
{
 const ps=ready(),first=step(ps,BTN.fire),ammo=ps.w[0].ammo;
 assert.equal(first.prepare.duration,.1);assert.equal(first.shots.length,0);
 for(let i=1;i<=6;i++){
  const copy=copySim(ready(),JSON.parse(JSON.stringify(snapshot(ps))));
  const e=step(ps),replay=step(copy);
  assert.deepEqual(e.shots,replay.shots,'reconciliation changed discharge tick');
  assert.equal(e.shots.length,i===6?1:0,'shot must wait for the low key, including a short click');
  assert.equal(ps.w[0].ammo,ammo-(i===6?1:0));
 }
 assert.equal(ps.w[0].prep,-1);
}
{
 const ps=ready(),ticks=[];
 for(let i=0;i<160;i++)if(step(ps,i%30===0?BTN.fire:0).shots.length)ticks.push(i);
 assert.deepEqual(ticks,[6,36,66,96,126,156],'early preparation must retain 120 RPM');
}
for(const reason of ['reload','swap','stun','death','sprint']){
 const ps=ready();ps.w[0].ammo=5;step(ps,BTN.fire);step(ps);
 if(reason==='stun')ps.stun=.3;if(reason==='death')ps.alive=false;
 const c=cmd(reason==='reload'?BTN.reload:reason==='sprint'?BTN.sprint:0,reason==='swap'?1:0);
 if(reason==='sprint')c.fwd=1;
 let shots=0;for(let i=0;i<50;i++)shots+=stepPlayer(ps,c,lo,[],DT).shots.length;
 assert.equal(shots,0,reason+' left a pending shot');assert.equal(ps.w[0].prep,-1);
}
{
 const ps=ready();for(let i=0;i<30;i++)step(ps,BTN.ads);
 assert.equal(step(ps,BTN.ads|BTN.fire).shots.length,1,'aligned ADS should fire immediately');
 const empty=ready();empty.w[0].ammo=0;const e=step(empty,BTN.fire);
 assert.equal(e.shots.length,0);assert.equal(empty.w[0].prep,-1);assert(e.reload);
 const fanLo=makeLoadout([{id:'revolver',skill:'fanning'},{id:'ar'}]),fan=newPlayerSim(43,fanLo);
 for(let i=0;i<120;i++)stepPlayer(fan,cmd(),fanLo,[],DT);
 const ticks=[];for(let i=0;i<40;i++)if(stepPlayer(fan,cmd(i===0?BTN.sk1:0),fanLo,[],DT).shots.length)ticks.push(i);
 assert.equal(ticks.length,6);assert(ticks.at(-1)*DT<.4,'fanning cadence changed');
}
console.log('✓ Revolver: lower before damage/ammo, short clicks, 120 RPM, ADS, cancel, fanning and deterministic replay');
