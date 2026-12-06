// Real prediction/server events and real AudioContext/muzzle pool. Rendering is
// sampled separately so SwiftShader throughput cannot hide the 100ms lead-in.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {startServer,connect} from './helpers.mjs';
import {BTN} from '../shared/sim/config.js';
const server=await startServer({BOT_FILL:'0'});let browser,actor;const report={};
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>{globalThis.requestAnimationFrame=()=>0;});
 await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>globalThis.__g?.lobby.me,null,{polling:50,timeout:60000});
 await page.evaluate(async()=>{
  const T=await import('three'),state=await import('/js/state.js'),view=await import('/js/viewmodel.js'),pred=await import('/js/predict.js'),fx=await import('/js/playerfx.js'),self=await import('/js/selfview.js'),muzzle=await import('/js/muzzlefx.js'),{sendInputs}=await import('/js/net.js'),{sfx}=await import('/js/sfx.js');
  sfx.init();await sfx.ctx.resume();await Promise.all([...sfx.samples.values()].map(x=>x.ready));
  const r=globalThis.timing={sounds:[],frames:[],frame:0,state,view,sfx};
  const original=sfx.shot.bind(sfx);sfx.shot=(w,...args)=>{
   original(w,...args);if(w.id!=='revolver')return;
   const g=view.guns[state.wp.cur],f=new T.Vector3(0,0,-1).applyQuaternion(g.group.getWorldQuaternion(new T.Quaternion()));
   const bank=new Map([...sfx.samples].map(([file,e])=>[e.buf,file]));
   r.sounds.push({frame:r.frame,at:performance.now(),pitch:Math.asin(f.y),ads:state.wp.adsT,prep:state.wp.firePrep,ammo:state.me.ps.w[state.me.ps.cur].ammo,fireN:state.me.ps.fireN,flashes:muzzle.muzzleStats().mine.active,files:[...sfx.voices].map(v=>bank.get(v.source.buffer)).filter(Boolean)});
  };
  let last=performance.now();r.timer=setInterval(()=>{
   const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;r.frame++;
   muzzle.updateMuzzleFx(dt);if(state.game.joined){pred.updatePrediction(dt,true);fx.updatePlayerFx(dt);self.updateCamera(dt);view.updateViewmodel(dt);self.updateBody(dt);sendInputs(dt);}
   fx.flushPlayerShots();muzzle.updateMuzzleFx(0);
   r.frames.push({frame:r.frame,prep:state.wp.firePrep,shots:state.wp.shots,ammo:state.me.ps.w[state.me.ps.cur].ammo,sounds:r.sounds.length,flashes:muzzle.muzzleStats().mine.active});if(r.frames.length>1200)r.frames.shift();
  },1000/60);
  globalThis.__g.net.send({t:'lo',loadout:[{id:'revolver',skill:'bang'},{id:'ar',skill:'dash'}]});
  globalThis.__g.net.send({t:'rcreate',name:'Revolver sync',mode:'ffa',map:'courtyard',bots:false,minutes:10});
 });
 const wait=(fn,arg=null)=>page.waitForFunction(fn,arg,{polling:10,timeout:15000});
 await wait(()=>globalThis.__g.joined&&globalThis.__g.me.lo[0].w.id==='revolver'&&globalThis.__g.me.ps.drawT<=0&&globalThis.__g.netStats.acks>3);
 await page.evaluate(()=>globalThis.__g.input({fire:true}));await wait(()=>globalThis.timing.state.wp.firePrep!==null);
 await page.evaluate(()=>globalThis.__g.input({fire:false}));await wait(()=>globalThis.timing.sounds.length===1);
 report.hip=await page.evaluate(()=>({sound:globalThis.timing.sounds[0],frames:globalThis.timing.frames.filter(f=>f.prep!==null||f.sounds===1)}));
 assert(report.hip.frames.some(f=>f.prep>0&&f.prep<1&&f.sounds===0&&f.flashes===0&&f.ammo===6),'preparation emitted early sound/flash/ammo');
 assert.equal(report.hip.sound.ammo,5);assert.equal(report.hip.sound.prep,null);
 assert(Math.abs(report.hip.sound.pitch)<.001&&report.hip.sound.flashes>0,'hip sound/flash not at low key');
 assert(report.hip.sound.files.some(f=>/revolver_shot_/.test(f)),'actual revolver WAV was not played');
 await wait(()=>globalThis.__g.me.ps.w[0].cd<=0);
 await page.evaluate(()=>globalThis.__g.input({ads:true}));await wait(()=>globalThis.timing.state.wp.adsT>=1);
 await page.evaluate(()=>globalThis.__g.input({fire:true}));await wait(()=>globalThis.timing.sounds.length===2);
 await page.evaluate(()=>globalThis.__g.input({fire:false,ads:false}));
 report.ads=await page.evaluate(()=>globalThis.timing.sounds[1]);assert.equal(report.ads.ads,1);assert(Math.abs(report.ads.pitch)<.001&&report.ads.flashes>0);
 await wait(()=>globalThis.__g.me.ps.w[0].cd<=0&&globalThis.timing.state.wp.adsT===0);
 await page.evaluate(()=>globalThis.__g.input({fire:true}));await wait(()=>globalThis.timing.state.wp.firePrep!==null);
 await page.evaluate(()=>globalThis.__g.input({fire:false,reload:true}));await wait(()=>globalThis.timing.state.wp.reload!==null);
 const frame=await page.evaluate(()=>globalThis.timing.frame);await wait(n=>globalThis.timing.frame>n+20,frame);
 assert.equal(await page.evaluate(()=>globalThis.timing.sounds.length),2,'cancelled preparation emitted a delayed shot');
 report.localSounds=await page.evaluate(()=>{clearInterval(globalThis.timing.timer);return globalThis.timing.sounds;});await page.close();
 console.log('✓ Live prediction → ammo/shot → level FP pose → muzzle + actual WAV; ADS and reload cancellation');

 actor=await connect(server.port,'ViperActor').ready();actor.send({t:'lo',loadout:[{id:'revolver',skill:'bang'},{id:'ar'}]});assert(await actor.waitFor('lo'));
 actor.send({t:'qm',mode:'ffa'});assert(await actor.waitFor('welcome'));
 const observer=await browser.newPage({viewport:{width:800,height:450}});observer.on('pageerror',e=>errors.push(e.message));
 await observer.goto(`http://localhost:${server.port}/?auto=ViperObserver&nolock&mode=ffa`);
 await observer.waitForFunction(id=>globalThis.__g?.joined&&globalThis.__g.remotes.get(id)?.rig.anim,actor.me,{timeout:60000});
 await observer.evaluate(async id=>{
  const T=await import('three'),{clock}=await import('/js/clock.js'),{updateRemotes}=await import('/js/remotes.js'),{sfx}=await import('/js/sfx.js'),muzzle=await import('/js/muzzlefx.js');
  const r=globalThis.__g.remotes.get(id),out=globalThis.remoteTiming={events:[],sounds:[],poses:[]};r.introT=1;
  const original=sfx.shot.bind(sfx);sfx.shot=(w,...args)=>{original(w,...args);if(w.id==='revolver')out.sounds.push({time:r.rig.anim.holdFire.time,pitch:Math.asin(new T.Vector3(0,0,-1).applyQuaternion(r.rig.anim.gun.group.getWorldQuaternion(new T.Quaternion())).y),shots:r.shots});};
  globalThis.__g.net.ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.t==='ev')out.events.push(...m.l.filter(e=>e.id===id&&['prep','shot'].includes(e.e)).map(e=>({e:e.e,t:e.t,n:m.n,at:performance.now()})));});
  globalThis.requestAnimationFrame=()=>0;let last=performance.now();out.timer=setInterval(()=>{const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;muzzle.updateMuzzleFx(dt);clock.update(dt);updateRemotes(dt);muzzle.updateMuzzleFx(0);out.poses.push({prep:r.rig.cs.firePrep,shots:r.shots});},1000/60);
 },actor.me);
 await actor.play(Array.from({length:110},(_,i)=>[0,0,i===40?BTN.fire:0,0,0,0,0]));
 await observer.waitForFunction(()=>globalThis.remoteTiming.sounds.length>=1,null,{polling:20,timeout:10000});
 report.remote=await observer.evaluate(()=>{const r=globalThis.remoteTiming;clearInterval(r.timer);return{events:r.events,sounds:r.sounds,poses:r.poses};});
 assert.deepEqual(report.remote.events.map(e=>e.e),['prep','shot']);
 assert(report.remote.poses.some(p=>p.prep!==null&&p.shots===0),'observer did not lower before firing');
 assert(report.remote.sounds.every(s=>Math.abs(s.time-.1)<1e-6&&Math.abs(s.pitch)<.01),'remote sound did not wait for TP discharge pose');
 assert.deepEqual(errors,[]);console.log('✓ Live server prep → remote TP lowering → actual shot event → posed remote sound/flash');
 if(process.env.REVOLVER_TIMING_REPORT)writeFileSync(process.env.REVOLVER_TIMING_REPORT,JSON.stringify(report,null,2)+'\n');
}finally{actor?.close();await browser?.close();server.stop();}
