// Real WebGL renders, map-switch resource checks and in-game height/capture checks.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, check, failed } from './helpers.mjs';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(CHROME)) throw new Error(`Chrome required: ${CHROME}`);
const out = path.resolve(process.env.MAP_REVIEW_OUTPUT || 'tests/.map-review'); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const srv = await startServer({ BOT_FILL: '0' });
const errors = [], samples = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/__mapreview', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><style>body{margin:0}canvas{display:block}</style><canvas id="view"></canvas><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>` }));
  const baseline = process.env.MAP_BASELINE;
  if (baseline) await page.route('**/baseline/*.json', r => r.fulfill({ contentType: 'application/json', body: fs.readFileSync(path.join(baseline, path.basename(new URL(r.request().url()).pathname)), 'utf8') }));
  await page.goto(`http://localhost:${srv.port}/__mapreview`);
  await page.evaluate(async () => {
    await (await import('/js/mapassets.js')).loadAllAssets(); // 모델은 로비를 막지 않으려 늦게 받는다 → 전부 받은 뒤 그린다
    const THREE = await import('three'), { buildWorld } = await import('/js/world.js');
    const { getMap } = await import('/shared/maps/index.js'), { buildLayout } = await import('/shared/maps/build.js');
    const { getLook } = await import('/shared/looks.js');
    const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(1280, 720); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1280 / 720, 0.08, 1500);
    const world = buildWorld(scene, renderer, getLook('courtyard'));
    let loaded = '';
    window.review = { scene, renderer, camera, world, async draw(id, before, view = 'overview') {
      const map = before ? await (await fetch(`/baseline/${id}.json`)).json() : getMap(id);
      const lk = before ? (await (await fetch('/baseline/looks.json')).json()).find(l => l.id === map.look) : getLook(map.look);
      const key = id + ':' + before;
      if (loaded !== key) { if (world.look !== lk) world.setLook(lk); world.setMap(map.layout || buildLayout(map)); loaded = key; }
      const s = map.presentation?.scale || 1;
      if (view === 'overview' && map.presentation?.enclosed) { camera.position.set(5,9.5,-29*s);camera.lookAt(0,3,2); }
      else if (view === 'overview') { camera.position.set(-47 * s, 53, -66 * s); camera.lookAt(0, 0, 0); }
      else if (view === 'joint') {
        const shots={courtyard:[[-15*s,4.2,19*s],[0,4.5,25*s]],aster:[[-56*s,5,-18*s],[-49*s,9,-7*s]],shiftcore:[[0,4.5,-14*s],[0,7,0]]};
        camera.position.set(...shots[id][0]);camera.lookAt(...shots[id][1]);
      }
      else if (view === 'facade') {
        const shots={courtyard:[[-31*s,3.2,-21*s],[-40*s,3.5,-17.5*s]],aster:[[-6*s,3.5,-40*s],[-18*s,4,-27*s]],shiftcore:[[7*s,3.5,-9*s],[0,4,0]]};
        camera.position.set(...shots[id][0]);camera.lookAt(...shots[id][1]);
      }
      else if (view === 'arcade') {camera.position.set(-44*s,3.2,0);camera.lookAt(-35*s,3.8,7*s);}
      else if (view === 'detail') {
        const shots={courtyard:[[0,2,13],[0,5,29]],aster:[[-18*s,2,-36.5*s],[-18*s,2,-24*s]],shiftcore:[[-41*s,2,-16*s],[-29*s,4,0]]};
        camera.position.set(...shots[id][0]);camera.lookAt(...shots[id][1]);
      }
      else if (id === 'courtyard') { camera.position.set(-23 * s, 1.52, 0); camera.lookAt(0, 2.8, 0); }
      else if (id === 'aster') { camera.position.set(-23 * s, 1.52, -7 * s); camera.lookAt(0, 2.5, -3 * s); }
      else { camera.position.set(-20 * s, 1.52, 0); camera.lookAt(0, 2.8, 0); }
      world.beginShadowCull(camera); renderer.render(scene, camera);
      return { id, before, view, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        expectedAssets:(map.layout||buildLayout(map)).assets.length,map: { ...world.mapStats }, ambience: { ...world.ambienceStats } };
    } };
  });
  for (const id of ['courtyard', 'aster', 'shiftcore']) {
    for (const before of baseline ? [true, false] : [false]) {
      for (const view of ['overview', 'ground', 'detail', 'joint', 'facade', ...(id==='courtyard'?['arcade']:[])]) {
        const sample = await page.evaluate(({ id, before, view }) => window.review.draw(id, before, view), { id, before, view });
        samples.push(sample);
        await page.screenshot({ path: path.join(out, `${id}-${before ? 'before' : 'after'}-${view}.png`) });
        check(sample.calls < 420, `${id} ${before ? 'before' : 'after'} ${view}: ${sample.calls} draw calls`);
        if (!before) check(sample.ambience.lights === (id==='shiftcore'?7:0), `${id}: bounded interior light count`);
        if (!before) check(sample.map.assetInstances === sample.expectedAssets, `${id}: every placed GLB loaded`);
        if (!before) check(sample.ambience.particles <= 64 && sample.ambience.signs === 0, `${id}: bounded effects, no decorative signs`);
      }
    }
  }
  const pbr=await page.evaluate(async()=>{
    const {assetModel}=await import('/js/mapassets.js');
    const result=[];
    for(const id of ['theme_theatre','theme_harbor_shed','theme_turbine']) {
      const materials=[];assetModel(id).traverse(o=>{if(o.isMesh)materials.push(o.material);});
      result.push({id,textured:materials.some(m=>m.map&&m.normalMap&&m.roughnessMap),uv:assetModel(id).children.every(o=>!o.isMesh||!!o.geometry.attributes.uv)});
    }
    return result;
  });
  check(pbr.every(p=>p.textured&&p.uv),'Real GLTF loader binds albedo, normal, roughness and UVs in all three districts',JSON.stringify(pbr));
  const district=await page.evaluate(async()=>{
    const {assetModel}=await import('/js/mapassets.js');
    await window.review.draw('courtyard',false,'ground');
    const brick=id=>{let mat;assetModel(id).traverse(o=>{if(o.material?.name==='District_brick')mat=o.material;});return mat;};
    const floor=window.review.scene.getObjectByName('District floor / courtyard');
    return {sharedBrick:brick('theme_town_house')===brick('theme_town_perimeter'),floorPBR:!!(floor?.material.map&&floor.material.normalMap&&floor.material.roughnessMap),noSlabs:!window.review.scene.getObjectByName('Service inlay / courtyard')};
  });
  check(district.sharedBrick&&district.floorPBR&&district.noSlabs,'Courtyard boundary shares building brick; stone floor has PBR detail without pale slabs',JSON.stringify(district));
  // Physical roof is present in the actual renderer; interior lights replace sunlight.
  const interior=await page.evaluate(async()=>{
    await window.review.draw('shiftcore',false,'ground');
    const scene=window.review.scene;
    return {sun:scene.children.filter(o=>o.isDirectionalLight).some(o=>o.visible),sky:scene.children.some(o=>o.isSky&&o.visible),lights:window.review.world.ambienceStats.lights};
  });
  check(!interior.sun && !interior.sky && interior.lights===7,'Core uses interior lamps without outdoor sun');
  const memory = [];
  for (let i = 0; i < 3; i++) {
    for (const id of ['aster', 'shiftcore', 'courtyard']) await page.evaluate(id => window.review.draw(id, false), id);
    memory.push(await page.evaluate(() => ({ ...window.review.renderer.info.memory })));
  }
  check(memory[2].geometries <= memory[0].geometries + 2 && memory[2].textures <= memory[0].textures + 1, 'Repeated map switching releases ambience geometry/textures', JSON.stringify(memory));
  // Use the real client/server path too (including the wire format and HUD).
  await page.goto(`http://localhost:${srv.port}/?nolock&auto=MapReview&map=aster&bots=0`);
  await page.waitForFunction(() => window.__g?.joined && window.__g.me.alive, null, { timeout: 30000 });
  const zones = await page.evaluate(() => window.__g.game.zones);
  check(zones.length === 3 && zones.every(z => z.height === 2.4 && z.below === 0.25), 'Capture height arrives from server for all three zones');
  await page.evaluate(() => {
    const g = window.__g; g.teleport(4, 0, 0, 0);
  });
  await page.waitForTimeout(600);
  check(await page.locator('#zonebox').isVisible(), 'Ground capture HUD is visible');
  await page.evaluate(async () => {
    const { insideZone } = await import('/shared/sim/domination.js');
    const z = window.__g.game.zones.find(z => z.id === 'C');
    window.reviewAbove = insideZone({ x: z.x, y: 3, z: z.z }, z);
  });
  check(await page.evaluate(() => !window.reviewAbove), 'Upper terrace cannot be counted as ground capture');
  await page.screenshot({ path: path.join(out, 'aster-ingame.png') });
  const impacts=await page.evaluate(async()=>{
    const {scene,colliders}=await import('/js/scene.js');
    const {impact,clearImpacts}=await import('/js/fx.js');
    const {castRay}=await import('/shared/sim/hitscan.js');
    const count=()=>scene.children.filter(o=>o.name==='Bullet mark'&&o.visible).length;
    const b=colliders.find(c=>c.noImpact&&c.maxX-c.minX<c.maxZ-c.minZ);
    const p={x:b.minX,y:Math.min(6,(b.minY+b.maxY)/2),z:(b.minZ+b.maxZ)/2};
    clearImpacts();impact(p,1);const remote=count();
    const shot=castRay({x:p.x-1,y:p.y,z:p.z},{x:1,y:0,z:0},2,colliders,[]);
    impact(shot.end,shot.n);const predicted=count();
    const wall=colliders.find(c=>!c.noImpact&&c.minY===0&&c.maxX-c.minX<.5&&c.maxY>1);
    impact(new (await import('three')).Vector3(wall.minX,.6,(wall.minZ+wall.maxZ)/2),1);const solid=count();
    clearImpacts();return {remote,predicted,solid,cleared:count()};
  });
  check(impacts.remote===0&&impacts.predicted===0&&impacts.solid===1&&impacts.cleared===0,'Real FX: invisible walls leave no decals; solid walls do; reset clears marks',JSON.stringify(impacts));
  await page.goto(`http://localhost:${srv.port}/?nolock&auto=CoreReview&map=shiftcore&bots=0`);
  await page.waitForFunction(()=>window.__g?.joined&&window.__g.me.alive,null,{timeout:30000});
  await page.evaluate(async()=>{const {getMap}=await import('/shared/maps/index.js');window.__g.teleport(-10*getMap('shiftcore').presentation.scale,0,0,-Math.PI/2);});
  await page.waitForTimeout(600);
  await page.screenshot({path:path.join(out,'shiftcore-ingame.png')});
  check(errors.length === 0, 'No browser, shader, or resource errors', errors.join('\n'));
  fs.writeFileSync(path.join(out, 'render-stats.json'), JSON.stringify({ samples, memory, errors }, null, 2));
} finally { await browser.close(); srv.stop(); }
process.exit(failed() ? 1 : 0);
