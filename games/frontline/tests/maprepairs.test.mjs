import assert from 'node:assert/strict';
import { ARCHITECTURE, CORE_CEILING, FOOTPRINTS, MAP_SCALE } from '../shared/maps/architecture.js';
import { getMap } from '../shared/maps/index.js';
import { rayWorld, allowsImpact } from '../shared/collision.js';
import { castRay } from '../shared/sim/hitscan.js';
import { buildLayout } from '../shared/maps/build.js';
import { overlapTop } from '../shared/sim/movement.js';
const contains=(p,v,e=.045)=>p.kind==='box' && Math.abs(v[0]-p.x)<=p.w/2+e && v[1]>=p.y-e && v[1]<=p.y+p.h+e && Math.abs(v[2]-p.z)<=p.d/2+e;
// Real spring points must bear on masonry, not merely overlap an arch's bounding box.
for(const id of ['theatre','arcade']) {
  const parts=ARCHITECTURE[id], walls=parts.filter(p=>p.solid && p.kind==='box');
  for(const a of parts.filter(p=>p.kind==='arch')) for(const q of [-1,1]) {
    const point=[a.x+q*(a.r+a.thick/2),a.y+.02,a.z];
    assert(walls.some(p=>contains(p,point)),`${id}: unsupported arch spring ${point}`);
  }
  for(const p of walls.filter(p=>p.y===0 && p.h>3 && p.w<1 && p.d<1)) {
    assert(walls.some(b=>b!==p && contains(b,[p.x,p.y+p.h+.01,p.z])),`${id}: pier does not meet its canopy`);
  }
}
const theatre=ARCHITECTURE.theatre;
const canopy=theatre.find(p=>p.kind==='box' && p.w===22 && p.solid);
assert(canopy.z+canopy.d/2>=-2,'Theatre canopy reaches the hall facade');
// Adjacent houses embed chimney feet in the pitched roof rather than floating above it.
for(const p of ARCHITECTURE.town_house.filter(p=>p.solid && p.kind==='box' && p.y>0)) {
  const roofY=5.5+1.9*(1-Math.abs(p.x)/3);
  assert(p.y<roofY && p.y+p.h>roofY,'Chimney crosses the actual roof plane');
}
const crane=ARCHITECTURE.dock_crane, solids=crane.filter(p=>p.solid && p.kind==='box');
const wires=crane.filter(p=>p.kind==='beam'), peak=Math.max(...wires.flatMap(p=>[p.a[1],p.b[1]]));
for(const p of wires) for(const v of [p.a,p.b]) if(v[1]===peak || (p.r===.05 && v[1]>10)) {
  assert(solids.some(b=>contains(b,v)),`Crane stay/cable disconnected at ${v}`);
}
for(const leg of solids.filter(p=>p.y===0 && p.h>3)) assert(solids.some(p=>p!==leg && contains(p,[leg.x,leg.h+.01,leg.z])),'Crane leg meets header');
console.log('✓ Theatre/arcade bearings, continuous canopy, embedded chimneys, crane mast/header/cable joints');

const inside=(P,x,z)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
const core=getMap('shiftcore'); assert(core.presentation.enclosed);
let roofSamples=0;
for(let x=-53;x<54;x+=2)for(let z=-41;z<42;z+=2)if(inside(FOOTPRINTS.shiftcore,x,z)) {
  const o={x:x*MAP_SCALE,y:CORE_CEILING-2.5,z:z*MAP_SCALE},hit=rayWorld(o,{x:0,y:1,z:0},core.layout.colliders,20);
  assert(hit.n===3 && !hit.noImpact && hit.t<=2.5+.01,`Roof opening at ${x},${z}`);roofSamples++;
}
for(const d of [{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}]) {
  const h=rayWorld({x:0,y:CORE_CEILING-1,z:0},d,core.layout.colliders,200);assert(h.n>=0 && !h.noImpact && h.t<100,'Core has solid upper walls');
}
console.log(`✓ Enclosed core: ${roofSamples} roof rays, upper walls and full gallery headroom`);

const sample={id:'fx',half:20,objects:[{type:'box',x:5,y:0,z:0,w:.5,h:8,d:10,mat:'concrete',invisible:true,noImpact:true}]};
const cs=buildLayout(sample).colliders, o={x:0,y:2,z:0}, d={x:1,y:0,z:0};
const h=rayWorld(o,d,cs,20), cast=castRay(o,d,20,cs,[]);
assert.equal(h.n,1);assert.equal(h.noImpact,true);assert.equal(h.t,4.75);
assert.equal(cast.n,-1);assert.equal(cast.end.x,4.75);
assert.equal(overlapTop(cs,5,0,0,1.7),8,'Invisible boundary still blocks movement');
assert(!allowsImpact({x:4.75,y:2,z:0},h.n,cs));
assert(!allowsImpact({x:4.754,y:2.004,z:.004},h.n,cs),'Rounded remote/anchor hit suppressed');
const target={id:1,x:8,y:0,z:0,crouch:false};
assert.equal(castRay({x:0,y:1,z:0},d,20,[],[target]).hits.length,1,'Damage target is hittable without a boundary');
assert.equal(castRay({x:0,y:1,z:0},d,20,cs,[target]).hits.length,0,'Invisible boundary still blocks damage');
const visible=cs.map(({noImpact:_noImpact,...c})=>c);
assert.equal(castRay(o,d,20,visible,[]).n,1,'Visible collision proxy keeps impact normal');
assert(allowsImpact(cast.end,1,visible));
assert.equal(rayWorld({x:0,y:2,z:0},{x:0,y:-1,z:0},cs,20).n,2,'Ground impacts unchanged');
for(const id of ['courtyard','aster','shiftcore']) {
  const map=getMap(id);
  assert(map.objects.filter(b=>b.invisible).every(b=>b.noImpact),'All map safety boundaries opt out of marks');
  const b=map.layout.colliders.find(c=>c.noImpact && c.maxX-c.minX<c.maxZ-c.minZ);
  const p={x:b.minX,y:(b.minY+b.maxY)/2,z:(b.minZ+b.maxZ)/2};
  assert(!allowsImpact(p,1,map.layout.colliders),`${id}: actual safety boundary suppresses FX`);
}
console.log('✓ Invisible boundaries stop movement/damage, suppress predicted/remote/anchor marks; visible walls and ground retain marks');
