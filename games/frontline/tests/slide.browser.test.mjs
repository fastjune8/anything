// A server-controlled player slides; a separate browser observes its real snapshots.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer,connect,sleep } from './helpers.mjs';
import { BTN,PF } from '../shared/sim/config.js';
import { getMap } from '../shared/maps/index.js';
const server=await startServer({BOT_FILL:'0'});let browser,actor;
try {
 actor=await connect(server.port,'SlideActor').ready();actor.send({t:'qm',mode:'ffa'});assert(await actor.waitFor('welcome'));
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:800,height:450}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://localhost:${server.port}/?auto=SlideObserver&nolock&mode=ffa`);
 await page.waitForFunction(id=>window.__g?.joined&&window.__g.me.alive&&window.__g.remotes.get(id)?.rig.anim,actor.me,{timeout:60000});
 const scale=getMap('courtyard').presentation.scale,laneX=-46*scale,z0=-22*scale;
 await page.evaluate(async({id,laneX,z0})=>{
  const g=window.__g,T=await import('three'),r=g.remotes.get(id),anim=r.rig.anim,original=anim.update.bind(anim);
  // Keep real WebSocket snapshots, interpolation clock and updateRemotes. Run
  // them at the test ticker rate, independently of expensive SwiftShader map
  // rendering; this test concerns remote state/animation, not map performance.
  const {scene,renderer}=await import('/js/scene.js');renderer.shadowMap.enabled=false;
  for(const child of scene.children)if(child!==anim.root)child.visible=false;
  scene.add(new T.HemisphereLight(0xffffff,0x555566,2));
  g.teleport(laneX+4,0,z0+4,Math.PI/2);window.__slideSamples=[];
  anim.update=(dt,s)=>{original(dt,s);anim.root.updateMatrixWorld(true);const p=n=>anim.bones.get(n).getWorldPosition(new T.Vector3()).sub(r.pos).toArray();window.__slideSamples.push({flags:r.flags,slide:s.slide,kind:anim.slideKind,time:anim.slideTime,weight:anim.slideWeight,rootPitch:anim.root.rotation.x,hips:p('Hips'),left:p('LeftFoot'),right:p('RightFoot')});};
  const {clock}=await import('/js/clock.js'),{updateRemotes}=await import('/js/remotes.js'),{camera}=await import('/js/scene.js');
  window.requestAnimationFrame=()=>0;r.introT=1;camera.position.set(laneX+4,1.5,z0+4);
  let previous=performance.now();window.__slideTimer=setInterval(()=>{const now=performance.now(),dt=Math.min(.05,(now-previous)/1000);previous=now;clock.update(dt);updateRemotes(dt);},1000/60);
 },{id:actor.me,laneX,z0});
 await page.waitForFunction(()=>window.__slideSamples.length>=30,null,{polling:50,timeout:30000});
 await page.evaluate(()=>{window.__slideSamples=[];});
 const cmd=(buttons=0)=>[1,0,buttons,Math.PI,0,0,0];
 actor.send({t:'tp',p:[laneX,0,z0],y:Math.PI});await sleep(150);
 await actor.play([
  ...Array.from({length:65},()=>cmd(BTN.sprint)),
  ...Array.from({length:54},()=>cmd(BTN.crouch)),
  ...Array.from({length:54},()=>cmd()),
 ]);
 await page.waitForFunction(()=>window.__slideSamples.some(s=>s.slide&&s.weight>.9)&&window.__slideSamples.at(-1)?.weight<.001,null,{polling:50,timeout:8000}).catch(async error=>{
  const samples=await page.evaluate(()=>window.__slideSamples);
  console.log('Observer samples:',JSON.stringify(samples));
  console.log('Server movement:',JSON.stringify(actor.all('me').slice(-100).map(m=>({slide:m.ps.slide,x:m.ps.x,y:m.ps.y,z:m.ps.z,vx:m.ps.vx,vz:m.ps.vz,ground:m.ps.ground}))));
  throw error;
 });
 const first=await page.evaluate(()=>window.__slideSamples.splice(0));
 const stable=first.filter(s=>(s.flags&PF.slide)&&s.kind==='loop'&&s.weight>.96);
 assert(actor.all('me').some(m=>m.ps.slide>0),'Server must actually enter slide');
 assert(stable.length>=2,'Observer must render multiple settled slide frames');
 assert(stable.every(s=>s.slide&&Math.abs(s.rootPitch)<1e-6),'Network slide flag must drive the dedicated clip, not root tilt');
 assert(stable.every(s=>s.hips[1]>.26&&s.hips[1]<.37),'Observer pelvis stays at the authored low height');
 assert(stable.every(s=>s.left[1]>.08&&s.right[1]>.08),'Observer feet do not sink into the floor');
 console.log(`✓ Live server → observer: ${stable.length} settled slide frames, low hips, grounded feet, upright model root, recovered`);

 actor.send({t:'tp',p:[laneX,0,z0],y:Math.PI});await sleep(150);
 await actor.play([
  ...Array.from({length:65},()=>cmd(BTN.sprint)),
  ...Array.from({length:24},()=>cmd(BTN.crouch)),
  cmd(BTN.crouch|BTN.jump),
  ...Array.from({length:65},()=>cmd()),
 ]);
 await page.waitForFunction(air=>window.__slideSamples.some(s=>s.slide&&s.weight>.7)&&window.__slideSamples.some(s=>(s.flags&air)&&!s.slide)&&window.__slideSamples.at(-1)?.weight<.001,PF.air,{polling:50,timeout:8000});
 const jump=await page.evaluate(()=>window.__slideSamples);
 assert(jump.some(s=>(s.flags&PF.air)&&!s.slide),'Observer sees server-confirmed slide jump');
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('✓ Slide jump exits the slide clip on the observer; no browser errors');
 if(process.env.SLIDE_BROWSER_REPORT)writeFileSync(process.env.SLIDE_BROWSER_REPORT,JSON.stringify({actor:actor.me,stableFrames:stable.length,regular:first,jump},null,2)+'\n');
} finally {actor?.close();await browser?.close();server.stop();}
