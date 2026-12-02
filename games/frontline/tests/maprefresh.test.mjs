import fs from 'node:fs';
import assert from 'node:assert/strict';
import { makeBlockouts } from '../tools/maps/gen_v2_maps.mjs';
import { compactMap } from '../tools/maps/compact.mjs';
import { buildLayout, expandObject } from '../shared/maps/build.js';
import { checkMap } from '../shared/content/schema.js';
import { getLook } from '../shared/looks.js';
import { rayWorld } from '../shared/collision.js';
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
for (const base of makeBlockouts()) {
  const map = JSON.parse(fs.readFileSync(new URL(`../content/maps/${base.id}.json`, import.meta.url)));
  assert.deepEqual(checkMap(map), []);
  assert.deepEqual(map, compactMap(base), `${base.id}: generated data is reproducible`);
  const old = buildLayout(base), current = buildLayout(map), physical = buildLayout({ ...map, presentation: undefined });
  assert.deepEqual(current.colliders, physical.colliders, 'Dressing cannot change movement or bullet collision');
  assert.equal(current.colliders.length, old.colliders.length);
  assert(current.boxes.filter(b => b.decor).every(b => b.noCollide && b.noShadow));
  assert(map.spawns.team.flat().concat(map.spawns.ffa).every(([x,z]) => overlapTop(current.colliders,x,0,z,BODY.STAND_H) === -Infinity));
  assert(close(map.half, base.half * 0.88));
  // Every collidable part keeps its vertical interval. Platforms retain standard 0.35m support posts.
  for (let i = 0; i < base.objects.length; i++) {
    const a = expandObject(base.objects[i]).boxes.filter(b => !b.noCollide), b = expandObject(map.objects[i]).boxes.filter(b => !b.noCollide);
    assert.equal(a.length,b.length);
    for (let j = 0; j < a.length; j++) {
      assert(close(a[j].y,b[j].y) && close(a[j].h,b[j].h));
      if (base.objects[i].type === 'platform' && close(a[j].w,.35) && close(a[j].d,.35)) { assert(close(b[j].w, 0.35) && close(b[j].d, 0.35)); continue; }
      for (const k of ['x','z','w','d']) assert(close(b[j][k],a[j][k]*.88), `${base.id} ${i}/${j}: horizontal ${k}`);
    }
  }
  // Both versions must block the same horizontal firing lanes at player eye height.
  for (const [x,z] of base.spawns.team.flat()) {
    const length = Math.hypot(x,z), direction = {x:-x/length,y:0,z:-z/length};
    const originalHit = rayWorld({x,y:1.52,z},direction,old.colliders,200).t;
    const compactHit = rayWorld({x:x*.88,y:1.52,z:z*.88},direction,current.colliders,176).t;
    assert(close(compactHit,originalHit*.88,.06), `${base.id}: spawn firing lane preserved`);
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
  for (let ix = -base.half; ix < 0; ix++) for (let iz = -base.half; iz <= base.half; iz++) {
    const x = Math.round(ix*.88*1e6)/1e6, z = Math.round(iz*.88*1e6)/1e6;
    const zz = map.id === 'courtyard' ? z : -z;
    for (const y of [0, map.id === 'courtyard' ? 3.5 : map.id === 'aster' ? 3 : 4]) {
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
  const bypass = route(map,[A.x,A.z],(x,z)=>Math.hypot(x-B.x,z-B.z)<B.r-.6,(x,z)=>Math.abs(x)<bounds[0]*.88+.35 && Math.abs(z)<bounds[1]*.88+.35);
  assert(Number.isFinite(bypass),`${base.id}: A/B bypass outside the entire central room`);
  // Walk each stair/ramp at human size, without jump or movement skills.
  const slopes = [];
  for (const o of map.objects.filter(o => ['stairs','ramp'].includes(o.type))) {
    const dirs = { n:[0,1],s:[0,-1],e:[1,0],w:[-1,0] }, [dx,dz] = dirs[o.dir];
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
  for (const zone of map.zones) {
    assert(insideZone({ x:zone.x, y:0,z:zone.z },zone));
    assert(!insideZone({x:zone.x,y:2.4,z:zone.z},zone));
    assert(!insideZone({x:zone.x,y:-.3,z:zone.z},zone));
  }
  report.push({id:map.id,side:map.half*2,colliders:current.colliders.length,decor:current.boxes.filter(b=>b.decor).length,routes,bypass,slopes});
  console.log(`✓ ${map.id}: scale, unchanged heights/collision count, symmetry, routes, stairs, ground-only zones`);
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
