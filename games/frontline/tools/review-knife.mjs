// Current mannequin, actual local TP update and FP viewmodel; matched review cameras.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {startServer} from '../tests/helpers.mjs';
import {reviewWebM} from '../tests/webm.mjs';
const out=path.resolve(process.argv[2]||'/tmp/fang-review');
await mkdir(out,{recursive:true});
const server=await startServer({BOT_FILL:'0'});let browser;
try {
 browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:1920,height:432}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
 await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.evaluate(async()=>{
  const T=await import('three'),sc=await import('/js/scene.js'),state=await import('/js/state.js'),view=await import('/js/viewmodel.js'),body=await import('/js/selfview.js'),{rpos}=await import('/js/predict.js'),{WEAPONS}=await import('/shared/weapons.js');
  const wi=WEAPONS.findIndex(w=>w.id==='knife');
  Object.assign(state.wp,{cur:wi,adsT:0,reload:null,drawT:0,sprintT:0,sprinting:false,vmKick:0,swayX:0,swayY:0,shots:0,swing:0,bobPhase:0});
  Object.assign(state.me,{alive:true,yaw:0,pitch:0,onGround:true,crouch:false,slide:0,stunT:0});state.me.vel.set(0,0,0);rpos.set(0,0,0);
  const scene=new T.Scene();scene.background=new T.Color('#46586a');scene.add(new T.HemisphereLight(0xffffff,0x485263,2));const sun=new T.DirectionalLight(0xffe8d1,2.5);sun.position.set(2,4,-3);scene.add(sun);
  const a=body.localTP.anim;scene.add(a.root);a.root.visible=true;
  const cameras=[[.65,1.25,-1.8],[1.8,1.25,0]].map(p=>{const c=new T.PerspectiveCamera(44,640/400,.01,100);c.position.set(...p);c.lookAt(0,1.05,-.12);return c;});
  sc.renderer.setPixelRatio(1);sc.renderer.setSize(1920,400);sc.renderer.shadowMap.enabled=false;sc.vmCam.aspect=640/400;sc.vmCam.updateProjectionMatrix();sc.vmScene.background=new T.Color('#46586a');
  const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=432;
  const step=(dt=1/60)=>{state.wp.cur=wi;body.updateBody(dt);view.updateViewmodel(dt);a.root.updateMatrixWorld(true);sc.vmScene.updateMatrixWorld(true);};
  const render=(label,detail=false,save=true)=>{
   const ren=sc.renderer;ren.setScissorTest(true);
   const width=canvas.width/3,height=canvas.height-32;
   const draw=(i,s,c)=>{ren.setViewport(i*width,0,width,height);ren.setScissor(i*width,0,width,height);ren.clear();ren.render(s,c);};
   if(detail){
    for(let i=0;i<3;i++){
     const gun=i===0?view.guns[wi]:a.gun,q=gun.group.getWorldQuaternion(new T.Quaternion());
     const focus=gun.group.localToWorld(new T.Vector3(0,0,-.015));
     const c=new T.PerspectiveCamera(32,640/400,.005,20);c.up.copy(new T.Vector3(0,0,1).applyQuaternion(q));
     c.position.copy(focus).add(new T.Vector3(i===2?.24:-.24,.22,.07).applyQuaternion(q));c.lookAt(focus);draw(i,i===0?sc.vmScene:scene,c);
    }
   }else{draw(0,sc.vmScene,sc.vmCam);draw(1,scene,cameras[0]);draw(2,scene,cameras[1]);}
   ren.setScissorTest(false);const ctx=canvas.getContext('2d');ctx.drawImage(ren.domElement,0,0);ctx.fillStyle='#17232f';ctx.fillRect(0,height,canvas.width,32);ctx.fillStyle='white';ctx.font='16px sans-serif';['FP','TP FRONT','TP SIDE'].forEach((n,i)=>ctx.fillText(`FANG / ${label} / ${n}${detail?' HAND':''}`,i*width+12,height+23));
   return save?canvas.toDataURL('image/png').split(',')[1]:null;
  };
  window.r={T,sc,state,view,body,a,scene,cameras,canvas,wi,step,render};for(let i=0;i<120;i++)step();
 });
 const stats=[];
 const capture=async(name,detail=false)=>{
  const result=await page.evaluate(({name,detail})=>{const r=window.r;r.step(0);if(name==='idle')for(let i=0;i<120;i++)r.step();if(!r.view.guns[r.wi].group.visible)throw Error('Wrong FP weapon');return{png:r.render(name,detail),hand:r.a.bones.get('RightHandGrip').matrixWorld.toArray(),knife:r.a.gun.group.matrixWorld.toArray()};},{name,detail});
  await writeFile(path.join(out,name+'.png'),Buffer.from(result.png,'base64'));stats.push({name,hand:result.hand,knife:result.knife});console.log(name);
 };
 await capture('idle');await capture('idle-grip',true);
 for(const [cut,name] of [[0,'horizontal'],[1,'rising']]){
  await page.evaluate(cut=>{const r=window.r;r.state.wp.swing=0;for(let i=0;i<45;i++)r.step();r.state.wp.meleeCut=cut;r.state.wp.shots++;},cut);
  let t=0;for(const target of [.05,.0833,.1458,.2083,.3125,.5]){
   await page.evaluate(({t,target})=>{const r=window.r;while(t<target-1e-7){const dt=Math.min(1/120,target-t);t+=dt;r.state.wp.swing=Math.max(0,1-t*3.2);r.step(dt);}},{t,target});t=target;await capture(name+'-'+target);
  }
 }
 for(const pose of [{name:'walk',speed:2},{name:'sprint',speed:7,sprint:true},{name:'crouch',crouch:true},{name:'recovered'}]){
  await page.evaluate(p=>{const r=window.r;Object.assign(r.state.wp,{sprintT:p.sprint?1:0,sprinting:!!p.sprint,swing:0});r.state.me.vel.set(0,0,-(p.speed||0));r.state.me.crouch=!!p.crouch;for(let i=0;i<90;i++){r.state.wp.bobPhase=i/60*7;r.step();}},pose);await capture(pose.name);
 }
 if(process.argv.includes('--video')){
  const captured=await page.evaluate(async()=>{
   const r=window.r,{state,sc,canvas}=r,encoded=[];let error;
   const {nextKnifeCut}=await import('/shared/knifecombo.js');let next=0,last=-Infinity;
   const attacks=[1,1.6,2.2,2.8,4.6,5.2,5.8,6.4].map(at=>{const cut=nextKnifeCut(next,at-last);next=1-cut;last=at;return{at,cut};});
   canvas.width=1440;canvas.height=332;sc.renderer.setSize(1440,300);
   Object.assign(state.wp,{swing:0,shots:0,sprintT:0,sprinting:false});state.me.crouch=false;state.me.vel.set(0,0,0);for(let i=0;i<90;i++)r.step();
   const encoder=new VideoEncoder({output(c){const d=new Uint8Array(c.byteLength);c.copyTo(d);let s='';for(let i=0;i<d.length;i+=16384)s+=String.fromCharCode(...d.subarray(i,i+16384));encoded.push({data:btoa(s),type:c.type,timestamp:c.timestamp});},error:e=>error=e.message});
   encoder.configure({codec:'vp8',width:1440,height:332,bitrate:3000000,framerate:30,latencyMode:'realtime'});
   try{for(let frame=0;frame<252;frame++){
    let label='READY';
    for(let sub=0;sub<2;sub++){
     const t=frame/30+sub/60,shots=attacks.filter(a=>t>=a.at),age=shots.length?t-shots.at(-1).at:Infinity,sprint=t>=5&&t<6,speed=t>=2&&t<3?2:sprint?7:0;
     Object.assign(state.wp,{shots:shots.length,meleeCut:shots.at(-1)?.cut??0,swing:Math.max(0,1-age*3.2),sprinting:sprint,sprintT:state.wp.sprintT+(Number(sprint)-state.wp.sprintT)*(1-Math.exp(-1/60/.12)),bobPhase:t*7});state.me.vel.set(0,0,-speed);state.me.crouch=t>=6&&t<7;r.step();
     label=age<.3125?(state.wp.meleeCut?'RISING':'HORIZONTAL')+(t>=4.6&&t<4.92?' / RESET':''):t>=7?'RECOVERED':t>=3.2&&t<4.6?'PAUSE / RESET AFTER 1.2s':t>=6?'CROUCH':sprint?'SPRINT':t>=2&&t<3?'WALK':'READY';
    }
    r.render(label,false,false);const f=new VideoFrame(canvas,{timestamp:Math.round(frame*1e6/30),duration:33333});encoder.encode(f,{keyFrame:frame%30===0});f.close();
    while(encoder.encodeQueueSize>6)await new Promise(done=>encoder.addEventListener('dequeue',done,{once:true}));if(error)throw Error(error);
   }await encoder.flush();if(error)throw Error(error);}finally{encoder.close();}
   return encoded;
  });
  await writeFile(path.join(out,'fang.webm'),reviewWebM(captured,1440,332,8400));console.log('video');
 }
 if(errors.length)throw Error(errors.join('\n'));
 await writeFile(path.join(out,'poses.json'),JSON.stringify({stats,errors},null,2));
} finally {await browser?.close();server.stop();}
