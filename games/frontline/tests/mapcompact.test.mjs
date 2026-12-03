import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getMap } from '../shared/maps/index.js';
import { MAP_SCALE, CORE_CEILING, FOOTPRINTS } from '../shared/maps/architecture.js';
import { BODY, DT } from '../shared/sim/config.js';
import { newMove, NO_MOVE, stepMove } from '../shared/sim/movement.js';
import { modelBounds } from '../tools/maps/themed/build_assets.mjs';
assert.equal(MAP_SCALE,.7744);assert.equal(BODY.STAND_H,1.75);assert.equal(BODY.RADIUS,.35);
const sources=[['runtime','content/characters/hyperfps_thirdperson_v_8.glb',1.5,1.7],['authored-v6','art/characters/mannequin_arcade/v6/mannequin_arcade_v6.glb',1.3,1.4]];
for(const [name,file,min,max] of sources) {
  const b=fs.readFileSync(new URL('../'+file,import.meta.url));const g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  g.scene.updateMatrixWorld(true);g.scene.traverse(o=>{if(o.isSkinnedMesh){o.skeleton.update();o.computeBoundingBox();}});
  const bounds=new THREE.Box3().setFromObject(g.scene,true),h=bounds.max.y-bounds.min.y;
  assert(h>min&&h<max,`${name}: unscaled character reference`);assert(h<=BODY.STAND_H,'Physics clearance encloses reference height');
  console.log(`✓ ${name}: raw mesh height ${h.toFixed(3)}m; player capsule remains ${BODY.STAND_H}m × ${BODY.RADIUS*2}m`);
  g.scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();[].concat(o.material).forEach(m=>m.dispose());}});
}
const metrics=[];
for(const id of ['courtyard','aster','shiftcore']) {
  const map=getMap(id),P=FOOTPRINTS[id],width=Math.max(...P.map(p=>p[0]))-Math.min(...P.map(p=>p[0])),depth=Math.max(...P.map(p=>p[1]))-Math.min(...P.map(p=>p[1]));
  assert.equal(map.presentation.scale,MAP_SCALE);
  assert(Math.abs(MAP_SCALE/.88-.88)<1e-9);
  assert(map.zones.every(z=>z.height===2.4&&z.below===.25),'Capture vertical range unchanged');
  for(const a of map.objects.filter(o=>o.type==='asset')) {
    const b=modelBounds(a.id.replace('theme_',''));assert(Math.abs(b.w-a.w)<1e-5&&Math.abs(b.d-a.d)<1e-5,'GLB and selection bounds use the same scale');
    if(id==='shiftcore')assert(b.h<=CORE_CEILING-1.5,'Lower ceiling clears the tallest machinery');
  }
  metrics.push({id,before:[width*.88,depth*.88],after:[width*MAP_SCALE,depth*MAP_SCALE]});
}
const core=getMap('shiftcore');
let walks=0;
// Five parallel standing lanes through all four machinery portals, using the
// actual movement solver, player radius and unscaled body height.
for(const a of core.objects.filter(o=>o.id==='theme_machine_gate'))for(const offset of [-1.4,-.7,0,.7,1.4]) {
  const start=a.x-2.5*MAP_SCALE,distance=5*MAP_SCALE,state=newMove(start,0,a.z+offset,-Math.PI/2);
  for(let t=0;t<Math.ceil((distance/4.8+.25)/DT);t++)stepMove(state,{...NO_MOVE,fwd:1},core.layout.colliders,DT);
  assert(state.x-start>=distance-.2,`Core portal blocks lane ${offset} at ${a.x},${a.z}`);assert(Math.abs(state.y)<.01);walks++;
}
console.log(`✓ ${walks} human-scale portal traversals; all models fit; occupied width/depth reduced 12%`);
// Light strips remain attached after compaction, rather than floating at old offsets.
for(const id of ['courtyard','aster','shiftcore']) {
  const map=getMap(id),s=map.presentation.scale,lamps=map.layout.lamps;
  if(id==='courtyard') {
    const a=map.layout.assets.find(a=>a.id==='theme_theatre'),l=lamps.find(l=>l.w>8);
    assert(Math.abs(l.z-(a.z-4.1*s))<1e-6);
  }
  if(id==='aster')for(const a of map.layout.assets.filter(a=>a.id==='theme_lighthouse')) {
    assert(lamps.some(l=>Math.abs(l.x-a.x)<1e-6&&Math.abs(Math.abs(l.z-a.z)-.01-1.49*s)<1e-6));
  }
  if(id==='shiftcore') {
    assert(lamps.filter(l=>l.y>9).every(l=>Math.abs(l.y-(CORE_CEILING-.365))<1e-6));
    assert.equal(CORE_CEILING,10.5);
  }
}
console.log('✓ Scaled lighthouse, reactor and theatre lamps stay attached; 10.5m indoor ceiling');
console.log(JSON.stringify(metrics,null,2));
