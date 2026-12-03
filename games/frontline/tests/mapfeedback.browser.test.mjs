// Photo-numbered visual regression through the actual world renderer.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './helpers.mjs';
import { reviewWebM } from './webm.mjs';
const out=path.resolve(process.env.FEEDBACK_OUTPUT||'tests/.map-review/feedback');
const baseline=process.env.FEEDBACK_BASELINE;
const selected=process.env.FEEDBACK_PHOTOS?.split(',').map(Number);
const videoOnly=!!process.env.FEEDBACK_VIDEO_ONLY;
fs.mkdirSync(out,{recursive:true});
const shots=[
  [1,'courtyard',[-49,1.7,-29],[-43,1.5,-34]],
  [2,'courtyard',[-31,2.5,-4],[-40,2.7,-16]],
  [3,'courtyard',[-42,2.2,-2],[-35,2.2,7]],
  [4,'courtyard',[3.5,1.8,-5],[0,1.2,0]],
  [5,'courtyard',[0,2.2,12],[0,3.5,27]],
  [6,'courtyard',[-12,2.8,9],[-26,2.1,25]],
  [7,'courtyard',[16,1.6,3],[11,.6,0]],
  [8,'courtyard',[-29,4,-4],[-53.5,4,-4]],
  [9,'aster',[-24,1.7,-40],[-22.5,1.8,-34.7]],
  [10,'aster',[-20,1.7,-30],[-22.5,1.8,-34.7]],
  [11,'aster',[0,8.4,-4.5],[0,8.4,0]],
  [12,'aster',[-18,1.65,-28],[-22.3,.8,-25]],
  [13,'aster',[-4,2,29],[-15,1.8,18]],
  [14,'aster',[-51,1.8,-22],[-43,1.6,-18]],
  [15,'aster',[-35,1.55,4],[-39,.7,0]],
  [16,'aster',[6,1.8,3],[-5,1.4,9]],
  [17,'shiftcore',[-39,2.4,-7],[-44,3.5,0]],
  [18,'shiftcore',[-6,1.7,-21],[-5,1.5,-13]],
  [19,'shiftcore',[-10,4,9],[-17,7.5,15]],
  [20,'shiftcore',[-25,9,-8],[-29,7.05,-4]],
  [21,'shiftcore',[-39,1.7,-11],[-44,1.7,-2]],
  [22,'shiftcore',[-50,2.5,7],[-44,4,0]],
  [23,'shiftcore',[-23,5.2,-16],[-33,2.8,-28]],
  [24,'shiftcore',[5,3,-9],[0,3.6,0]],
];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const srv=await startServer({BOT_FILL:'0'}),errors=[],samples=[];
try {
  for(const version of baseline?['before','after']:['after']) {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'||m.text().includes('모델을 불러오지 못해'))errors.push(m.text());});
    await page.route('**/__feedback',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}canvas{display:block}</style><canvas></canvas><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>'}));
    if(version==='before')await page.route(/\/(js|shared|content\/assets|content\/maps)\//,r=>{
      const u=new URL(r.request().url()).pathname;
      const file=path.join(baseline,u.startsWith('/js/')?'client'+u:u);
      if(!fs.existsSync(file))return r.continue();
      return r.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'model/gltf-binary'});
    });
    await page.goto(`http://localhost:${srv.port}/__feedback`);
    await page.evaluate(async()=>{
      const T=await import('three'),{buildWorld}=await import('/js/world.js'),{getMap}=await import('/shared/maps/index.js'),{getLook}=await import('/shared/looks.js');
      const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true});
      renderer.setSize(1440,900);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
      const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1440/900,.08,1500),world=buildWorld(scene,renderer,getLook('courtyard'));
      let loaded='';
      window.review={renderer,scene,camera,world,draw(id,eye,target){
        const map=getMap(id),s=map.presentation.scale;
        if(id!==loaded){world.setLook(getLook(map.look));world.setMap(map.layout);loaded=id;}
        camera.position.set(eye[0]*s,eye[1],eye[2]*s);camera.lookAt(target[0]*s,target[1],target[2]*s);
        world.beginShadowCull(camera);renderer.render(scene,camera);
        return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,assets:world.mapStats.assetInstances,expected:map.layout.assets.length,lights:world.ambienceStats.lights,power:world.powerStats};
      },render(){renderer.render(scene,camera);}};
    });
    for(const [number,id,eye,target] of shots.filter(s=>!videoOnly&&(!selected||selected.includes(s[0])))) {
      const sample=await page.evaluate(({id,eye,target})=>window.review.draw(id,eye,target),{id,eye,target});
      assert.equal(sample.assets,sample.expected,`${number}: every model loaded`);
      assert(sample.calls<420,`${number}: draw-call budget ${sample.calls}`);
      await page.screenshot({path:path.join(out,`${String(number).padStart(2,'0')}-${version}.png`)});
      samples.push({number,version,id,...sample});
      console.log(`✓ ${version} photo ${number}: ${sample.calls} calls, ${sample.assets} assets`);
    }
    if(version==='after'&&!selected) {
      if(!videoOnly) {
        // Active graph pixels change; authoritative state faults then goes dark.
        await page.evaluate(()=>window.review.draw('shiftcore',[-6,1.7,-21],[-5,1.5,-13]));
        const panelPixels=()=>page.evaluate(()=>{
          const canvas=window.review.scene.getObjectByName('Control screen 3 front').material.map.image;
          const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          let sum=0,hash=0,bright=0;for(let i=0;i<pixels.length;i+=4){sum+=pixels[i]+pixels[i+1]+pixels[i+2];hash=(hash*31+pixels[i+1])|0;if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>80)bright++;}
          return {sum,hash,bright};
        });
        const active1=await panelPixels();
        await page.waitForTimeout(300);await page.evaluate(()=>window.review.render());
        assert.notEqual(active1.hash,(await panelPixels()).hash,'Actual dashboard texture changes');
        await page.evaluate(()=>{window.review.world.breakConsole(3,false,[-5*.7744,1.52,-13.6*.7744]);window.review.render();});
        await page.screenshot({path:path.join(out,'18-fault.png')});
        await page.waitForTimeout(750);await page.evaluate(()=>window.review.render());
        await page.screenshot({path:path.join(out,'18-off.png')});
        assert.equal(await page.evaluate(()=>window.review.world.powerStats.broken),1);
        const off=await panelPixels();
        assert(off.sum<active1.sum*.7&&off.bright===0,'Faulted screen is dark with no lit readout pixels');
        await page.waitForTimeout(300);await page.evaluate(()=>window.review.render());
        assert.equal((await panelPixels()).hash,off.hash,'Powered-off dashboard stops animating');
        console.log(`✓ Dashboard animates, faults, then freezes dark (${(off.sum/active1.sum).toFixed(3)} brightness ratio; ${off.bright} lit pixels)`);
      }
      if(process.env.FEEDBACK_VIDEO||videoOnly) {
        const chunks=await page.evaluate(async()=>{
          const r=window.review,canvas=r.renderer.domElement,encoded=[],fps=12,frames=120;
          let error=null,time=performance.now()/1000;
          const originalNow=performance.now.bind(performance),origin=time;
          Object.defineProperty(performance,'now',{configurable:true,value:()=>time*1000});
          const encoder=new VideoEncoder({output(chunk){
            const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);let str='';
            for(let i=0;i<data.length;i+=16384)str+=String.fromCharCode(...data.subarray(i,i+16384));
            encoded.push({data:btoa(str),type:chunk.type,timestamp:chunk.timestamp});
          },error(e){error=e.message;}});
          encoder.configure({codec:'vp8',width:960,height:600,bitrate:2800000,framerate:fps,latencyMode:'realtime'});
          try {
            r.draw('shiftcore',[5,3,-9],[0,3.6,0]);r.world.setConsoleStates([]);r.renderer.setSize(960,600);
            for(let i=0;i<frames;i++) {
              const t=i/fps;time=origin+t;
              if(t<3)r.draw('shiftcore',[5,3,-9],[0,3.6,0]);
              else if(t<6)r.draw('shiftcore',[-27,9.8,-7],[-29,7.05,-4]);
              else r.draw('shiftcore',[-6,1.7,-21],[-5,1.5,-13]);
              if(i===86){r.world.breakConsole(3,false,[-5*.7744,1.52,-13.6*.7744]);r.render();}
              const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1000000/fps),duration:Math.round(1000000/fps)});
              encoder.encode(frame,{keyFrame:i%12===0});frame.close();
              while(encoder.encodeQueueSize>8)await new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true}));
              if(error)throw new Error(error);
            }
            await encoder.flush();
            if(error)throw new Error(error);
            if(encoded.length!==frames)throw new Error('Incomplete video capture: '+encoded.length);
            return encoded;
          } finally {encoder.close();Object.defineProperty(performance,'now',{configurable:true,value:originalNow});r.renderer.setSize(1440,900);}
        });
        fs.writeFileSync(path.join(out,'power-effects.webm'),reviewWebM(chunks,960,600,10000));
        console.log(`✓ Full 10-second review video: ${chunks.length} timestamped VP8 frames`);
      }
      if(videoOnly){await page.close();continue;}
      const memory=[];
      for(let i=0;i<3;i++) {
        for(const id of ['courtyard','aster','shiftcore'])await page.evaluate(id=>window.review.draw(id,[5,3,-9],[0,3,0]),id);
        memory.push(await page.evaluate(()=>({...window.review.renderer.info.memory})));
      }
      assert(memory[2].geometries<=memory[0].geometries+2&&memory[2].textures<=memory[0].textures+1,'Map switches release dynamic textures and geometry');
      assert.equal(await page.evaluate(()=>window.review.world.powerStats.broken),0,'Reload resets console state');
      samples.push({memory});
      // Real client input -> server ray -> network event -> renderer, with the game HUD.
      await page.goto(`http://localhost:${srv.port}/?nolock&auto=PanelReview&map=shiftcore&bots=0`);
      await page.waitForFunction(()=>window.__g?.joined&&window.__g.me.alive,null,{timeout:30000});
      await page.evaluate(async()=>{
        const {world}=await import('/js/scene.js');window.panelWorld=world;
        window.__g.teleport(-5*.7744,0,-18*.7744,Math.PI);window.__g.me.pitch=0;
      });
      await page.waitForTimeout(900);
      await page.screenshot({path:path.join(out,'shiftcore-ingame-active.png')});
      await page.evaluate(()=>window.__g.input({fire:true}));
      await page.waitForFunction(()=>window.panelWorld.powerStats.broken===1,null,{timeout:4000});
      await page.evaluate(()=>window.__g.input({fire:false}));
      await page.waitForTimeout(850);
      await page.screenshot({path:path.join(out,'shiftcore-ingame-off.png')});
      console.log('✓ Actual game input, server hit event, client screen shutdown and HUD');
    }
    await page.close();
  }
  assert.deepEqual(errors,[],'No browser, shader, asset or resource errors');
  fs.writeFileSync(path.join(out,videoOnly?'video-stats.json':selected?`stats-${selected.join('-')}.json`:'stats.json'),JSON.stringify({samples,errors},null,2));
} finally {await browser.close();srv.stop();}
