import assert from 'node:assert/strict';
import { ARCHITECTURE, CORE_CEILING, FOOTPRINTS, MAP_SCALE } from '../shared/maps/architecture.js';
import { getMap } from '../shared/maps/index.js';
import { rayWorld, allowsImpact } from '../shared/collision.js';
import { castRay } from '../shared/sim/hitscan.js';
import { buildLayout } from '../shared/maps/build.js';
import { overlapTop, newMove, stepMove, NO_MOVE } from '../shared/sim/movement.js';
import { BODY, DT } from '../shared/sim/config.js';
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

// Rooftop vent housings are reachable cover, not decoration that shots and
// players can cross. Exercise all four placed warehouses, including rotations.
const harbor=getMap('aster'), sheds=harbor.layout.assets.filter(a=>a.id==='theme_harbor_shed');
assert.equal(sheds.length,4);
const vents=harbor.layout.colliders.filter(c=>Math.abs(c.minY-7.9)<1e-5||Math.abs(c.minY-8.77)<1e-5);
assert.equal(vents.length,8,'Housing and cap have collision on all four warehouses');
const withoutVents=harbor.layout.colliders.filter(c=>!vents.includes(c));
let ventRays=0,ventWalks=0;
for(const a of sheds) {
  const angle=(a.rot||0)*Math.PI/180,co=Math.cos(angle),si=Math.sin(angle);
  const at=(x,y,z)=>({x:a.x+(x*co-z*si)*MAP_SCALE,y:y+(a.y||0),z:a.z+(x*si+z*co)*MAP_SCALE});
  const dir=(x,z)=>({x:x*co-z*si,y:0,z:x*si+z*co});
  for(const [y,w,d] of [[8.5,1.25,5.8],[8.83,1.55,6.1]])for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const half=x?w/2:d/2,origin=at(x*(half+1),y,z*(half+1)),direction=dir(-x,-z);
    const hit=castRay(origin,direction,5,harbor.layout.colliders,[]);
    assert(hit.n>=0&&hit.n<6,'Vent face retains a visible bullet impact');
    assert(Math.abs(Math.hypot(hit.end.x-origin.x,hit.end.z-origin.z)-MAP_SCALE)<1e-5,'Shot stops at the visible housing/cap face');
    assert(allowsImpact(hit.end,hit.n,harbor.layout.colliders));ventRays++;
    const target={id:91,...at(-x*(half+.8),y-.9,-z*(half+.8)),crouch:false};
    assert.equal(castRay(origin,direction,8,withoutVents,[target]).hits.length,1,'Uncovered control target is reachable');
    assert.equal(castRay(origin,direction,8,harbor.layout.colliders,[target]).hits.length,0,'Vent blocks damage to a player behind it');
  }
  const top=rayWorld(at(0,10,0),{x:0,y:-1,z:0},harbor.layout.colliders,3);
  assert.equal(top.n,2);assert(Math.abs(top.t-1.11)<1e-5,'Cap top supports landing');ventRays++;
  for(const q of [-1,1])for(const crouch of [false,true]) {
    const from=at(0,8.2,q*4.5),direction=dir(0,-q),yaw=Math.atan2(-direction.x,-direction.z);
    const move=colliders=>{
      const s=newMove(from.x,from.y,from.z,yaw);
      for(let i=0;i<90;i++)stepMove(s,{...NO_MOVE,fwd:1,sprint:true,crouch},colliders,DT);
      return s;
    };
    const stopped=move(harbor.layout.colliders),control=move(withoutVents);
    const progress=s=>(s.x-from.x)*direction.x+(s.z-from.z)*direction.z;
    const limit=(4.5-2.9)*MAP_SCALE-BODY.RADIUS;
    assert(progress(stopped)>.1&&progress(stopped)<=limit+.002,'Walking/crouching stops outside vent body');
    assert(progress(control)>limit+.3,'Same input crosses the old non-solid vent');ventWalks++;
  }
  const from=at(0,10,0),fall=newMove(from.x,from.y,from.z,0);
  for(let i=0;i<120;i++)stepMove(fall,NO_MOVE,harbor.layout.colliders,DT);
  assert(Math.abs(fall.y-8.89)<.002,'Player lands on the vent cap instead of falling through it');
}
console.log(`✓ Harbor roof vents: ${ventRays} face/top rays, ${ventWalks} movement approaches, cover and landing on all four sheds`);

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
