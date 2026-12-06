// Actual FP viewmodel and TP animator, with matched before/after cameras.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {startServer} from '../tests/helpers.mjs';
import {reviewWebM} from '../tests/webm.mjs';
const video=process.argv.includes('--video'),wide=process.argv.includes('--fp-wide'),height=wide?540:520;
const firing=process.argv.includes('--fire'),fireFx=process.argv.includes('--fire-fx');
const out=path.resolve(process.argv[2]||'/tmp/weapon-stances'),baseline=process.argv.find(x=>x.startsWith('--baseline='))?.slice(11);
const ids=(process.argv.find(x=>x.startsWith('--weapons='))?.slice(10)||'akimbo,m249').split(',');
await mkdir(out,{recursive:true});const server=await startServer({BOT_FILL:'0'});let browser;
try{
 browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:1920,height:height+32}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const stanceData=process.argv.find(x=>x.startsWith('--stance-data='))?.slice(14);
 if(stanceData)await page.route('**/content/animations/weapon_stances_v1.json',r=>r.fulfill({path:path.resolve(stanceData),contentType:'application/json'}));
 if(baseline)for(const name of ['charanim.js','charassets.js','charik.js','viewmodel.js','weaponview.js'])await page.route('**/js/'+name,r=>r.fulfill({path:path.join(baseline,name),contentType:'text/javascript'}));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.evaluate(async wide=>{
  const T=await import('three'),{TPAnimator,newCharState}=await import('/js/charanim.js'),{buildGun}=await import('/js/guns.js'),{WEAPONS}=await import('/shared/weapons.js'),{defaultParts}=await import('/js/weaponview.js');
  const muzzle=await import('/js/muzzlefx.js');const sc=await import('/js/scene.js'),state=await import('/js/state.js'),view=await import('/js/viewmodel.js');
  const scene=new T.Scene();scene.background=new T.Color('#46586a');scene.add(new T.HemisphereLight(0xffffff,0x485263,2));const sun=new T.DirectionalLight(0xffe8d1,2.5);sun.position.set(2,4,-3);scene.add(sun);
  const height=wide?540:520,widths=wide?[960,480,480]:[640,640,640],offsets=wide?[0,960,1440]:[0,640,1280];
  const cameras=[[.65,1.3,-1.85],[1.85,1.3,0]].map(p=>{const c=new T.PerspectiveCamera(42,widths[1]/height,.01,100);c.position.set(...p);c.lookAt(0,1.06,-.18);return c;});
  sc.renderer.setPixelRatio(1);sc.renderer.setSize(1920,height);sc.renderer.shadowMap.enabled=false;sc.vmCam.aspect=widths[0]/height;sc.vmCam.updateProjectionMatrix();sc.vmScene.background=new T.Color('#46586a');
  const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=height+32;window.r={T,TPAnimator,newCharState,buildGun,WEAPONS,defaultParts,sc,state,view,muzzle,scene,cameras,canvas,height,widths,offsets};
 },wide);
 const stats=[];
 for(const id of ids){
  await page.evaluate(id=>{const r=window.r,{state,view}=r,wi=r.WEAPONS.findIndex(w=>w.id===id);r.wi=wi;r.w=r.WEAPONS[wi];if(r.a)r.scene.remove(r.a.root);r.a=r.TPAnimator.create();const g=r.buildGun(id,false,r.defaultParts(r.w),false);if(id==='akimbo')g.twin=r.buildGun(id,false,{},false);r.a.setGun(g);r.scene.add(r.a.root);r.s=r.newCharState();r.s.rifle=true;Object.assign(state.wp,{cur:wi,adsT:0,reload:null,drawT:0,sprintT:0,vmKick:0,swayX:0,swayY:0,shots:0,firePrep:null});Object.assign(state.me,{alive:true,yaw:0,pitch:0,onGround:true,crouch:false});state.me.vel.set(0,0,0);for(let i=0;i<120;i++){r.a.update(1/60,r.s);view.updateViewmodel(1/60);}},id);
  const poses=firing?[{name:'idle'},...[0,.05,.1,.18,.25,.48].map(shotTime=>({name:'shot'+shotTime,shotTime})),{name:'ads',ads:1},{name:'ads-shot',ads:1,shotTime:.083}]:[{name:'idle'},{name:'ads',ads:1},{name:'walk',speed:2},{name:'sprint',speed:7,sprint:true},{name:'crouch',crouch:true},{name:'reload33',f:.33},{name:'reload65',f:.65},{name:'reload85',f:.85},{name:'recovered'}];
  for(const pose of poses){
   const result=await page.evaluate(({pose,fireFx})=>{
    const r=window.r,{T,sc,state,view,w}=r;Object.assign(r.s,{ads:pose.ads||0,fwd:pose.speed||0,sprint:!!pose.sprint,crouch:!!pose.crouch,reloadF:pose.f??null,firePrep:null});r.muzzle.clearMuzzleFx();Object.assign(state.wp,{cur:r.wi,adsT:r.s.ads,sprintT:Number(r.s.sprint),sprinting:r.s.sprint,reload:pose.f==null?null:{t:pose.f*w.reload,total:w.reload,shell:false},cooldown:0,firePrep:null});state.me.vel.set(0,0,-r.s.fwd);state.me.crouch=r.s.crouch;
    for(let i=0;i<90;i++){state.wp.bobPhase=i/60*7;r.a.update(1/60,r.s);view.updateViewmodel(1/60);}
    if(pose.shotTime!=null){const lead=pose.ads?0:6;for(let i=0;i<=Math.round(pose.shotTime*60);i++){
     r.muzzle.updateMuzzleFx(1/60);r.s.firePrep=state.wp.firePrep=i<lead?i/lead:null;
     if(i===lead){r.s.shots++;state.wp.shots++;state.wp.vmKick=1;}
     r.a.update(1/60,r.s);view.updateViewmodel(1/60);
     if(fireFx&&i===lead)r.muzzle.myMuzzle(view.muzzleAnchor(),1);r.muzzle.updateMuzzleFx(0);state.wp.vmKick*=Math.exp(-16/60);
    }}
    if(!view.guns[r.wi].group.visible)throw Error('Wrong FP weapon in review');
    const ren=sc.renderer;ren.setScissorTest(true);const render=(i,scene,camera)=>{ren.setViewport(r.offsets[i],0,r.widths[i],r.height);ren.setScissor(r.offsets[i],0,r.widths[i],r.height);ren.clear();ren.render(scene,camera);};render(0,sc.vmScene,sc.vmCam);render(1,r.scene,r.cameras[0]);render(2,r.scene,r.cameras[1]);ren.setScissorTest(false);
    const ctx=r.canvas.getContext('2d');ctx.drawImage(ren.domElement,0,0);ctx.fillStyle='#17232f';ctx.fillRect(0,r.height,1920,32);ctx.fillStyle='white';ctx.font='18px sans-serif';['FIRST PERSON','THIRD PERSON / FRONT','THIRD PERSON / SIDE'].forEach((n,i)=>ctx.fillText(`${w.id} / ${pose.name} / ${n}`,r.offsets[i]+12,r.height+23));
    const bones=Object.fromEntries(['Chest','RightUpperArm','RightForeArm','RightHandGrip','LeftUpperArm','LeftForeArm','LeftHandGrip'].map(n=>[n,r.a.bones.get(n).getWorldPosition(new T.Vector3()).toArray()]));
    return{png:r.canvas.toDataURL('image/png').split(',')[1],stats:{id:w.id,pose:pose.name,bones,gun:r.a.gun.group.matrixWorld.toArray()}};
   },{pose,fireFx});
   await writeFile(path.join(out,`${id}-${pose.name}.png`),Buffer.from(result.png,'base64'));stats.push(result.stats);console.log(id,pose.name);
  }
  if(video){
   const captured=await page.evaluate(async ({firing,fireFx})=>{
    const r=window.r,{sc,state,view,w}=r,encoded=[];let error;
    const encoder=new VideoEncoder({output(c){const d=new Uint8Array(c.byteLength);c.copyTo(d);let s='';for(let i=0;i<d.length;i+=16384)s+=String.fromCharCode(...d.subarray(i,i+16384));encoded.push({data:btoa(s),type:c.type,timestamp:c.timestamp});},error:e=>error=e.message});
    const fps=firing?60:15;
    encoder.configure({codec:'vp8',width:1920,height:r.canvas.height,bitrate:5000000,framerate:fps,latencyMode:'realtime'});
    const duration=firing?9:11+w.reload,frames=Math.ceil(duration*fps);let shot=0;
    try{for(let i=0;i<frames;i++){
     let label='READY';
     for(let sub=0;sub<60/fps;sub++){
      const t=i/fps+sub/60;
      let ads=t>=2&&t<4?Math.min(1,(t-2)/.3):t>=4?Math.max(0,1-(t-4)/.3):0;
      let sprint=t>=6&&t<8,speed=t>=4&&t<6?2:sprint?7:0,f=t>=10&&t<=10+w.reload?(t-10)/w.reload:null;
      let firePrep=null;let shots=t>=2.5?Math.min(3,Math.floor((t-2.5)/(w.id==='revolver'?.5:.18))+1):0;
      label=f!==null?'RELOAD':t>=10+w.reload?'RECOVERED':t>=8?'CROUCH':sprint?'SPRINT CARRY':t>=4?'WALK':t>=2?'AIM + FIRE':'READY';
      if(firing){
       ads=t>=3.2&&t<4.6?Math.min(1,(t-3.2)/.2):t>=4.6?Math.max(0,1-(t-4.6)/.2):0;
       sprint=false;speed=t>=5&&t<6?2:0;f=t>=6.5&&t<7.25?(t-6.5)/w.reload:null;
       const start=[.8,1.3,1.8,7.8].find(time=>t+1e-6>=time&&t<time+.1-1e-6);firePrep=start===undefined?null:(t-start)/.1;
       shots=[.9,1.4,1.9,3.65,4.15,7.9].filter(time=>t+1e-6>=time).length;
       label=f!==null?'RELOAD':t>=7.25&&t<7.8?'CANCEL / RECOVER':ads>0?'ADS FIRE':speed?'WALK':t>=.8&&t<2.3||t>=7.8&&t<8.3?'HIP FIRE':'READY';
      }
      r.muzzle.updateMuzzleFx(1/60);const fired=shots>shot;
      Object.assign(r.s,{ads,sprint,fwd:speed,crouch:!firing&&t>=8&&t<10,reloadF:f,shots,firePrep});
      Object.assign(state.wp,{cur:r.wi,adsT:ads,sprintT:(state.wp.sprintT||0)+(Number(sprint)-(state.wp.sprintT||0))*(1-Math.exp(-1/60/.12)),sprinting:sprint,reload:f===null?null:{t:f*w.reload,total:w.reload,shell:false},drawT:0,shots,firePrep,bobPhase:t*7});
      if(shots>shot)state.wp.vmKick=.65;else state.wp.vmKick*=Math.exp(-12/60);shot=shots;
      state.me.vel.set(0,0,-speed);state.me.crouch=r.s.crouch;r.a.update(1/60,r.s);view.updateViewmodel(1/60);
      if(fireFx&&fired)r.muzzle.myMuzzle(view.muzzleAnchor(),1);r.muzzle.updateMuzzleFx(0);
     }
     if(!view.guns[r.wi].group.visible)throw Error('Wrong FP weapon in video');
     const ren=sc.renderer;ren.setScissorTest(true);const render=(j,scene,camera)=>{ren.setViewport(r.offsets[j],0,r.widths[j],r.height);ren.setScissor(r.offsets[j],0,r.widths[j],r.height);ren.clear();ren.render(scene,camera);};render(0,sc.vmScene,sc.vmCam);render(1,r.scene,r.cameras[0]);render(2,r.scene,r.cameras[1]);ren.setScissorTest(false);
     const ctx=r.canvas.getContext('2d');ctx.drawImage(ren.domElement,0,0);ctx.fillStyle='#17232f';ctx.fillRect(0,r.height,1920,32);ctx.fillStyle='white';ctx.font='18px sans-serif';['FIRST PERSON','THIRD PERSON / FRONT','THIRD PERSON / SIDE'].forEach((n,j)=>ctx.fillText(`${w.id} / ${label} / ${n}`,r.offsets[j]+12,r.height+23));
     const frame=new VideoFrame(r.canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});encoder.encode(frame,{keyFrame:i%fps===0});frame.close();
     while(encoder.encodeQueueSize>6)await new Promise(done=>encoder.addEventListener('dequeue',done,{once:true}));if(error)throw Error(error);
    }await encoder.flush();if(error)throw Error(error);}finally{encoder.close();}
    return{encoded,duration:frames/fps};
   },{firing,fireFx});
   await writeFile(path.join(out,id+'.webm'),reviewWebM(captured.encoded,1920,height+32,captured.duration*1000));console.log(id,'video');
  }

 }
 if(errors.length)throw Error(errors.join('\n'));await writeFile(path.join(out,'poses.json'),JSON.stringify({stats,errors},null,2));
}finally{await browser?.close();server.stop();}
