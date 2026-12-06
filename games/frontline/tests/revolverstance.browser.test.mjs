// Exercise the real FP controller: the close camera must not turn a pistol grip
// into an upright forearm, or leave the support hand hovering beside the gun.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {startServer} from './helpers.mjs';
import {makeHandSurfaceProbe} from './hand-surface.mjs';
import {measureRevolverGrip,assertRevolverGrip} from './revolver-grip.mjs';
const server=await startServer({BOT_FILL:'0'});let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{globalThis.requestAnimationFrame=()=>0;});
 await page.addInitScript({content:`globalThis.makeHandSurfaceProbe = ${makeHandSurfaceProbe.toString()};`});
 await page.addInitScript({content:`globalThis.measureRevolverGrip = ${measureRevolverGrip.toString()};`});
 await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>globalThis.__g,null,{polling:100,timeout:60000});
 const report=await page.evaluate(async()=>{
  const T=await import('three'),{WEAPONS}=await import('/shared/weapons.js'),{wp,me}=await import('/js/state.js');
  const view=await import('/js/viewmodel.js'),{vmScene,vmCam,renderer}=await import('/js/scene.js'),{reloadHand}=await import('/js/reloadrig.js');
  const wi=WEAPONS.findIndex(w=>w.id==='revolver'),w=WEAPONS[wi],g=view.guns[wi],result=[];
  vmCam.aspect=16/9;vmCam.updateProjectionMatrix();
  const pos=o=>o.getWorldPosition(new T.Vector3());
  const probes=new WeakMap(),surface=()=>{
   let ratio=1;vmScene.traverseVisible(mesh=>{if(!mesh.isSkinnedMesh)return;let probe=probes.get(mesh);if(!probe){probe=globalThis.makeHandSurfaceProbe(T,mesh);probes.set(mesh,probe);}ratio=Math.max(ratio,probe().ratio);});return ratio;
  };
  const pitch=()=>Math.asin(new T.Vector3(0,0,-1).applyQuaternion(g.group.getWorldQuaternion(new T.Quaternion())).y);
  const sample=()=>{
   vmScene.updateMatrixWorld(true);const arms={};
   vmScene.traverseVisible(upper=>{
    if(!/^(Left|Right)UpperArm$/.test(upper.name))return;
    const side=upper.name.startsWith('Right')?'Right':'Left',elbow=upper.getObjectByName(side+'ForeArm'),hand=upper.getObjectByName(side+'Hand');
    if(pos(upper).distanceTo(pos(elbow))<.05)return;
    const grip=hand.getObjectByName('Viewmodel'+side+'Grip'),p=pos(grip);
    const d=hand.userData.rest.clone().invert().multiply(hand.quaternion),twist=new T.Quaternion(0,d.y,0,d.w).normalize();
    const angle=2*Math.atan2(twist.y,twist.w),swing=d.clone().multiply(twist.clone().invert());
    const row=pos(hand.getObjectByName(side+'Little1')).sub(pos(hand.getObjectByName(side+'Index1'))).normalize();
    row.applyQuaternion(g.group.getWorldQuaternion(new T.Quaternion()).invert());
    arms[side]={p,screen:p.clone().project(vmCam),lengths:[pos(upper).distanceTo(pos(elbow)),pos(elbow).distanceTo(pos(hand))],row:row.toArray(),
     bend:2*Math.acos(Math.min(1,Math.abs(swing.w))),twist:Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle))),
     contact:p.distanceTo(new T.Vector3().setFromMatrixPosition(reloadHand(g,side)))};
   });return arms;
  };
  for(const hz of [30,60,120]){
   const dt=1/hz,settle=()=>{for(let i=0;i<hz;i++)view.updateViewmodel(dt);};
   Object.assign(wp,{cur:wi,adsT:0,sprintT:0,sprinting:false,drawT:0,vmKick:0,reload:null,swayX:0,swayY:0,shots:0});
   Object.assign(me,{alive:true,onGround:true,yaw:0,pitch:0,crouch:false});me.vel.set(0,0,0);settle();
   const idle=sample(),r={hz,idleRightScreen:idle.Right.screen.toArray(),idleLeftScreen:idle.Left.screen.toArray(),idleGap:idle.Left.p.distanceTo(idle.Right.p),maxLengthError:0,maxContact:idle.Right.contact,maxBend:0,maxTwist:0,maxSpeed:0};
   wp.adsT=1;settle();const aim=sample();const bones=new Map();vmScene.traverseVisible(b=>{if(b.isBone&&b.getWorldScale(new T.Vector3()).length()>.5)bones.set(b.name,b);});r.grip=globalThis.measureRevolverGrip(T,bones,g);r.aimGap=aim.Left.p.distanceTo(aim.Right.p);r.fingerRow=aim.Right.row;
   r.sight=new T.Vector3(0,g.sightY,-.1).applyMatrix4(g.group.matrixWorld).project(vmCam).toArray();
   r.maxContact=Math.max(r.maxContact,aim.Right.contact,aim.Left.contact);
   const forward=new T.Vector3(0,0,-1).applyQuaternion(g.group.getWorldQuaternion(new T.Quaternion()));r.aimAxis=forward.toArray();
   renderer.clear();renderer.render(vmScene,vmCam);
   wp.adsT=0;settle();let previous=sample();
   for(let frame=0;frame<6*hz;frame++){
    const t=frame/hz,target=t<1?1:0;
    wp.adsT=T.MathUtils.clamp(wp.adsT+Math.sign(target-wp.adsT)*dt/w.adsTime,0,1);
    const sprint=t>=2&&t<3;wp.sprintT+=(Number(sprint)-wp.sprintT)*(1-Math.exp(-dt/.12));wp.sprinting=sprint;me.vel.set(0,0,sprint?-7:0);
    // Start a complete reload, then independently cancel a second one.
    wp.reload=t>=3&&t<4.8?{t:t-3,total:w.reload,shell:false}:t>=5&&t<5.5?{t:(t-5)*1.6,total:w.reload,shell:false}:null;
    view.updateViewmodel(dt);const now=sample();
    for(const side of ['Right','Left']){
     const a=now[side];r.maxSpeed=Math.max(r.maxSpeed,a.p.distanceTo(previous[side].p)/dt);
     r.maxBend=Math.max(r.maxBend,a.bend);r.maxTwist=Math.max(r.maxTwist,a.twist);
     a.lengths.forEach((length,i)=>r.maxLengthError=Math.max(r.maxLengthError,Math.abs(length-idle[side].lengths[i])));
    }previous=now;
   }
   Object.assign(wp,{reload:null,adsT:0,sprintT:0,sprinting:false});me.vel.set(0,0,0);settle();
   const recovered=sample();r.recovery=Math.max(...['Left','Right'].map(side=>recovered[side].p.distanceTo(idle[side].p)));
   // Re-equipping must discard the previous gun's hand blend history.
   wp.cur=WEAPONS.findIndex(w=>w.id==='knife');view.updateViewmodel(dt);wp.cur=wi;settle();
   r.reequip=Math.max(...['Left','Right'].map(side=>sample()[side].p.distanceTo(idle[side].p)));
   r.fire=[];
   for(const ads of [0,1]){
    wp.adsT=ads;settle();const base=sample(),q0=g.group.getWorldQuaternion(new T.Quaternion());
    const fire={ads,peak:0,peakTime:0,lowered:Infinity,lowerTime:0,maxTurnRate:0,contact:0,leftDrift:0,surface:1,handScreenX:0,bend:0,twist:0};
    let previousQ=q0.clone();
    const leadFrames=ads?0:Math.round(hz*.1);
    for(let frame=0;frame<=Math.ceil(hz*.6);frame++){
     wp.firePrep=frame<leadFrames?frame/leadFrames:null;if(frame===leadFrames){wp.shots++;wp.vmKick=1;}
     view.updateViewmodel(dt);const now=sample(),angle=pitch(),q=g.group.getWorldQuaternion(new T.Quaternion());if(frame===0)fire.startJump=q.angleTo(q0);if(frame===leadFrames)fire.discharge=angle;
     fire.maxTurnRate=Math.max(fire.maxTurnRate,q.angleTo(previousQ)/dt);previousQ.copy(q);
     if(frame/hz<=.12&&angle<fire.lowered){fire.lowered=angle;fire.lowerTime=frame/hz;}
     if(angle>fire.peak){fire.peak=angle;fire.peakTime=frame/hz;}
     fire.contact=Math.max(fire.contact,now.Right.contact,ads?now.Left.contact:0);
     fire.leftDrift=Math.max(fire.leftDrift,now.Left.p.distanceTo(base.Left.p));
     fire.handScreenX=Math.max(fire.handScreenX,now.Right.screen.x);
     fire.bend=Math.max(fire.bend,now.Right.bend,now.Left.bend);fire.twist=Math.max(fire.twist,now.Right.twist,now.Left.twist);
     if(frame%3===0)fire.surface=Math.max(fire.surface,surface());
    }
    fire.recovery=g.group.getWorldQuaternion(new T.Quaternion()).angleTo(q0);r.fire.push(fire);
   }
   // Repeated accepted shots, followed by interruption and re-equip.
   wp.adsT=0;settle();const readyQ=g.group.getWorldQuaternion(new T.Quaternion()),readyError=()=>g.group.getWorldQuaternion(new T.Quaternion()).angleTo(readyQ);
   for(const interval of [.5,.2])for(let shot=0;shot<4;shot++){
    const before=g.group.getWorldQuaternion(new T.Quaternion());wp.firePrep=0;view.updateViewmodel(dt);if(g.group.getWorldQuaternion(new T.Quaternion()).angleTo(before)>.004)throw Error('FP preparation snapped back to ready');
    for(let i=1;i<Math.round(hz*interval);i++){wp.firePrep=i<hz*.1?i/(hz*.1):null;if(i===Math.round(hz*.1))wp.shots++;view.updateViewmodel(dt);}
   }
   wp.firePrep=null;
   wp.reload={t:.3,total:w.reload,shell:false};for(let i=0;i<Math.ceil(hz*.12);i++)view.updateViewmodel(dt);wp.reload=null;settle();
   r.fireCancel=readyError();
   wp.cur=WEAPONS.findIndex(w=>w.id==='knife');view.updateViewmodel(dt);wp.cur=wi;view.updateViewmodel(dt);r.fireReequip=readyError();
   wp.shots=0;view.updateViewmodel(dt);r.fireRollback=readyError();
   result.push(r);
  }
  return{weapon:{model:w.model,reload:w.reload,mag:w.mag,rpm:w.rpm,scale:g.modelScale},samples:result};
 });
 assert.deepEqual(report.weapon,{model:'pt_viper_v_9',reload:1.8,mag:6,rpm:120,scale:.9});
 for(const r of report.samples){
  assert(r.idleRightScreen[0]>.2&&r.idleRightScreen[0]<.95&&r.idleRightScreen[1]>-.95&&r.idleRightScreen[1]<0,'one-hand ready grip must be visible on the right');
  assert(r.idleLeftScreen[1]<-1&&r.idleGap>.25,'free hand must stay below the FP frame');
  assertRevolverGrip(assert,r.grip);
  assert(r.aimGap<.06,'support hand must join the firing hand in ADS');
  assert(r.fingerRow[1]<-.85,'knuckle row must wrap down the pistol grip, not along its barrel');
  assert(Math.hypot(...r.sight.slice(0,2))<.001&&Math.hypot(...r.aimAxis.slice(0,2))<.001,'ADS iron sight/bore must remain centered');
  assert(r.maxContact<.004,`hold palm detached ${r.maxContact}`);
  assert(r.maxLengthError<1e-4,'FP stance changed arm lengths');
  assert(r.maxBend<.30&&r.maxTwist<1.17,'revolver wrist limits changed');
  assert(r.maxSpeed<10,`${r.hz}Hz: discontinuous hand transition ${r.maxSpeed}m/s`);
  assert(r.recovery<.004&&r.reequip<.004,'ready pose did not recover after cancel/equip');
  for(const f of r.fire){
   assert(f.startJump<.004,'FP preparation must start at the visible pose');
   assert(Math.abs(f.discharge)<.001,'FP flash/audio frame must have a level bore');
   if(!f.ads)assert(f.lowered<.05&&f.lowerTime>=.06&&f.lowerTime<=.12,'FP must ease down before kicking upward');
   assert(f.maxTurnRate<26,'FP firing pose snapped between frames');
   assert(f.peak>(f.ads?.16:.85)&&f.peak<(f.ads?.23:1.05),'missing or doubled authored FP kick');
   assert(f.peakTime>=(f.ads?.06:.14)&&f.peakTime<=(f.ads?.17:.22),'FP recoil peak timing');
   assert(f.recovery<.004&&f.contact<.004,'FP shot failed to settle or palm detached');
   if(!f.ads)assert(f.leftDrift<.004&&f.handScreenX<.95,'free hand swung or firing grip left the screen');
   assert(f.surface<4&&f.bend<.30&&f.twist<1.17,'FP recoil distorted hand/wrist');
  }
  assert(r.fireCancel<.004&&r.fireReequip<.004&&r.fireRollback<.004,'interrupted/stale shot replayed');
  console.log('✓ Viper FP stance',JSON.stringify(r));
 }
 assert.deepEqual(errors,[]);
 if(process.env.REVOLVER_STANCE_REPORT)writeFileSync(process.env.REVOLVER_STANCE_REPORT,JSON.stringify(report,null,2)+'\n');
}finally{await browser?.close();server.stop();}
