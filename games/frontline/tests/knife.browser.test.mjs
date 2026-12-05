import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {startServer,connect,sleep} from './helpers.mjs';
import {BTN} from '../shared/sim/config.js';
import {knifeContact} from './knife-contact.mjs';
import {makeHandSurfaceProbe} from './hand-surface.mjs';
const server=await startServer({BOT_FILL:'0'});let browser,actor;const report={};
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:960,height:600},bypassCSP:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.addScriptTag({content:`window.knifeContact=${knifeContact.toString()};window.makeHandSurfaceProbe=${makeHandSurfaceProbe.toString()};`});
 report.fp=await page.evaluate(async()=>{
  const T=await import('three'),{wp,me}=await import('/js/state.js'),view=await import('/js/viewmodel.js'),{vmScene,vmCam}=await import('/js/scene.js'),{WEAPONS}=await import('/shared/weapons.js'),{knifeHand}=await import('/js/knifeanim.js');
  const wi=WEAPONS.findIndex(w=>w.id==='knife'),ar=WEAPONS.findIndex(w=>w.id==='ar'),ku=WEAPONS.findIndex(w=>w.id==='kunai'),g=view.guns[wi],results=[];
  const arm=()=>{let hand,skin;vmScene.traverseVisible(o=>{if(o.name==='RightHand'&&o.getWorldScale(new T.Vector3()).length()>.5)hand=o;if(o.isSkinnedMesh&&o.skeleton.bones.find(b=>b.name==='RightHand')?.getWorldScale(new T.Vector3()).length()>.5)skin=o;});return{hand,skin};};
  Object.assign(me,{alive:true,onGround:true,yaw:0,pitch:0});me.vel.set(0,0,0);
  for(const hz of [30,60,120]){
   Object.assign(wp,{cur:wi,adsT:0,drawT:0,sprintT:0,sprinting:false,vmKick:0,reload:null,swayX:0,swayY:0,swing:0,shots:0});for(let i=0;i<hz;i++)view.updateViewmodel(1/hz);
   const {hand,skin}=arm(),probe=window.makeHandSurfaceProbe(T,skin),r={hz,contact:window.knifeContact(T,skin,g),gap:0,angle:0,surface:1,tipMin:[Infinity,Infinity],tipMax:[-Infinity,-Infinity],recovery:0};
   const initial=g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3());
   for(let frame=0;frame<hz*3;frame++){
    const t=frame/hz,attack=t<2.4?t%.6:1;wp.cur=wi;wp.shots=Math.min(4,Math.floor(t/.6)+1);wp.swing=Math.max(0,1-attack*3.2);wp.sprintT=t>=1.2&&t<1.8?1:0;me.vel.set(0,0,t>=1.2&&t<1.8?-7:0);wp.bobPhase=t*7;
    view.updateViewmodel(1/hz);vmScene.updateMatrixWorld(true);
    const p=new T.Vector3(),q=new T.Quaternion();knifeHand(g,g.group.matrixWorld,'fp').decompose(p,q,new T.Vector3());const grip=hand.getObjectByName('ViewmodelRightGrip');
    r.gap=Math.max(r.gap,p.distanceTo(grip.getWorldPosition(new T.Vector3())));r.angle=Math.max(r.angle,q.normalize().angleTo(grip.getWorldQuaternion(new T.Quaternion()).normalize()));
    if(frame%6===0)r.surface=Math.max(r.surface,probe().ratio);
    const tip=g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3()).project(vmCam);for(let k=0;k<2;k++){r.tipMin[k]=Math.min(r.tipMin[k],tip.getComponent(k));r.tipMax[k]=Math.max(r.tipMax[k],tip.getComponent(k));}
   }
   me.vel.set(0,0,0);wp.swing=0;wp.sprintT=0;for(let i=0;i<hz;i++)view.updateViewmodel(1/hz);r.recovery=g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3()).distanceTo(initial);
   for(const other of [ar,ku,wi]){wp.cur=other;wp.drawT=.1;wp.swing=.7;view.updateViewmodel(1/hz);wp.drawT=0;for(let i=0;i<hz/2;i++)view.updateViewmodel(1/hz);}
   r.switchRecovery=g.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3()).distanceTo(initial);results.push(r);
  }
  return results;
 });
 if(process.env.FANG_BROWSER_REPORT)writeFileSync(process.env.FANG_BROWSER_REPORT,JSON.stringify(report,null,2)+'\n');
 for(const r of report.fp){
  assert(r.gap<1e-5&&r.angle<1e-4,'FP knife detached from hand');assert(r.surface<4,'FP hand surface distorted');assert(r.recovery<.012&&r.switchRecovery<.012,'FP ready pose did not recover');
  for(const [finger,c]of Object.entries(r.contact)){
   assert(c.gap<.003&&c.penetration<.003&&c.near>0,`FP ${finger}: ${JSON.stringify(c)}`);
   if(finger==='Thumb')assert(c.padToPommel<.001,'FP thumb pad must cover pommel');
   else {assert(c.wrapAngle>1.1,'FP finger must wrap handle');for(const k of [2,3])assert(c.segments[k].gap<.003&&c.segments[k].near>0,`FP ${finger} phalanx ${k} missing contact`);}
  }
  assert(r.tipMin.every(v=>v>-.98)&&r.tipMax.every(v=>v<.98),'knife tip left the view during a slash/sprint');
 }
 console.log('✓ Actual FP mannequin at 30/60/120Hz: grip, skin contact, swing/sprint framing, AR/kunai switching');await page.close();
 actor=await connect(server.port,'FangActor').ready();actor.send({t:'lo',loadout:[{id:'knife',skill:'stealth'},{id:'ar',skill:'dash'}]});assert(await actor.waitFor('lo',m=>m.loadout[0].id==='knife'));actor.send({t:'qm',mode:'ffa'});assert(await actor.waitFor('welcome'));
 const observer=await browser.newPage({viewport:{width:800,height:450}});observer.on('pageerror',e=>errors.push(e.message));
 await observer.goto(`http://localhost:${server.port}/?auto=FangObserver&nolock&mode=ffa`);await observer.waitForFunction(id=>window.__g?.joined&&window.__g.remotes.get(id)?.rig.anim,actor.me,{timeout:60000});
 await observer.evaluate(async id=>{
  const T=await import('three'),{clock}=await import('/js/clock.js'),{updateRemotes}=await import('/js/remotes.js'),{knifeHand}=await import('/js/knifeanim.js');
  const r=window.__g.remotes.get(id),a=r.rig.anim,original=a.update.bind(a);window.fangSamples=[];
  const {net}=await import('/js/state.js');window.fangEvents=0;
  net.ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.t==='ev')window.fangEvents+=m.l.filter(e=>e.e==='mel'&&e.id===id).length;});
  a.update=(dt,s)=>{original(dt,s);if(a.gun?.weaponId!=='knife')return;a.root.updateMatrixWorld(true);const tip=a.gun.group.getObjectByName('socket_tip').getWorldPosition(new T.Vector3());window.fangSamples.push({shots:s.shots,time:a.knifeTime,tip:a.root.worldToLocal(tip).toArray(),gap:new T.Vector3().setFromMatrixPosition(knifeHand(a.gun)).distanceTo(a.bones.get('RightHandGrip').getWorldPosition(new T.Vector3()))});};
  window.requestAnimationFrame=()=>0;r.introT=1;let previous=performance.now();window.fangTimer=setInterval(()=>{const now=performance.now(),dt=Math.min(.05,(now-previous)/1000);previous=now;clock.update(dt);updateRemotes(dt);},1000/60);
 },actor.me);
 await sleep(250);await actor.play(Array.from({length:150},(_,i)=>[0,0,i<110?BTN.fire:0,0,0,0,0]));
 await observer.waitForFunction(()=>window.fangSamples.some(s=>s.shots>=2&&s.time<.25)&&window.fangSamples.at(-1)?.time>.4,null,{timeout:10000,polling:50});
 report.remote=await observer.evaluate(()=>{clearInterval(window.fangTimer);return window.fangSamples;});
 report.meleeEvents=await observer.evaluate(()=>window.fangEvents);
 const active=report.remote.filter(s=>s.time<.3125);assert(active.length>5,'observer missed knife animation');assert(active.every(s=>s.gap<1e-5),'remote palm lost handle');
 assert(Math.max(...active.map(s=>s.tip[0]))-Math.min(...active.map(s=>s.tip[0]))>.25,'remote melee event did not move the knife');assert(report.meleeEvents>=2,'observer did not receive actual server melee events');
 assert.equal(errors.length,0,errors.join('\n'));report.errors=errors;
 console.log('✓ Live server melee events → other player TP: repeated slash, seated hand, recovery');
 if(process.env.FANG_BROWSER_REPORT)writeFileSync(process.env.FANG_BROWSER_REPORT,JSON.stringify(report,null,2)+'\n');
}finally{actor?.close();await browser?.close();server.stop();}
