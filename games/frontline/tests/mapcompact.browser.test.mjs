// Before/after through the game's renderer, with unscaled character references.
// The core overview alone uses a review-only roof cutaway; gameplay keeps its roof.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, check, failed, ROOT } from './helpers.mjs';
const out=path.resolve(process.env.COMPACT_REVIEW_OUTPUT||'tests/.map-review/compact');
const baseline=process.env.COMPACT_BASELINE;
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const srv=await startServer({BOT_FILL:'0'}),errors=[],samples=[];
try {
  for(const version of baseline?['before','after']:['after']) {
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.route('**/__compactreview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}canvas{display:block}</style><canvas></canvas><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>'}));
    await page.route('**/__reference.glb',r=>r.fulfill({contentType:'model/gltf-binary',body:fs.readFileSync(path.join(ROOT,'art/characters/mannequin_arcade/v6/mannequin_arcade_v6.glb'))}));
    if(version==='before') {
      await page.route('**/content/assets/theme_*.glb',r=>r.fulfill({contentType:'model/gltf-binary',body:fs.readFileSync(path.join(baseline,'assets',path.basename(new URL(r.request().url()).pathname)))}));
      await page.route(/\/content\/maps\/(courtyard|aster|shiftcore)\.json$/,r=>r.fulfill({contentType:'application/json',body:fs.readFileSync(path.join(baseline,path.basename(new URL(r.request().url()).pathname)))}));
      for(const [url,file] of [['**/shared/maps/architecture.js','architecture.js'],['**/shared/maps/dressing.js','dressing.js'],['**/js/world/ambience.js','ambience.js']]) {
        await page.route(url,r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(baseline,file))}));
      }
    }
    await page.goto(`http://localhost:${srv.port}/__compactreview`);
    const characters=await page.evaluate(async()=>{
      const THREE=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
    await (await import('/js/mapassets.js')).loadAllAssets(); // 모델은 로비를 막지 않으려 늦게 받는다 → 전부 받은 뒤 그린다
      const {buildWorld}=await import('/js/world.js'),{getMap}=await import('/shared/maps/index.js'),{getLook}=await import('/shared/looks.js');
      const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true});
      renderer.setSize(1280,720);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(58,1280/720,.08,1500);
      const world=buildWorld(scene,renderer,getLook('courtyard')),refs=[],metrics=[];
      for(const [name,url,clip] of [['authored-v6','/__reference.glb','FPS_10_Control_Check'],['runtime','/content/characters/hyperfps_thirdperson_v_8.glb','TP_Idle']]) {
        const g=await new GLTFLoader().loadAsync(url),mixer=new THREE.AnimationMixer(g.scene);
        const animation=g.animations.find(a=>a.name===clip);if(!animation)throw new Error(`Missing pose ${clip}`);
        mixer.clipAction(animation).play();mixer.update(.01);g.scene.updateMatrixWorld(true);
        g.scene.traverse(o=>{if(o.isSkinnedMesh){o.skeleton.update();o.computeBoundingBox();}if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
        const bounds=new THREE.Box3().setFromObject(g.scene,true),height=bounds.max.y-bounds.min.y;
        g.scene.position.y=.02-bounds.min.y;g.scene.rotation.y=Math.PI;g.scene.visible=false;
        refs.push(g.scene);metrics.push({name,height,scale:g.scene.scale.toArray()});scene.add(g.scene);
      }
      window.drawCompact=(id,view)=>{
        const map=getMap(id),s=map.presentation.scale;
        world.setLook(getLook(map.look));world.setMap(map.layout);
        refs.forEach(r=>{r.visible=view==='characters';});renderer.clippingPlanes=[];
        if(view==='overview') {
          // Fixed world camera for both versions, to show the actual footprint change.
          camera.position.set(-41.36,53,-58.08);camera.lookAt(0,0,0);
          if(id==='shiftcore')renderer.clippingPlanes=[new THREE.Plane(new THREE.Vector3(0,-1,0),9.3)];
        } else if(view==='lane') {
          const shots={courtyard:[[2.5*s,1.52,-14*s],[0,3,29*s]],aster:[[-22*s,1.52,-7*s],[0,2.5,-3*s]],shiftcore:[[-11*s,1.52,-7*s],[0,3.4,0]]};
          camera.position.set(...shots[id][0]);camera.lookAt(...shots[id][1]);
        } else {
          const [x,z]=id==='courtyard'?[0,12*s]:id==='aster'?[-4*s,-6*s]:[-4*s,-4*s];
          refs.forEach((r,i)=>{r.position.x=x+(i===0?-.85:.85);r.position.z=z;});
          // Fixed camera distance from the same full-size characters in both versions.
          camera.position.set(x,2.1,z-6);camera.lookAt(x,1.2,z);
        }
        world.beginShadowCull(camera);renderer.render(scene,camera);
        return {id,view,scale:s,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,expectedAssets:map.layout.assets.length,assets:world.mapStats.assetInstances,lights:world.ambienceStats.lights};
      };
      return metrics;
    });
    check(characters.every(c=>c.scale.every(s=>s===1)),`${version}: both character reference scales remain 1`);
    for(const id of ['courtyard','aster','shiftcore'])for(const view of ['overview','lane','characters']) {
      const sample=await page.evaluate(({id,view})=>window.drawCompact(id,view),{id,view});
      check(sample.assets===sample.expectedAssets,`${version} ${id} ${view}: all architecture loaded`);
      check(sample.calls<420,`${version} ${id} ${view}: ${sample.calls} draw calls`);
      await page.screenshot({path:path.join(out,`${id}-${version}-${view}.png`)});
      samples.push({version,...sample,characters});
    }
    await page.close();
  }
  check(errors.length===0,'No browser, resource or shader errors',errors.join('\n'));
  fs.writeFileSync(path.join(out,'compact-stats.json'),JSON.stringify({samples,errors},null,2));
} finally {await browser.close();srv.stop();}
process.exit(failed()?1:0);
