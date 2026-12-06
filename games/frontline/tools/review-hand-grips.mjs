// Actual game FP/TP and both-hand detail snapshots; optional archived assets for comparisons.
import { chromium } from 'playwright-core';
import { startServer } from '../tests/helpers.mjs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const baseline=process.argv.find(a=>a.startsWith('--baseline='))?.slice(11);
const out=path.resolve(process.argv[2]||'/tmp/frontline-grip-review'), ids=(process.argv[3]||'ar,mp5,m870,awm,revolver,akimbo,m249').split(',');
await mkdir(out,{recursive:true});
const server=await startServer(); let browser;
try {
 browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:2080,height:440}});
 if(baseline)await page.route('**/content/characters/*.glb',async route=>{
   const name=path.basename(new URL(route.request().url()).pathname);
   if(name.startsWith('mannequin_'))await route.fulfill({path:path.join(baseline,'before-'+name),contentType:'model/gltf-binary'});
   else await route.continue();
 });
 page.on('pageerror',e=>console.error(e));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
 await page.goto(`http://localhost:${server.port}/?nolock`);
 await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.evaluate(async()=>{
  const T=await import('three'), {TPAnimator,newCharState}=await import('/js/charanim.js');
  const {buildGun}=await import('/js/guns.js'),{WEAPONS}=await import('/shared/weapons.js');
  const sc=await import('/js/scene.js'),state=await import('/js/state.js'),view=await import('/js/viewmodel.js');
  const scene=new T.Scene();scene.background=new T.Color('#566578');scene.add(new T.HemisphereLight(0xffffff,0x444466,2));
  const sun=new T.DirectionalLight(0xffffff,2.7);sun.position.set(3,5,-3);scene.add(sun);
  const camera=new T.PerspectiveCamera(42,520/440,.01,100);camera.position.set(.8,1.42,-1.12);camera.lookAt(0,1.18,-.1);
  sc.renderer.setPixelRatio(1);sc.renderer.setSize(2080,440);sc.renderer.shadowMap.enabled=false;
  sc.vmCam.aspect=520/440;sc.vmCam.updateProjectionMatrix();sc.vmScene.background=new T.Color('#566578');
  const canvas=document.createElement('canvas');canvas.width=2080;canvas.height=472;
  window.r={T,TPAnimator,newCharState,buildGun,WEAPONS,sc,state,view,scene,camera,canvas};
 });
 const stats=[];
 for(const id of ids){
  await page.evaluate(id=>{
   const r=window.r,{state,view}=r,wi=r.WEAPONS.findIndex(w=>w.id===id);r.wi=wi;r.w=r.WEAPONS[wi];
   if(r.a)r.scene.remove(r.a.root);r.a=r.TPAnimator.create();const gun=r.buildGun(id,false,{},false);if(id==='akimbo')gun.twin=r.buildGun(id,false,{},false);
   r.a.setGun(gun);r.scene.add(r.a.root);r.s=r.newCharState();r.s.rifle=true;
   Object.assign(state.wp,{cur:wi,adsT:0,reload:null,drawT:0,sprintT:0,vmKick:0,swayX:0,swayY:0});state.me.yaw=state.me.pitch=0;state.me.onGround=true;state.me.vel.set(0,0,0);
   for(let i=0;i<120;i++){r.a.update(1/60,r.s);view.updateViewmodel(1/60);}
  },id);
  for(const pose of [{name:'idle',ads:0},{name:'ads',ads:1},{name:'reload33',ads:0,f:.33},{name:'reload55',ads:0,f:.55},{name:'reload80',ads:0,f:.8}]){
   const result=await page.evaluate(pose=>{
    const r=window.r,{T,sc,state,view,w}=r;state.wp.cur=r.wi;const ads=w.id==='awm'&&pose.ads ? .85 : pose.ads;r.s.ads=ads;state.wp.adsT=ads;
    r.s.reloadF=pose.f??null;r.s.shell=w.id==='m870';state.wp.reload=pose.f==null?null:{t:pose.f*w.reload,total:w.reload,shell:w.id==='m870',first:true};
    for(let i=0;i<90;i++){r.a.update(1/60,r.s);view.updateViewmodel(1/60);}
    if(!view.guns[r.wi].group.visible)throw Error('Wrong FP weapon in hand review');
    const ren=sc.renderer;ren.setScissorTest(true);
    const render=(col,scene,camera)=>{ren.setViewport(col*520,0,520,440);ren.setScissor(col*520,0,520,440);ren.clear();ren.render(scene,camera);};
    render(0,sc.vmScene,sc.vmCam);render(1,r.scene,r.camera);
    const hands=[];sc.vmScene.traverseVisible(o=>{if(/^(Left|Right)Hand$/.test(o.name)&&o.getWorldScale(new T.Vector3()).length()>.5)hands.push(o);});
    hands.sort((a,b)=>a.getWorldPosition(new T.Vector3()).x-b.getWorldPosition(new T.Vector3()).x);
    for(let i=0;i<2;i++){const h=hands[i],focus=h.getWorldPosition(new T.Vector3()).lerp(h.getObjectByName(h.name.replace('Hand','Middle2')).getWorldPosition(new T.Vector3()),.55);const cam=new T.PerspectiveCamera(36,520/440,.005,20);cam.position.copy(focus).add(new T.Vector3(i===0?-.17:.17,.11,.27));cam.lookAt(focus);render(i+2,sc.vmScene,cam);}
    ren.setScissorTest(false);const ctx=r.canvas.getContext('2d');ctx.drawImage(ren.domElement,0,0);ctx.fillStyle='#192232';ctx.fillRect(0,440,2080,32);ctx.fillStyle='white';ctx.font='18px sans-serif';['FP','TP','LEFT HAND','RIGHT HAND'].forEach((s,i)=>ctx.fillText(`${w.id} / ${w.id==='awm'&&pose.ads?'ADS transition':pose.name} / ${s}`,i*520+12,463));
    const meshes=[];
    for(const [label,scene] of [['fp',sc.vmScene],['tp',r.scene]])scene.traverseVisible(mesh=>{
     if(!mesh.isSkinnedMesh)return;mesh.skeleton.update();const geo=mesh.geometry,js=geo.attributes.skinIndex,ws=geo.attributes.skinWeight,ps=geo.attributes.position;
     const selected=new Set(),weights={};
     for(let i=0;i<ps.count;i++){
      let largest=0,bone;for(let k=0;k<4;k++)if(ws.getComponent(i,k)>largest){largest=ws.getComponent(i,k);bone=mesh.skeleton.bones[js.getComponent(i,k)];}
      if(!/^(Left|Right)(Hand|WristSupport|(?:Thumb|Index|Middle|Ring|Little)[123](?:Support)?)$/.test(bone.name))continue;
      if(bone.getWorldScale(new T.Vector3()).length()<.5)continue;selected.add(i);
      weights[i]=[0,1,2,3].map(k=>[mesh.skeleton.bones[js.getComponent(i,k)].name,+ws.getComponent(i,k).toFixed(4)]).filter(x=>x[1]);
     }
     const posed=new Map(),rest=new Map();for(const i of selected){const p=new T.Vector3().fromBufferAttribute(ps,i);rest.set(i,p.clone());posed.set(i,mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld));}
     const seen=new Set(),edges=[];const index=geo.index;
     for(let k=0;k<index.count;k+=3)for(let j=0;j<3;j++){
      const a=index.getX(k+j),b=index.getX(k+(j+1)%3),key=[a,b].sort((x,y)=>x-y).join(':');if(seen.has(key)||!selected.has(a)||!selected.has(b))continue;seen.add(key);
      const len=rest.get(a).distanceTo(rest.get(b));if(len<.0001)continue;const now=posed.get(a).distanceTo(posed.get(b)),ratio=now/len;
      edges.push({a,b,len,now,ratio,stretch:now-len,rest:[rest.get(a).toArray(),rest.get(b).toArray()],weights:[weights[a],weights[b]]});
     }
     edges.sort((a,b)=>b.ratio-a.ratio);meshes.push({view:label,mesh:mesh.name,edges:edges.slice(0,12),edgeCount:edges.length,over2:edges.filter(x=>x.ratio>2).length});
    });
    return{png:r.canvas.toDataURL('image/png').split(',')[1],stats:{weapon:w.id,pose:pose.name,meshes}};
   },pose);
   await writeFile(path.join(out,`${id}-${pose.name}.png`),Buffer.from(result.png,'base64'));stats.push(result.stats);
   console.log(id,pose.name,result.stats.meshes.map(m=>`${m.view}:${m.over2} edges>2x max=${m.edges[0]?.ratio.toFixed(1)}`).join(' '));
  }
 }
 await writeFile(path.join(out,'surface-stats.json'),JSON.stringify(stats,null,2));
 const assets={};
 for(const name of ['mannequin_thirdperson_v_2','mannequin_viewmodel_v_2']){
  const file=baseline?path.join(baseline,'before-'+name+'.glb'):path.join(root,'content/characters',name+'.glb');
  assets[name]=createHash('sha256').update(await readFile(file)).digest('hex');
 }
 await writeFile(path.join(out,'manifest.json'),JSON.stringify({baseCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),assets,baseline:!!baseline,weapons:ids,poses:['idle','ads','reload33','reload55','reload80'],awmADS:.85},null,2));
}finally{await browser?.close();server.stop();}
