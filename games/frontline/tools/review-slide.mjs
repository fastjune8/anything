// Render the actual observer/remotes.js path, with three views of the same pose.
import { chromium } from 'playwright-core';
import { startServer } from '../tests/helpers.mjs';
import { reviewWebM } from '../tests/webm.mjs';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import path from 'node:path';
const out=path.resolve(process.argv[2]||'/tmp/frontline-slide-review');
const baseline=process.argv.find(v=>v.startsWith('--baseline='))?.slice(11);
const still=process.argv.includes('--still');
const weapon=process.argv.find(v=>v.startsWith('--weapon='))?.slice(9)||'ar';
await mkdir(out,{recursive:true});const server=await startServer({BOT_FILL:'0'});let browser;
try {
 browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:1440,height:512}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 if(baseline)for(const name of ['charanim.js','charassets.js','remotes.js','selfview.js'])await page.route('**/js/'+name,r=>r.fulfill({path:path.join(baseline,name),contentType:'text/javascript'}));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
 await page.goto(`http://localhost:${server.port}/?nolock`);
 await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.evaluate(async weapon=>{
  const T=await import('three'),remote=await import('/js/remotes.js'),sc=await import('/js/scene.js'),{PF}=await import('/shared/sim/config.js'),{WEAPONS}=await import('/shared/weapons.js');
  const r=remote.addRemote({id:'slide-review',name:'Slide review',alive:true,team:0});r.hasPos=true;r.introT=1;r.weapon=WEAPONS.findIndex(w=>w.id===weapon);
  const scene=new T.Scene();scene.background=new T.Color('#536170');scene.add(new T.HemisphereLight(0xffffff,0x353c4b,2.2));
  const sun=new T.DirectionalLight(0xffeed8,2.5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.1,far:12});sun.shadow.bias=-.0002;sun.shadow.normalBias=.015;scene.add(sun,sun.target);
  const floor=new T.Mesh(new T.PlaneGeometry(120,120),new T.MeshStandardMaterial({color:'#364451',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.015;floor.receiveShadow=true;scene.add(floor);
  const grid=new T.GridHelper(120,120,'#7890a0','#556575');grid.position.y=-.012;scene.add(grid);scene.add(r.rig.anim.root);
  const cameras=[[0,1.2,-3.1],[3.1,1.1,0],[2.5,1.4,2.7]].map(p=>{const c=new T.PerspectiveCamera(42,1,.02,100);c.userData.offset=new T.Vector3(...p);return c;});
  sc.renderer.setPixelRatio(1);sc.renderer.setSize(1440,480);sc.renderer.shadowMap.enabled=true;sc.renderer.shadowMap.type=T.PCFSoftShadowMap;sc.renderer.shadowMap.autoUpdate=false;
  const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=512;
  window.slideReview={T,remote,sc,PF,r,scene,cameras,canvas,time:0,z:0,draw(t,dt,render=true){
   const sliding=t>=.6&&t<1.5, speed=t<.6?7:sliding?9.6-(t-.6)*3.5:5;
   this.time=t;this.z-=speed*dt;r.pos.set(0,0,this.z);r.vel.set(0,0,-speed);r.yaw=0;r.pitch=0;
   sun.position.copy(r.pos).add(new T.Vector3(3,5,-3));sun.target.position.copy(r.pos).add(new T.Vector3(0,.6,0));
   r.flags=sliding?PF.slide|PF.crouch:t<.6?PF.sprint:0;
   r.crouch+=(Number(sliding)-r.crouch)*(1-Math.exp(-dt*14));sc.camera.position.copy(r.pos).add(new T.Vector3(2,1,-2));
   remote.updateRemotes(dt);r.rig.anim.root.updateMatrixWorld(true);
   if(render){
   const renderer=sc.renderer;renderer.shadowMap.needsUpdate=true;renderer.setScissorTest(true);
   for(let i=0;i<3;i++){const c=cameras[i];c.position.copy(r.pos).add(c.userData.offset);c.lookAt(r.pos.x,r.pos.y+.78,r.pos.z);renderer.setViewport(i*480,0,480,480);renderer.setScissor(i*480,0,480,480);renderer.clear();renderer.render(scene,c);}
   renderer.setScissorTest(false);const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);ctx.fillStyle='#182331';ctx.fillRect(0,480,1440,32);ctx.fillStyle='#edf4ff';ctx.font='17px sans-serif';
   ['FRONT','SIDE','REAR'].forEach((name,i)=>ctx.fillText(`${name} / ${t.toFixed(2)}s / ${sliding?'SLIDE':t<.6?'RUN':'RECOVER'}`,i*480+12,503));
   }
   const joints={};for(const name of ['Hips','Head','LeftLowerLeg','LeftFoot','RightLowerLeg','RightFoot'])joints[name]=r.rig.anim.bones.get(name).getWorldPosition(new T.Vector3()).sub(r.pos).toArray();
   return {time:t,sliding,slideWeight:r.rig.anim.slideWeight??null,rootRotation:r.rig.anim.root.rotation.toArray(),joints};
  }};
  for(let i=0;i<90;i++)window.slideReview.draw(0,1/60,false);
  window.slideReview.z=0;
 },weapon);
 const result=await page.evaluate(async still=>{
  const r=window.slideReview,stats=[],shots={},encoded=[];let encoder,error;
  if(!still){encoder=new VideoEncoder({output(chunk){const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);let s='';for(let i=0;i<data.length;i+=16384)s+=String.fromCharCode(...data.subarray(i,i+16384));encoded.push({data:btoa(s),type:chunk.type,timestamp:chunk.timestamp});},error:e=>{error=e.message;}});encoder.configure({codec:'vp8',width:1440,height:512,bitrate:4500000,framerate:30,latencyMode:'realtime'});}
  try{
   for(let i=0;i<90;i++){
    const capture=[15,20,24,30,39,47,52,60].includes(i);
    r.draw(i/30,1/60,false);const row=r.draw(i/30+1/60,1/60,!still||capture);stats.push(row);
    if(capture)shots[String(i).padStart(3,'0')]=r.canvas.toDataURL('image/png').split(',')[1];
    if(encoder){const frame=new VideoFrame(r.canvas,{timestamp:Math.round(i*1000000/30),duration:Math.round(1000000/30)});encoder.encode(frame,{keyFrame:i%30===0});frame.close();while(encoder.encodeQueueSize>8)await new Promise(done=>encoder.addEventListener('dequeue',done,{once:true}));}
    if(error)throw Error(error);
   }
   if(encoder)await encoder.flush();if(error)throw Error(error);
  }finally{encoder?.close();}
  return {stats,shots,encoded};
 },still);
 for(const [name,data] of Object.entries(result.shots))await writeFile(path.join(out,weapon+'-'+name+'.png'),Buffer.from(data,'base64'));
 await writeFile(path.join(out,weapon+'-poses.json'),JSON.stringify(result.stats,null,2));
 if(!still)await writeFile(path.join(out,weapon+'.webm'),reviewWebM(result.encoded,1440,512,3000));
 if(errors.length)throw Error(errors.join('\n'));
 const asset=JSON.parse(await readFile(new URL('../content/animations/mannequin_slide_v1.json',import.meta.url),'utf8'));
 await writeFile(path.join(out,'manifest.json'),JSON.stringify({baseline:!!baseline,weapon,character:asset.character,modelSHA256:asset.sourceSHA256,view:'actual remotes.js observer path',fps:30,frames:90},null,2));
 console.log(`Rendered ${weapon}: 90 observer frames, 8 key poses${still?'':' and 3-second video'}`);
}finally{await browser?.close();server.stop();}
