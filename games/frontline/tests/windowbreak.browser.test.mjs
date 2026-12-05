/* global window, document, OfflineAudioContext */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer, connect } from './helpers.mjs';
import { getMap } from '../shared/maps/index.js';
import { windowDefs } from '../shared/maps/windows.js';

const out=path.resolve(process.env.WINDOW_REVIEW_OUTPUT||'tests/.map-review/windows');fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required']});
const srv=await startServer({FORCE_MAP:'aster',BOT_FILL:'0'}),errors=[],samples=[];let observer;
try {
  const page=await browser.newPage({viewport:{width:1200,height:800}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(`http://localhost:${srv.port}/?nolock&auto=GlassReview&bots=0`);
  await page.waitForFunction(()=>window.__g?.joined&&window.__g.me.alive&&!window.__g.me.ps.st.intro,null,{timeout:45000});
  const lanterns=await page.evaluate(async()=>{
    const {scene}=await import('/js/scene.js'),spans=[];
    scene.traverse(o=>{if(o.material?.name==='District_glazing'){o.geometry.computeBoundingBox();const b=o.geometry.boundingBox;spans.push([b.max.x-b.min.x,b.max.z-b.min.z]);}});
    return spans;
  });
  assert.equal(lanterns.length,3,'Each lighthouse shell has its own transparency sort centre');
  assert(lanterns.every(s=>s.every(v=>v<2.3)),'Distant lanterns are never batched into one transparent object');
  observer=await connect(srv.port,'GlassObserver').ready();observer.send({t:'qm',mode:'dom'});
  assert.equal((await observer.waitFor('welcome')).players.length,2);
  const p=windowDefs(getMap('aster').layout)[0];
  await page.evaluate(async p=>{
    const g=window.__g,{sfx}=await import('/js/sfx.js'),{world,colliders,scene}=await import('/js/scene.js');
    window.glassWorld=world;window.glassSounds=[];sfx.init();const play=sfx.glassBreak.bind(sfx);
    sfx.glassBreak=(dist,pan)=>{g.input({fire:false});window.glassSounds.push({dist,pan,stats:{...world.windowStats},visible:scene.getObjectByName(`Window pane ${p.id}`).visible,collider:colliders.some(c=>c.windowId===p.id)});play(dist,pan);};
    g.teleport(p.x,0,p.z-1.25,Math.PI);g.me.pitch=0;g.input({ads:true});
  },p);
  await page.waitForFunction(p=>Math.abs(window.__g.me.ps.x-p.x)<.05&&Math.abs(window.__g.me.ps.z-(p.z-1.25))<.05,p);
  await page.waitForTimeout(700);await page.screenshot({path:path.join(out,'live-intact.png')});
  observer.msgs=[];await page.evaluate(()=>window.__g.input({fire:true}));
  const event=await observer.waitEvent('glass',e=>e.id===p.id,10000);assert(event,'Actual browser gunfire breaks a server pane');
  await page.evaluate(()=>window.__g.input({fire:false,ads:false}));
  await page.waitForFunction(()=>window.glassSounds.length>0);
  const sounds=await page.evaluate(()=>window.glassSounds);
  assert.equal(sounds[0].visible,false);assert.equal(sounds[0].collider,false);assert.equal(sounds[0].stats.shards,24);
  assert.equal(sounds[0].stats.meshes,32);assert.equal(sounds[0].stats.broken,1);
  await page.waitForFunction(()=>window.glassWorld.windowStats.shards===0,null,{timeout:10000});
  const after=await page.evaluate(async p=>{
    const {world,scene,colliders,breakWindow}=await import('/js/scene.js');
    return {stats:{...world.windowStats},visible:scene.getObjectByName(`Window pane ${p.id}`).visible,collider:colliders.some(c=>c.windowId===p.id),duplicate:breakWindow(p.id),
      ghostMarks:scene.children.filter(o=>o.name==='Bullet mark'&&o.visible&&Math.abs(o.position.z-p.z)<.1&&Math.abs(o.position.x-p.x)<p.w/2).length};
  },p);
  assert.equal(after.stats.shards,0);assert.equal(after.visible,false);assert.equal(after.collider,false);assert.equal(after.duplicate,false);assert.equal(after.ghostMarks,0);
  const soundCount=await page.evaluate(()=>window.glassSounds.length);
  assert.equal(soundCount,observer.events('glass').length,'One sound per actual shattered pane, including a possible follow-up shot through it');
  assert.equal(observer.events('glass',e=>e.id===p.id).length,1);
  await page.screenshot({path:path.join(out,'live-broken.png')});
  await page.evaluate(async id=>{
    const {setWindowStates}=await import('/js/scene.js');setWindowStates([id]);
  },p.id);
  assert.equal(await page.evaluate(()=>window.glassSounds.length),soundCount,'State restoration stays silent');
  const restored=await page.evaluate(async id=>{
    const {world,scene,colliders,setWindowStates}=await import('/js/scene.js');setWindowStates([]);
    return {stats:{...world.windowStats},visible:scene.getObjectByName(`Window pane ${id}`).visible,collider:colliders.some(c=>c.windowId===id)};
  },p.id);
  assert.equal(restored.stats.broken,0);assert(restored.visible&&restored.collider);
  samples.push({event,sounds,after,restored});console.log('✓ Browser gunfire, authoritative pane removal, 24 shards per pane, one sound per pane, cleanup and silent/restored states');
  await page.close();observer.close();observer=null;

  // Fallback geometry must bind all pane IDs even when warehouse GLBs are missing.
  const fallback=await browser.newPage();fallback.on('pageerror',e=>errors.push(e.message));
  await fallback.route('**/content/assets/theme_harbor_shed.glb',r=>r.fulfill({status:404,body:'test: intentionally missing warehouse'}));
  await fallback.route('**/__window-test',r=>r.fulfill({contentType:'text/html',body:'<canvas></canvas><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>'}));
  await fallback.goto(`http://localhost:${srv.port}/__window-test`);
  const fallbackResult=await fallback.evaluate(async()=>{
    const T=await import('three'),{buildWorld}=await import('/js/world.js'),{getMap}=await import('/shared/maps/index.js'),{getLook}=await import('/shared/looks.js');
    const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas')}),scene=new T.Scene(),world=buildWorld(scene,renderer,getLook('aster'));
    world.setMap(getMap('aster').layout);const initial={...world.windowStats};world.breakWindow(0,true);
    const hidden=!scene.getObjectByName('Window pane 0').visible;
    for(const id of ['shiftcore','courtyard','aster'])world.setMap(getMap(id).layout);
    return {initial,hidden,reset:{...world.windowStats},restored:scene.getObjectByName('Window pane 0').visible};
  });
  assert.equal(fallbackResult.initial.meshes,32);assert(fallbackResult.hidden&&fallbackResult.restored);assert.equal(fallbackResult.reset.broken,0);assert.equal(fallbackResult.reset.meshes,32);

  const audio=await fallback.evaluate(async()=>{
    const {Sfx}=await import('/js/audio.js'),ctx=new OfflineAudioContext(1,48000,48000),sfx=new Sfx();
    sfx.ctx=ctx;sfx.master=ctx.createGain();sfx.master.connect(ctx.destination);sfx.nbuf=ctx.createBuffer(1,96000,48000);
    const noise=sfx.nbuf.getChannelData(0);for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1;
    sfx.glassBreak();const a=(await ctx.startRendering()).getChannelData(0);
    const rms=(lo,hi)=>Math.sqrt(a.slice(lo,hi).reduce((s,v)=>s+v*v,0)/(hi-lo));
    return {finite:a.every(Number.isFinite),crack:rms(0,4800),tinkle:rms(12000,21600),tail:rms(36000,48000)};
  });
  assert(audio.finite&&audio.crack>.01&&audio.tinkle>.0005&&audio.tail===0);
  console.log('✓ All 32 fallback panes bind correctly; map switches restore them; crack/tinkle audio renders then ends');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({samples,fallbackResult,audio,errors},null,2));
} finally {observer?.close();await browser.close();srv.stop();}
