import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from '../tests/helpers.mjs';
import { parseGlb,readAccessor } from './validate_garment.mjs';
const out=path.resolve(process.argv[2]||'/tmp/highnoon-review'),source=process.argv[3]||'/Users/ggrim/Documents/Codex/2026-12-03/new-chat-7/outputs/HighNoon_WebGame/HighNoon_Web.glb';
await mkdir(out,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex');
function audit(buffer) {
 const g=parseGlb(buffer),d=g.json;let tris=0,badNormals=0;const uvs=[];
 for(const m of d.meshes)for(const p of m.primitives){
  const idx=readAccessor(g,p.indices),uv=readAccessor(g,p.attributes.TEXCOORD_0),v=readAccessor(g,p.attributes.POSITION),n=readAccessor(g,p.attributes.NORMAL);tris+=idx.length/3;
  for(let i=0;i<idx.length;i+=3){
   const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3,ab=[0,1,2].map(k=>v[b+k]-v[a+k]),ac=[0,1,2].map(k=>v[c+k]-v[a+k]);
   const normal=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]],len=Math.hypot(...normal);
   for(let k=0;k<3;k++){const vi=idx[i+k];uvs.push(`${uv[vi*2].toFixed(5)},${uv[vi*2+1].toFixed(5)}`);if(normal.reduce((s,x,j)=>s+x*n[vi*3+j],0)/len<-.05)badNormals++;}
  }
 }
 const images=d.images.map(image=>{const v=d.bufferViews[image.bufferView],b=g.bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);return{bytes:b.length,sha256:hash(b)};});
 return{tris,meshes:d.meshes.length,materials:d.materials.length,bytes:buffer.length,badNormalCorners:badNormals,uvCornerHash:hash(uvs.sort().join('\n')),images};
}
const before=await readFile(source),after=await readFile(new URL('../art/animations/highnoon_v1/highnoon_unpainted.glb',import.meta.url));
const report={source:audit(before),integrated:audit(after)};
assert.equal(report.source.uvCornerHash,report.integrated.uvCornerHash,'Every original atlas corner is retained');
assert.deepEqual(report.source.images.map(i=>i.sha256).sort(),report.integrated.images.map(i=>i.sha256).sort(),'Embedded texture bytes retained');
const server=await startServer();let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.route('**/highnoon-source.glb',route=>route.fulfill({path:source,contentType:'model/gltf-binary'}));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});await page.goto(`http://localhost:${server.port}/?nolock`);await page.waitForFunction(()=>window.__g,null,{polling:100,timeout:60000});
 await page.evaluate(async()=>{
  const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{renderer,vmScene}=await import('/js/scene.js');
  const loader=new GLTFLoader(),original=(await loader.loadAsync('/highnoon-source.glb')).scene,final=(await loader.loadAsync('/content/guns/sr_highnoon_v_1.glb')).scene,old=(await loader.loadAsync('/content/guns/sr_longbow_v_2.glb')).scene;
  original.rotation.y=Math.PI/2;original.scale.setScalar(.1);original.position.set(0,-.164,-.245);
  final.getObjectByName('discarded_part_mag').visible=false;
  old.getObjectByName('discarded_part_mag').visible=false;
  const scene=new T.Scene();scene.environment=vmScene.environment;scene.background=new T.Color('#344356');scene.add(new T.HemisphereLight(0xffffff,0x444455,1.6));const sun=new T.DirectionalLight(0xffe6c7,3);sun.position.set(2,3,1);scene.add(sun);
  renderer.setPixelRatio(1);renderer.setSize(1280,720);renderer.shadowMap.enabled=false;const camera=new T.PerspectiveCamera(40,1280/720,.005,100);
  const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=752;
  window.audit={T,renderer,scene,camera,original,final,old,canvas};
 });
 for(const focus of [{name:'whole',p:[0,0,-.23],offset:[.8,.52,.8]},{name:'runes',p:[0,-.005,-.37],offset:[.25,.15,.1]},{name:'muzzle',p:[0,0,-.81],offset:[.2,.11,-.2]}])for(const variant of ['original','final']){
  const png=await page.evaluate(({focus,variant})=>{
   const a=window.audit,{T,renderer,scene,camera,canvas}=a;
   for(const name of ['original','final','old'])scene.remove(a[name]);scene.add(a[variant]);camera.position.fromArray(focus.p).add(new T.Vector3(...focus.offset));camera.lookAt(new T.Vector3(...focus.p));renderer.clear();renderer.render(scene,camera);
   const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);ctx.fillStyle='#14202d';ctx.fillRect(0,720,1280,32);ctx.fillStyle='white';ctx.font='18px sans-serif';ctx.fillText(`${variant} / ${focus.name} / identical game renderer & lighting`,16,742);return canvas.toDataURL('image/png').split(',')[1];
  },{focus,variant});await writeFile(path.join(out,`${focus.name}-${variant}.png`),Buffer.from(png,'base64'));
 }
 report.performance=await page.evaluate(()=>{
  const a=window.audit,{T,renderer,scene,camera}=a,rows={};camera.position.set(.8,.52,.8);camera.lookAt(new T.Vector3(0,0,-.23));
  for(const name of ['old','original','final']){
   for(const key of ['old','original','final'])scene.remove(a[key]);scene.add(a[name]);const times=[];
   const gl=renderer.getContext(),pixel=new Uint8Array(4);
   for(let i=0;i<16;i++){renderer.info.reset();const t=performance.now();renderer.clear();renderer.render(scene,camera);gl.readPixels(640,360,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);if(i>=4)times.push(performance.now()-t);}
   times.sort((x,y)=>x-y);rows[name]={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,medianMs:times[Math.floor(times.length/2)],p95Ms:times.at(-1),samples:times.length};
  }
  const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return{renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),viewport:[1280,720],isolatedWeapon:true,shadows:false,synchronization:'1-pixel readback; includes readback/driver overhead, not gameplay FPS',rows};
 });
 await writeFile(path.join(out,'asset-audit.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}finally{await browser?.close();server.stop();}
