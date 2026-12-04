import assert from 'node:assert/strict';
import { getMap } from '../shared/maps/index.js';
import { MAP_SCALE } from '../shared/maps/architecture.js';
import { buildLayout } from '../shared/maps/build.js';
import { check, OBJECT_SCHEMAS } from '../shared/content/schema.js';
import { allowsImpact, rayWorld } from '../shared/collision.js';
import { castRay } from '../shared/sim/hitscan.js';
import { newMove, stepMove, NO_MOVE, overlapTop } from '../shared/sim/movement.js';
import { BODY, DT, MOVE } from '../shared/sim/config.js';
import { modelParts } from '../tools/maps/themed/build_assets.mjs';

// Movement-only collision survives the content/editor and rotated/mirrored map
// pipeline. Unlike noImpact alone, it must also preserve damage behind the grille.
assert.deepEqual(check(true,OBJECT_SCHEMAS.box.fields.noRaycast),[]);
assert(check('true',OBJECT_SCHEMAS.box.fields.noRaycast).length>0);
const sample={id:'grille',half:20,objects:[{type:'box',x:5,y:0,z:0,w:.1,h:4,d:3,mat:'metal',invisible:true,noImpact:true,noRaycast:true}]};
const cs=buildLayout(sample).colliders,origin={x:0,y:1,z:0},dir={x:1,y:0,z:0},target={id:9,x:8,y:0,z:0,crouch:false};
assert.equal(overlapTop(cs,5,0,0,BODY.STAND_H),4);
assert.equal(rayWorld(origin,dir,cs,15).n,-1);
assert.equal(castRay(origin,dir,15,cs,[target]).hits[0]?.id,9,'Movement-only collision cannot shield a target');
assert.equal(castRay(origin,dir,15,cs.map(c=>({...c,noRaycast:false})),[target]).hits.length,0,'Ordinary invisible boundaries still block shots');
for(const rot of [0,90,180,270]) {
  const layout=buildLayout({...sample,objects:sample.objects.map(o=>({...o,rot,sym:true}))});
  assert.equal(layout.colliders.length,2);
  assert(layout.colliders.every(c=>c.noRaycast&&c.noImpact));
  assert(layout.boxes.every(b=>b.invisible&&!b.noCollide));
}

const map=getMap('shiftcore'),all=map.layout.colliders,grates=all.filter(c=>c.noRaycast),old=all.filter(c=>!c.noRaycast);
assert.equal(grates.length,68,'Four circular grilles are covered by movement-only slices');
const turbines=map.layout.assets.filter(a=>a.id==='theme_turbine');assert.equal(turbines.length,2);
const top=7.845,plate=6.55,radius=1.8*MAP_SCALE;
const parts=modelParts('turbine');assert(!parts.some(p=>p.invisible),'Movement support must not become an opaque visual lid');
const bars=parts.filter(p=>p.kind==='beam'&&p.a[1]===7.82&&p.b[1]===7.82);
assert(bars.length>20);assert(bars.every(p=>Math.abs(p.a[1]+p.r-top)<1e-8),'Feet rest at the visible bar surface');
let drops=0,rays=0,crossings=0,slides=0;
for(const a of turbines)for(const localZ of [-4,4]) {
  const angle=(a.rot||0)*Math.PI/180,cx=a.x-Math.sin(angle)*localZ*MAP_SCALE,cz=a.z+Math.cos(angle)*localZ*MAP_SCALE;
  const baseline=newMove(cx,8.7,cz);
  for(let t=0;t<90;t++)stepMove(baseline,NO_MOVE,old,DT);
  assert(Math.abs(baseline.y-plate)<.002,'Control reproduces the old fall into the turbine');
  // Cover the centre, gaps between bars, and the seam between the grille and rim.
  for(const r of [0,.45,.9,1.3])for(let a=0;a<8;a++)for(const crouch of [false,true]) {
    const x=cx+r*Math.cos(a*Math.PI/4),z=cz+r*Math.sin(a*Math.PI/4),s=newMove(x,8.7,z);
    s.ground=false;s.vy=-30;
    for(let t=0;t<60;t++) {
      stepMove(s,{...NO_MOVE,crouch},all,DT);
      assert(s.y>=top-.002,'Fast fall/crouching cannot cross the grille');
    }
    assert(Math.abs(s.y-top)<.002&&s.ground);drops++;
    const from={x,y:9.5,z};
    for(const dx of [0,.12,-.12]) {
      const d={x:dx,y:-Math.sqrt(1-dx*dx),z:0},hit=castRay(from,d,6,all,[]),control=castRay(from,d,6,old,[]);
      assert.deepEqual(hit,control,'Vertical and oblique bullet paths remain unchanged');
      assert(hit.n>=0&&hit.n<6);assert(allowsImpact(hit.end,hit.n,all));rays++;
      if(r===0){assert.equal(hit.n,2);assert(Math.abs(hit.end.y-plate)<1e-6,'Bullets hit the plate below, not the invisible support');}
    }
  }
  assert(!allowsImpact({x:cx,y:top,z:cz},2,all),'No floating decal on the player-only support');
  for(let a=0;a<8;a++)for(const mode of ['walk','crouch','slide','jump']) {
    const dx=Math.cos(a*Math.PI/4),dz=Math.sin(a*Math.PI/4),s=newMove(cx-dx*1.65,7.8,cz-dz*1.65,Math.atan2(-dx,-dz));
    if(mode==='slide'){s.vx=dx*MOVE.sprint;s.vz=dz*MOVE.sprint;}
    let entered=false;
    for(let t=0;t<75;t++) {
      const ev=stepMove(s,{...NO_MOVE,fwd:1,sprint:mode==='slide',crouch:mode==='slide'||mode==='crouch',jump:mode==='jump'&&t===0},all,DT);
      if(ev.slideStart)slides++;
      if(Math.hypot(s.x-cx,s.z-cz)<radius) {
        entered=true;assert(s.y>=top-.002,`${mode} crosses the rim without entering the opening`);
      }
    }
    assert(entered,`${mode} actually enters the grille area`);crossings++;
  }
}
assert(slides>=32,'Sprint+crouch actually exercises slides');
console.log(`✓ Four turbine grilles: ${drops} fast falls, ${crossings} walk/crouch/slide/jump crossings, ${rays} unchanged bullet paths and plate decals`);
