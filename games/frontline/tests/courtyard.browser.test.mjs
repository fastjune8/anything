// Oblique facade/joint views through the real game renderer. Optional baseline
// GLBs are loaded in a separate page, so both states use the exact same camera.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, check, failed } from './helpers.mjs';
import { MAP_SCALE } from '../shared/maps/architecture.js';
const out=path.resolve(process.env.COURTYARD_REVIEW_OUTPUT||'tests/.courtyard-review');fs.mkdirSync(out,{recursive:true});
const baseline=process.env.COURTYARD_BASELINE;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const srv=await startServer({BOT_FILL:'0'}),errors=[],samples=[];
const S=MAP_SCALE,xyz=(x,y,z)=>[x*S,y,z*S];
const shots=[
  ['theatre-front',[0,2,13],[0,5,29]],
  ['door-jamb',xyz(3.8,2.1,24),xyz(6,1.7,27)],
  ['upper-front',xyz(2,7.1,20),xyz(0,7.25,27)],
  ['upper-rear',xyz(7,8.7,41),xyz(4.5,7.3,37)],
  ['house-corner',xyz(-33.5,2.3,-25.8),xyz(-37,2.1,-23.5)],
  ['house-gable',xyz(-35.5,3.8,-29),xyz(-40,3.5,-25)],
  ['terrace-eaves',xyz(-44.5,7.6,9),xyz(-49,7.2,7.5)],
  ['roof-junction',xyz(-43,10,-9),xyz(-49,8.4,-9)],
  ['arcade-inside',xyz(-35,2.3,7),xyz(-39,1.6,9.575)],
  ['arcade-rear',xyz(-30,5.2,13),xyz(-35,5.3,10)],
];
try {
  for(const version of baseline?['before','after']:['after']) {
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.route('**/__courtyardreview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}canvas{display:block}</style><canvas id="view"></canvas><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>'}));
    if(version==='before')await page.route('**/content/assets/theme_*.glb',r=>r.fulfill({contentType:'model/gltf-binary',body:fs.readFileSync(path.join(baseline,path.basename(new URL(r.request().url()).pathname)))}));
    await page.goto(`http://localhost:${srv.port}/__courtyardreview`);
    await page.evaluate(async()=>{
      const THREE=await import('three'),{buildWorld}=await import('/js/world.js'),{getMap}=await import('/shared/maps/index.js'),{getLook}=await import('/shared/looks.js');
      const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true});renderer.setSize(1280,720);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(58,1280/720,.08,1500),world=buildWorld(scene,renderer,getLook('courtyard'));world.setMap(getMap('courtyard').layout);
      window.drawJoint=({eye,target})=>{camera.position.set(...eye);camera.lookAt(...target);world.beginShadowCull(camera);renderer.render(scene,camera);return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,assets:world.mapStats.assetInstances};};
    });
    for(const [name,eye,target] of shots) {
      const result=await page.evaluate(({eye,target})=>window.drawJoint({eye,target}),{eye,target});
      await page.screenshot({path:path.join(out,`${version}-${name}.png`)});
      check(result.assets===12&&result.calls<420,`${version} ${name}: ${result.assets} assets / ${result.calls} calls`);samples.push({version,name,...result});
    }
    await page.close();
  }
  check(errors.length===0,'No shader, browser or resource errors',errors.join('\n'));
  fs.writeFileSync(path.join(out,'stats.json'),JSON.stringify({samples,errors},null,2));
} finally {await browser.close();srv.stop();}
process.exit(failed()?1:0);
