// Deterministic real-game FP/TP renders, followed by a live server/input check.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../tests/helpers.mjs';
const out=path.resolve(process.argv[2]||'/tmp/highnoon-review');await mkdir(out,{recursive:true});
const legacy=process.argv.includes('--legacy-skin');
const data=await mkdtemp(path.join(tmpdir(),'highnoon-review-'));
await writeFile(path.join(data,'accounts.json'),JSON.stringify([{id:1,token:'highnoon-review',name:'HighNoon',tag:'2222',created:1,xp:0,level:1,coins:0,owned:['desperado'],skins:{awm:'desperado'},stats:{playSec:0,matches:0,wins:0,losses:0,draws:0,kills:0,deaths:0,assists:0,caps:0,weapons:{}},friends:[],requests:[],loadout:null,outfit:null}]));
const server=await startServer({BOT_FILL:'0',PERSIST:'on',DATA_DIR:data});let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:1440,height:540}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 if(legacy)await page.route('**/content/guns/sr_highnoon_v_1.glb',route=>route.fulfill({path:fileURLToPath(new URL('../content/gunskins/sr_desperado_v_1.glb',import.meta.url)),contentType:'model/gltf-binary'}));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;localStorage.setItem('fd_token','highnoon-review');localStorage.setItem('fd_gunskin',JSON.stringify({awm:'desperado'}));});
 await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>window.__g?.lobby.me,null,{polling:100,timeout:60000});
 await page.evaluate(async()=>{
  const T=await import('three'),{TPAnimator,newCharState}=await import('/js/charanim.js'),{buildGun}=await import('/js/guns.js');
  const sc=await import('/js/scene.js'),state=await import('/js/state.js'),view=await import('/js/viewmodel.js'),{WEAPONS}=await import('/shared/weapons.js');
  const wi=WEAPONS.findIndex(w=>w.id==='awm'),w=WEAPONS[wi],scene=new T.Scene();scene.background=new T.Color('#344356');scene.environment=sc.vmScene.environment;
  const {dressSkin}=await import('/js/gunskinmodels.js');dressSkin(view.guns[wi].group,'desperado');
  scene.add(new T.HemisphereLight(0xe8f3ff,0x56516a,2));const sun=new T.DirectionalLight(0xfff5e1,2.6);sun.position.set(3,5,-3);scene.add(sun);
  const a=TPAnimator.create(),g=buildGun('awm',false,{},false),s=newCharState();dressSkin(g.group,'desperado');a.setGun(g);scene.add(a.root);s.rifle=true;
  const camera=new T.PerspectiveCamera(42,480/540,.01,200);camera.position.set(.95,1.4,-1.4);camera.lookAt(0,1.2,-.12);
  sc.renderer.setPixelRatio(1);sc.renderer.setSize(1440,540);sc.renderer.shadowMap.enabled=false;
  sc.vmCam.aspect=960/540;sc.vmCam.updateProjectionMatrix();sc.vmScene.background=new T.Color('#344356');
  Object.assign(state.wp,{cur:wi,adsT:0,reload:null,drawT:0,sprintT:0,vmKick:0,swayX:0,swayY:0,cooldown:0});state.me.alive=true;state.me.onGround=true;state.me.vel.set(0,0,0);
  const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=572;
  window.hn={T,sc,state,view,scene,camera,a,g,s,w,wi,canvas};
 });
 const cases=[{name:'idle'},{name:'walk',speed:3},{name:'sprint',speed:7,sprint:1},{name:'ads-transition',ads:.85},
  ...[.15,.27,.33,.55,.64,.8,.9].map(f=>({name:'reload-'+Math.round(f*100),f})),
  {name:'cycle-open',cycle:.45},{name:'cycle-return',cycle:.8},{name:'cancel'},{name:'draw',draw:.2}];
 const report={legacySkin:legacy,poses:[],errors};
 for(const c of cases.filter(c=>!legacy||['idle','reload-33','reload-80'].includes(c.name))) {
  const r=await page.evaluate(c=>{
   const h=window.hn,{sc,state,view,w,a,g,s}=h;const speed=c.speed||0;
   if(!c.legacy&&(view.guns[h.wi].model!=='sr_highnoon_v_1'||g.model!=='sr_highnoon_v_1'))throw new Error('Both review views must use High Noon');
   state.me.vel.set(0,0,-speed);Object.assign(state.wp,{adsT:c.ads||0,sprintT:c.sprint||0,drawT:c.draw||0,vmKick:0,reload:c.f==null?null:{t:c.f*w.reload,total:w.reload,shell:false},cooldown:c.cycle==null?0:60/w.rpm-c.cycle*1.15});
   Object.assign(s,{ads:c.ads||0,sprint:!!c.sprint,fwd:speed,reloadF:c.f??null});
   if(c.cycle!=null){g.cycleBlocked=false;view.guns[h.wi].cycleBlocked=false;}
   for(let i=0;i<90;i++){if(c.cycle!=null)a.fireT=c.cycle*1.15-1/60;a.update(1/60,s);view.updateViewmodel(1/60);}
   const ren=sc.renderer;ren.info.reset();ren.setScissorTest(true);
   const render=(x,width,scene,cam)=>{ren.setViewport(x,0,width,540);ren.setScissor(x,0,width,540);ren.clear();ren.render(scene,cam);};
   render(0,960,sc.vmScene,sc.vmCam);render(960,480,h.scene,h.camera);ren.setScissorTest(false);
   const ctx=h.canvas.getContext('2d');ctx.drawImage(ren.domElement,0,0);ctx.fillStyle='#14202d';ctx.fillRect(0,540,1440,32);ctx.font='18px sans-serif';ctx.fillStyle='white';ctx.fillText(`HIGH NOON / ${c.name} / game FP`,16,562);ctx.fillText('game TP',980,562);
   const parts={};g.animRoot.traverse(o=>{if(o.isMesh)parts[o.name]={visible:o.visible,scale:o.scale.toArray(),skinned:!!o.isSkinnedMesh};});
   const contact={};
   if(!c.legacy && [ .27,.55 ].includes(c.f))for(const mode of ['FP','TP']){
     const gun=mode==='FP'?view.guns[h.wi]:g, bones=new Map();
     if(mode==='FP')sc.vmScene.traverseVisible(o=>{if(o.name)bones.set(o.name,o);});
     else for(const [name,bone] of a.bones)bones.set(name,bone);
     const local=p=>gun.mag.worldToLocal(p), pads={};
     for(const finger of ['Index','Middle','Ring','Little','Thumb'])pads[finger]=local(bones.get('Left'+finger+'3').localToWorld(new h.T.Vector3(0,finger==='Thumb'?.017:.015,0))).toArray();
     const anchor=gun.mag.localToWorld(new h.T.Vector3(...gun.reloadRig.magazineContact.userData.anchor));
     contact[mode]={palmError:anchor.distanceTo(bones.get(mode==='FP'?'ViewmodelLeftGrip':'LeftHandGrip').getWorldPosition(new h.T.Vector3())),pads};
   }
   return{png:h.canvas.toDataURL('image/png').split(',')[1],pose:{...c,models:[view.guns[h.wi].model,g.model],parts,contact,drawCalls:ren.info.render.calls,triangles:ren.info.render.triangles}};
  },{...c,legacy});
  await writeFile(path.join(out,c.name+'.png'),Buffer.from(r.png,'base64'));report.poses.push(r.pose);console.log('render',c.name);
  for(const [mode,contact] of Object.entries(r.pose.contact)){
    assert(contact.palmError<.012,`${mode} palm must retain magazine contact: ${contact.palmError}`);
    for(const finger of ['Index','Middle','Ring','Little'])assert(contact.pads[finger][2]<-.042 && contact.pads[finger][2]>-.061,`${mode} ${finger} pad must wrap the magazine surface: ${contact.pads[finger]}`);
    assert(contact.pads.Thumb[0]<-.030 && contact.pads.Thumb[0]>-.050,`${mode} thumb must stay outside the near side`);
  }
 }
 if(!legacy){report.culling=await page.evaluate(()=>{
  const {T,sc,scene,camera,g}=window.hn,rows=[];const rendered=new Set();
  g.animRoot.traverse(o=>{if(o.isMesh){const previous=o.onBeforeRender;o.onBeforeRender=function(...args){rendered.add(o.name);previous.apply(this,args);};}});
  for(const distance of [.8,3,18,40])for(const angle of [0,Math.PI*.5,Math.PI,Math.PI*1.5]) {
   const focus=g.group.getWorldPosition(new T.Vector3());camera.position.copy(focus).add(new T.Vector3(Math.sin(angle)*distance,.2,Math.cos(angle)*distance));camera.lookAt(focus);
   rendered.clear();sc.renderer.setViewport(0,0,1440,540);sc.renderer.render(scene,camera);rows.push({distance,angle,rendered:rendered.has('body'),parts:[...rendered]});
  }
  return rows;
 });
 assert(report.culling.every(r=>r.rendered),'Rigid body must survive near/far/orbit culling');}
 if(!legacy)assert(report.culling.filter(r=>r.distance>=3).every(r=>['body','part_mag','part_bolt','part_scope','ornament_chain','ornament_sling','fx_embers'].every(n=>r.parts.includes(n))),'All seven visible parts survive mid/far culling');
 assert.equal(errors.length,0,errors.join('\n'));
 await page.close();
 // A normal browser session: loadout, server state, predicted shot events and HUD.
 if(!legacy){const live=await browser.newPage({viewport:{width:960,height:540}});live.on('pageerror',e=>errors.push(e.message));
 await live.addInitScript(()=>{localStorage.setItem('fd_token','highnoon-review');localStorage.setItem('fd_gunskin',JSON.stringify({awm:'desperado'}));});
 await live.goto(`http://localhost:${server.port}/?nolock`);await live.waitForFunction(()=>window.__g?.lobby.me,null,{timeout:60000});
 await live.click('#nav [data-pg="locker"]');await live.click('#wList .w:has-text("롱보우 저격소총")');
 await live.click('#nav [data-pg="play"]');await live.click('#modes .mode:has-text("개인전")');await live.click('#join');
 await live.waitForFunction(()=>window.__g?.joined&&window.__g.me.alive,null,{timeout:60000});
 await live.evaluate(()=>window.__g.teleport(-35.62,0,-17.04,Math.PI));
 await live.waitForFunction(()=>window.__g.vmGuns[window.__g.cur]?.model==='sr_highnoon_v_1',null,{timeout:15000});
 await live.evaluate(async()=>{
  const {wp}=await import('/js/state.js'),{muzzleAnchor}=await import('/js/viewmodel.js'),T=await import('three');window.highnoonEvents=[];let shots=wp.shots;
  setInterval(()=>{if(wp.shots===shots)return;shots=wp.shots;const gun=window.__g.vmGuns[window.__g.cur],anchor=muzzleAnchor();if(gun.rigidParts)window.highnoonEvents.push({n:shots,error:anchor.getWorldPosition(new T.Vector3()).distanceTo(gun.group.localToWorld(new T.Vector3(0,gun.barrelY,gun.muzzleZ)))});},16);
 });
 await live.screenshot({path:path.join(out,'game-idle.png')});
 await live.evaluate(()=>window.__g.input({ads:true}));
 await live.waitForFunction(()=>document.querySelector('#scope').style.display!=='none',null,{timeout:15000});
 await live.screenshot({path:path.join(out,'game-scoped.png')});await live.evaluate(()=>window.__g.input({ads:false}));
 report.live={shots:[]};
 for(let i=0;i<3;i++) {
  const n=await live.evaluate(()=>window.__g.me.ps.fireN);await live.evaluate(()=>window.__g.input({fire:true}));
  await live.waitForFunction(n=>window.__g.me.ps.fireN>n,n,{timeout:15000});await live.evaluate(()=>window.__g.input({fire:false}));
  report.live.shots.push(await live.evaluate(()=>({fireN:window.__g.me.ps.fireN,ammo:window.__g.me.ps.w[0].ammo})));
  await live.waitForFunction(()=>window.__g.me.ps.w[0].cd<=.001,null,{timeout:10000});
  console.log('live shot',i+1);
 }
 await live.evaluate(()=>window.__g.input({reload:true}));
 await live.waitForFunction(()=>window.__g.me.ps.w[0].rl>0,null,{timeout:15000});
 await live.screenshot({path:path.join(out,'game-reload.png')});
 await live.evaluate(()=>window.__g.input({slot:1}));await live.waitForFunction(()=>window.__g.slot===1,null,{timeout:10000});
 await live.evaluate(()=>window.__g.input({slot:0}));await live.waitForFunction(()=>window.__g.slot===0,null,{timeout:10000});
 await live.evaluate(()=>window.__g.input({reload:true}));
 await live.waitForFunction(()=>window.__g.me.ps.w[0].ammo===5,null,{timeout:20000});
 report.live.final=await live.evaluate(()=>({ammo:window.__g.me.ps.w[0].ammo,model:window.__g.vmGuns[window.__g.cur].model,magVisible:window.__g.vmGuns[window.__g.cur].mag.visible}));
 report.live.events=await live.evaluate(()=>window.highnoonEvents);
 assert(report.live.events.length>=3&&report.live.events.every(e=>e.error<1e-6),'Shot FX must originate at the model muzzle');
 assert(report.live.final.magVisible);assert.equal(errors.length,0,errors.join('\n'));
 }
 await writeFile(path.join(out,'verification.json'),JSON.stringify(report,null,2)+'\n');
 console.log(legacy?'✓ Legacy skin comparison rendered':'✓ Live game: High Noon loadout, scope, three shot events, reload cancel/switch/reload, no browser errors');
}finally{await browser?.close();server.stop();await rm(data,{recursive:true,force:true});}
