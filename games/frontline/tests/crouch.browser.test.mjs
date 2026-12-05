// Real local input/prediction, followed by a different player's server snapshots.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {startServer,connect,sleep} from './helpers.mjs';
import {BTN,PF} from '../shared/sim/config.js';
import {getMap} from '../shared/maps/index.js';
const server=await startServer({BOT_FILL:'0'});let browser,actor;
const report={};
try{
 actor=await connect(server.port,'CrouchActor').ready();actor.send({t:'qm',mode:'ffa'});assert(await actor.waitFor('welcome'));
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:800,height:450}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://localhost:${server.port}/?auto=CrouchObserver&nolock&mode=ffa`);
 await page.waitForFunction(id=>window.__g?.joined&&window.__g.me.alive&&window.__g.remotes.get(id)?.rig.anim,actor.me,{timeout:60000});
 const scale=getMap('courtyard').presentation.scale,laneX=-46*scale,z0=-22*scale;
 await page.evaluate(async({laneX,z0})=>{
  const T=await import('three'),self=await import('/js/selfview.js'),{scene,renderer}=await import('/js/scene.js');
  window.__crouchSelf=self.localTP;window.__crouchT=T;
  // Keep the actual input/prediction/render loop. Hide costly map drawables
  // only; collision geometry and server simulation are unaffected.
  renderer.shadowMap.enabled=false;for(const child of scene.children)if(child!==self.localTP.anim.root)child.visible=false;
  scene.add(new T.HemisphereLight(0xffffff,0x555566,2));
  window.__g.teleport(laneX,0,z0,Math.PI);
 },{laneX,z0});
 await page.waitForFunction(()=>window.__g.me.onGround,null,{timeout:15000});
 for(let cycle=0;cycle<3;cycle++){
  await page.evaluate(()=>window.__g.input({key:'KeyC'}));
  await page.waitForFunction(()=>window.__g.me.crouch&&window.__crouchSelf.anim.crouchProgress===1,null,{timeout:15000});
  const sample=await page.evaluate(()=>{
   const a=window.__crouchSelf.anim,T=window.__crouchT;a.root.updateMatrixWorld(true);
   return{scale:a.root.scale.toArray(),head:a.bones.get('Head').getWorldScale(new T.Vector3()).toArray(),hips:a.bones.get('Hips').getWorldPosition(new T.Vector3()).y-a.root.position.y};
  });
  assert(sample.scale.every(v=>Math.abs(v-1)<1e-6)&&sample.head.every(v=>Math.abs(v-1)<1e-5),'local input must not squash the body/head');
  assert(sample.hips>.41&&sample.hips<.46,'local input must use the crouch pose');report.local=sample;
  await page.evaluate(()=>window.__g.input({keyUp:'KeyC'}));
  await page.waitForFunction(()=>!window.__g.me.crouch&&window.__crouchSelf.anim.crouchWeight===0,null,{timeout:15000}).catch(async error=>{console.log('Local recovery:',await page.evaluate(()=>({physics:window.__g.me.ps,weight:window.__crouchSelf.anim.crouchWeight})));throw error;});
 }
 console.log('✓ Real local crouch input/prediction and stand-up, repeated 3 times: head/body scale 1');
 await page.evaluate(async({id,laneX,z0})=>{
  const T=window.__crouchT,g=window.__g,r=g.remotes.get(id),a=r.rig.anim,original=a.update.bind(a);
  window.__crouchSamples=[];
  a.update=(dt,s)=>{original(dt,s);a.root.updateMatrixWorld(true);window.__crouchSamples.push({flags:r.flags,crouch:s.crouch,weight:a.crouchWeight,progress:a.crouchProgress,scale:a.root.scale.toArray(),head:a.bones.get('Head').getWorldScale(new T.Vector3()).toArray(),hips:a.bones.get('Hips').getWorldPosition(new T.Vector3()).y-r.pos.y,speed:Math.hypot(r.vel.x,r.vel.z)});};
  const {clock}=await import('/js/clock.js'),{updateRemotes}=await import('/js/remotes.js'),{camera}=await import('/js/scene.js');
  // Observe real snapshots at a stable ticker, as in slide.browser.test.mjs.
  window.requestAnimationFrame=()=>0;r.introT=1;camera.position.set(laneX+4,1.5,z0+4);
  let previous=performance.now();window.__crouchTimer=setInterval(()=>{const now=performance.now(),dt=Math.min(.05,(now-previous)/1000);previous=now;clock.update(dt);updateRemotes(dt);},1000/60);
 },{id:actor.me,laneX,z0});
 actor.send({t:'tp',p:[laneX,0,z0],y:Math.PI});await sleep(200);
 const cmd=(forward=0,buttons=0)=>[forward,0,buttons,Math.PI,0,0,0];
 await actor.play([...Array.from({length:60},()=>cmd(0,BTN.crouch)),...Array.from({length:75},()=>cmd(1,BTN.crouch)),...Array.from({length:60},()=>cmd())]);
 await page.waitForFunction(()=>window.__crouchSamples.some(s=>s.crouch&&s.weight>.99)&&window.__crouchSamples.at(-1)?.weight===0,null,{polling:50,timeout:8000});
 const samples=await page.evaluate(()=>window.__crouchSamples),stable=samples.filter(s=>s.crouch&&s.progress===1&&(s.flags&PF.crouch));
 assert(stable.length>10,'observer must render sustained crouching');
 assert(stable.some(s=>s.speed>1),'observer must render crouch walking');
 assert(stable.every(s=>s.head.every(v=>Math.abs(v-1)<1e-5)&&s.scale.every(v=>Math.abs(v-1)<1e-5)),'observer body/head must retain original proportions');
 assert(stable.every(s=>s.hips>.41&&s.hips<.46),'observer uses the authored crouch pelvis');
 assert(!actor.all('me').some(m=>m.ps.slide>0),'this is crouch walking, not slide');
 assert.equal(errors.length,0,errors.join('\n'));report.stableFrames=stable.length;report.samples=samples;report.errors=errors;
 console.log(`✓ Live server → observer: ${stable.length} crouch frames, crouch walking, unit head/body scale, recovered`);
 if(process.env.CROUCH_BROWSER_REPORT)writeFileSync(process.env.CROUCH_BROWSER_REPORT,JSON.stringify(report,null,2)+'\n');
}finally{actor?.close();await browser?.close();server.stop();}
