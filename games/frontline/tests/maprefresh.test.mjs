import fs from 'node:fs';
import assert from 'node:assert/strict';
import { makeThemedMaps } from '../tools/maps/themed/gen_maps.mjs';
import { rayWorld } from '../shared/collision.js';
import { FOOTPRINTS, MAP_SCALE } from '../shared/maps/architecture.js';
import { buildLayout } from '../shared/maps/build.js';
import { checkMap } from '../shared/content/schema.js';
import { getLook } from '../shared/looks.js';
import { insideZone } from '../shared/sim/domination.js';
import { createDomination } from '../server/game/modes/domination.js';
import { BODY, DT } from '../shared/sim/config.js';
import { newMove, NO_MOVE, overlapTop, stepMove } from '../shared/sim/movement.js';
const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const report = [];
// BFS with the actual player radius, blocked C room or home zone as appropriate.
function route(map, start, goal, avoid) {
  const cs = buildLayout(map).colliders, cell = 0.5 * (map.presentation?.scale || 1), H = map.half;
  const N = Math.round(2 * H / cell) + 1, index = (x, z) => Math.round((z + H) / cell) * N + Math.round((x + H) / cell);
  const xy = i => [-H + i % N * cell, -H + Math.floor(i / N) * cell];
  const blocked = new Int8Array(N * N).fill(-1), seen = new Int32Array(N * N).fill(-1);
  const free = i => {
    if (i < 0 || i >= N * N) return false;
    if (blocked[i] < 0) { const [x, z] = xy(i); blocked[i] = avoid(x, z) || overlapTop(cs, x, 0, z, BODY.STAND_H) !== -Infinity ? 1 : 0; }
    return !blocked[i];
  };
  const first = index(...start), q = [first]; assert(free(first), `${map.id}: route start is free`); seen[first] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], [x, z] = xy(i);
    if (goal(x, z)) return seen[i] * cell;
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const xx = i % N + dx, zz = Math.floor(i / N) + dz;
      if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
      const j = zz * N + xx;
      if (seen[j] < 0 && free(j)) { seen[j] = seen[i] + 1; q.push(j); }
    }
  }
  return Infinity;
}
for (const base of makeThemedMaps()) {
  const map = JSON.parse(fs.readFileSync(new URL(`../content/maps/${base.id}.json`, import.meta.url)));
  assert.deepEqual(checkMap(map), []);
  assert.deepEqual(map, base, `${base.id}: generated data is reproducible`);
  const current = buildLayout(map), physical = buildLayout({ ...map, presentation: undefined });
  assert.deepEqual(current.colliders, physical.colliders, 'Visual dressing cannot change movement or bullet collision');
  assert.equal(current.signs.length,0,'All decorative signs removed');
  assert(map.objects.filter(o=>o.type==='asset').length>=7,'Real architecture models are placed');
  assert(map.spawns.team.flat().concat(map.spawns.ffa).every(([x,z]) => overlapTop(current.colliders,x,0,z,BODY.STAND_H) === -Infinity),'All spawn volumes clear at full player height');
  assert.equal(map.presentation.scale,MAP_SCALE);
  const S=map.presentation.scale;
  if(map.id==='courtyard') {
    assert(!map.objects.some(o=>o.id==='theme_arcade'||o.replacedBy==='theme_arcade'),'Removed arcades leave no model or invisible collision behind');
    for(const [x,z] of [[-35,6],[35,6],[0,-31]])for(const dx of [-4,0,4])for(const dz of [-1,1,3.8]) {
      assert.equal(overlapTop(current.colliders,(x+dx)*S,0,(z+dz)*S,BODY.STAND_H),-Infinity,'Former arcade floor stays clear');
    }
    const edges=FOOTPRINTS.courtyard;
    for(let i=0;i<edges.length;i++) {
      const a=edges[i],b=edges[(i+1)%edges.length],x=(a[0]+b[0])/2*S,z=(a[1]+b[1])/2*S;
      assert(overlapTop(current.colliders,x,0,z,BODY.STAND_H)>3,'Boundary masonry blocks ground exit');
      assert(overlapTop(current.colliders,x,8,z,BODY.STAND_H)>20,'High safety boundary remains');
    }
  }
  assert(FOOTPRINTS[map.id].length>=16,'Theme footprint is shaped rather than square');
  const [spawn0,spawn1]=map.spawns.team.map(t=>t[0]);
  const distance=Math.hypot(spawn1[0]-spawn0[0],spawn1[1]-spawn0[1]);
  assert(rayWorld({x:spawn0[0],y:1.52,z:spawn0[1]}, {x:(spawn1[0]-spawn0[0])/distance,y:0,z:(spawn1[1]-spawn0[1])/distance}, current.colliders,distance).t<distance-2,'Opposing spawns have solid sightline protection');
  // Walk through the real warehouse portals and open arcade at full standing height.
  for(const a of map.objects.filter(o=>o.type==='asset' && ['theme_harbor_shed','theme_arcade'].includes(o.id))) {
    const shed=a.id==='theme_harbor_shed', distance=(shed?18:15)*S;
    const dx=shed?0:1,dz=shed?1:0;
    const state=newMove(a.x-dx*distance/2,0,a.z+(shed?-distance/2:1.3*S),Math.atan2(-dx,-dz));
    const start=[state.x,state.z];
    for(let i=0;i<Math.ceil((distance/4.8+.1)/DT);i++)stepMove(state,{...NO_MOVE,fwd:1},current.colliders,DT);
    assert(Math.hypot(state.x-start[0],state.z-start[1])>=distance-.2,`${map.id}: ${a.id} passage clear at human scale`);
  }
  // High-saturation team reds/blues are reserved for players and control-point ownership.
  for (const m of Object.values(getLook(map.look).materials)) for (const key of ['base','line','accent','trim']) {
    if (!m[key]) continue;
    const [r,g,b] = [1,3,5].map(i=>parseInt(m[key].slice(i,i+2),16)/255), hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
    let hue = !d ? 0 : hi===r ? 60*((g-b)/d%6) : hi===g ? 60*((b-r)/d+2) : 60*((r-g)/d+4);
    hue=(hue+360)%360;
    assert(!(hi && d/hi>=.3 && (hue>=340 || hue<=20 || (hue>=190 && hue<=235))), `${base.id}: reserved team hue ${m[key]}`);
  }
  // Geometry symmetry (original exterior height variations are excluded; navigable occupancy is checked).
  let symmetry = 0;
  for (let ix = -Math.ceil(base.half/S); ix < 0; ix++) for (let iz = -Math.ceil(base.half/S); iz <= Math.ceil(base.half/S); iz++) {
    const x = Math.round(ix*S*1e6)/1e6, z = Math.round(iz*S*1e6)/1e6;
    const zz = map.id === 'courtyard' ? z : -z;
    for (const y of [0, map.id === 'courtyard' ? 3.5 : map.id === 'aster' ? 3 : 4, 7, 9]) {
      const a = overlapTop(current.colliders,x,y,z,BODY.STAND_H), b = overlapTop(current.colliders,-x,y,zz,BODY.STAND_H);
      if ((a === -Infinity) !== (b === -Infinity)) symmetry++;
    }
  }
  assert.equal(symmetry,0,`${base.id}: symmetric ground/upper traversal`);
  const C = map.zones[2], A = map.zones[0], B = map.zones[1];
  const reachC = (x,z) => Math.hypot(x-C.x,z-C.z) < C.r - .6;
  const routes = map.spawns.team.map((sp,i) => route(map,sp[0],reachC,(x,z) => Math.hypot(x-map.zones[i].x,z-map.zones[i].z) <= map.zones[i].r));
  assert(routes.every(Number.isFinite),`${base.id}: direct route avoids home control point`);
  assert(close(routes[0],routes[1],.9), `${base.id}: equal team travel distance`);
  const bounds = base.id === 'courtyard' ? [13,12] : base.id === 'aster' ? [12,10] : [15,15];
  const bypass = route(map,[A.x,A.z],(x,z)=>Math.hypot(x-B.x,z-B.z)<B.r-.6,(x,z)=>Math.abs(x)<bounds[0]*S+.35 && Math.abs(z)<bounds[1]*S+.35);
  assert(Number.isFinite(bypass),`${base.id}: A/B bypass outside the entire central room`);
  // Walk each stair/ramp at human size, without jump or movement skills.
  const slopes = [];
  for (const o of map.objects.filter(o => ['stairs','ramp'].includes(o.type) && (!o.replacedBy || /_(stairs|ramp)$/.test(o.replacedBy)))) {
    const dirs = { n:[0,1],s:[0,-1],e:[1,0],w:[-1,0] };let [dx,dz]=dirs[o.dir];
    for(let a=0;a<(o.rot||0);a+=90)[dx,dz]=[-dz,dx];
    for (const q of o.sym ? [1,-1] : [1]) {
      const sx=q*(o.x-dx*(o.len/2+1)), sz=q*(o.z-dz*(o.len/2+1));
      const state = newMove(sx,0,sz,Math.atan2(-dx*q,-dz*q));
      const length=o.len+1.65, ticks=Math.ceil((length/4.8+.3)/DT);
      for(let t=0;t<ticks;t++) stepMove(state,{...NO_MOVE,fwd:1},current.colliders,DT);
      const traveled=Math.hypot(state.x-sx,state.z-sz);
      assert(traveled>o.len+1,`${base.id}: ${o.type} traversable (${traveled.toFixed(2)}m)`);
      assert(state.y >= o.h-.1,`${base.id}: ${o.type} reaches upper landing y=${state.y}`);
      slopes.push({type:o.type,width:o.w,length:o.len,top:state.y});
    }
  }
  assert.equal(slopes.length,2,'Both authored ascent routes are walked');
  for (const zone of map.zones) {
    assert(insideZone({ x:zone.x, y:0,z:zone.z },zone));
    assert(!insideZone({x:zone.x,y:2.4,z:zone.z},zone));
    assert(!insideZone({x:zone.x,y:-.3,z:zone.z},zone));
  }
  report.push({id:map.id,side:map.half*2,colliders:current.colliders.length,decor:current.boxes.filter(b=>b.decor).length,routes,bypass,slopes});
  console.log(`✓ ${map.id}: new architecture, no signs, symmetry, routes, stairs, ground-only zones`);
}
// Real server capture integration: a player above C must contribute zero players/score.
const zone={id:'C',x:0,z:0,r:7,height:2.4,below:.25};
const player={id:1,team:0,alive:true,ps:{x:0,y:3,z:0},caps:0};
const room={cfg:{dom:{height:4,speedup:[1],capture:1,scoreRate:.25}},map:{zones:[zone]},players:new Map([[1,player]]),scores:[0,0],goal:100,overtime:false,emit(){}};
const rules=createDomination(room); for(let i=0;i<120;i++) rules.tick(DT,false,false);
assert.equal(rules.snapshot().dom.pts[0][0],-1);
player.ps.y=0; for(let i=0;i<120;i++) rules.tick(DT,false,false);
assert.equal(rules.snapshot().dom.pts[0][0],0);
assert.equal(rules.snapshot().dom.zones[0][6],2.4);
console.log('✓ server integration: gallery excluded, ground captures, height serialized');
console.log(JSON.stringify(report,null,2));
