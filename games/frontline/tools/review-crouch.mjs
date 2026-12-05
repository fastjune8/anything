// Real local selfview and observer remotes paths, rendered from three angles.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {startServer} from '../tests/helpers.mjs';
import {reviewWebM} from '../tests/webm.mjs';
const out=path.resolve(process.argv[2]||'/tmp/crouch-review'),baseline=process.argv.find(x=>x.startsWith('--baseline='))?.slice(11);
const still=process.argv.includes('--still');await mkdir(out,{recursive:true});const server=await startServer({BOT_FILL:'0'});let browser;
try{
 browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:1440,height:512}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(baseline)for(const name of ['charanim.js','charassets.js','remotes.js','selfview.js'])await page.route('**/js/'+name,r=>r.fulfill({path:path.join(baseline,name),contentType:'text/javascript'}));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.evaluate(async()=>{
  const T=await import('three'),remote=await import('/js/remotes.js'),self=await import('/js/selfview.js'),sc=await import('/js/scene.js'),state=await import('/js/state.js'),{rpos}=await import('/js/predict.js'),{PF}=await import('/shared/sim/config.js');
  const r=remote.addRemote({id:'crouch-review',name:'Crouch review',alive:true,team:0});r.hasPos=true;r.introT=1;r.weapon=0;
  const scene=new T.Scene();scene.background=new T.Color('#48596a');scene.add(new T.HemisphereLight(0xffffff,0x384455,2));const sun=new T.DirectionalLight(0xffe8d1,2.5);sun.position.set(3,5,-3);scene.add(sun);
  const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.MeshStandardMaterial({color:'#344452',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.015;scene.add(floor);
  const grid=new T.GridHelper(100,100,'#8b9dab','#4e6170');grid.position.y=-.012;scene.add(grid,self.localTP.anim.root,r.rig.anim.root);
  const cameras=[[1.8,1.5,3.1],[3.3,1.35,0],[0,1.45,-3.5]].map(p=>{const c=new T.PerspectiveCamera(40,1,.02,100);c.position.set(...p);c.lookAt(0,.77,0);return c;});
  sc.renderer.setPixelRatio(1);sc.renderer.setSize(1440,480);sc.renderer.shadowMap.enabled=false;sc.camera.position.set(0,1.5,3);
  Object.assign(state.wp,{cur:0,adsT:0,reload:null,sprinting:false,shots:0});Object.assign(state.me,{alive:true,onGround:true,slide:0,crouch:false,stunT:0,yaw:0,pitch:0});state.me.vel.set(0,0,0);rpos.set(0,0,0);
  const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=512;
  const measure=a=>{a.root.updateMatrixWorld(true);const p=n=>a.bones.get(n).getWorldPosition(new T.Vector3()).toArray();return{scale:a.root.scale.toArray(),headScale:a.bones.get('Head').getWorldScale(new T.Vector3()).toArray(),hips:p('Hips'),head:p('Head'),left:p('LeftFoot'),right:p('RightFoot'),weight:a.crouchWeight??null};};
  window.crouchReview={T,r,remote,self,state,sc,scene,cameras,canvas,measure,draw(t,dt,render=true){
   const crouched=t>=.5&&t<2.7,speed=t>=1.5&&t<2.5?1.6:0;
   state.me.crouch=crouched;state.me.vel.set(0,0,-speed);r.flags=crouched?PF.crouch:0;r.crouch=Number(crouched);r.vel.set(0,0,-speed);r.pos.set(0,0,0);r.yaw=0;r.pitch=0;
   self.localTP.anim.root.visible=true;r.rig.anim.root.visible=true;self.updateBody(dt);remote.updateRemotes(dt);
   const result={time:t,crouched,speed,local:measure(self.localTP.anim),remote:measure(r.rig.anim)};
   if(render){const ren=sc.renderer;ren.setScissorTest(true);for(let i=0;i<3;i++){self.localTP.anim.root.visible=i===0;r.rig.anim.root.visible=i!==0;ren.setViewport(i*480,0,480,480);ren.setScissor(i*480,0,480,480);ren.clear();ren.render(scene,cameras[i]);}ren.setScissorTest(false);const ctx=canvas.getContext('2d');ctx.drawImage(ren.domElement,0,0);ctx.fillStyle='#17232f';ctx.fillRect(0,480,1440,32);ctx.fillStyle='white';ctx.font='17px sans-serif';['LOCAL THIRD PERSON','OBSERVER / SIDE','OBSERVER / FRONT'].forEach((n,i)=>ctx.fillText(`${n} / ${t.toFixed(2)}s`,i*480+12,503));}
   return result;
  }};
  for(let i=0;i<120;i++)window.crouchReview.draw(0,1/60,false);
 });
 const result=await page.evaluate(async still=>{
  const r=window.crouchReview,rows=[],shots={},encoded=[];let encoder,error;
  if(!still){encoder=new VideoEncoder({output(c){const d=new Uint8Array(c.byteLength);c.copyTo(d);let s='';for(let i=0;i<d.length;i+=16384)s+=String.fromCharCode(...d.subarray(i,i+16384));encoded.push({data:btoa(s),type:c.type,timestamp:c.timestamp});},error:e=>error=e.message});encoder.configure({codec:'vp8',width:1440,height:512,bitrate:4500000,framerate:30,latencyMode:'realtime'});}
  try{for(let i=0;i<108;i++){
   const capture={9:'stand',20:'lowering',36:'crouch',61:'walk',85:'rising',103:'recovered'}[i];r.draw(i/30,1/60,false);rows.push(r.draw(i/30+1/60,1/60,!still||!!capture));
   if(capture)shots[capture]=r.canvas.toDataURL('image/png').split(',')[1];
   if(encoder){const f=new VideoFrame(r.canvas,{timestamp:Math.round(i*1e6/30),duration:33333});encoder.encode(f,{keyFrame:i%30===0});f.close();while(encoder.encodeQueueSize>8)await new Promise(done=>encoder.addEventListener('dequeue',done,{once:true}));}
   if(error)throw Error(error);
  }if(encoder)await encoder.flush();if(error)throw Error(error);}finally{encoder?.close();}
  return{rows,shots,encoded};
 },still);
 for(const [name,png]of Object.entries(result.shots))await writeFile(path.join(out,name+'.png'),Buffer.from(png,'base64'));
 if(!still)await writeFile(path.join(out,'crouch.webm'),reviewWebM(result.encoded,1440,512,3600));
 if(!baseline){for(const row of result.rows)for(const kind of ['local','remote'])assert(row[kind].headScale.every(x=>Math.abs(x-1)<1e-5),`${kind} head must not squash`);assert(result.rows.some(r=>r.crouched&&r.local.hips[1]<.45&&r.remote.hips[1]<.45));}
 assert.equal(errors.length,0,errors.join('\n'));await writeFile(path.join(out,'poses.json'),JSON.stringify({baseline:!!baseline,rows:result.rows,errors},null,2));console.log(`✓ 108 local/observer poses, unit head scale: ${!baseline}, crouch and recovery rendered`);
}finally{await browser?.close();server.stop();}
