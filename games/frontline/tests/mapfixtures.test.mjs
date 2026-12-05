import assert from 'node:assert/strict';
import { ARCHITECTURE, MAP_SCALE as S } from '../shared/maps/architecture.js';
import { elbowPoint } from '../shared/maps/pipes.js';
import { getMap } from '../shared/maps/index.js';
import { rayWorld } from '../shared/collision.js';

for(const id of ['core_gallery','core_balcony','harbor_gallery'])assert(!ARCHITECTURE[id].some(p=>p.kind==='beam'),'No unsupported diagonal stubs beneath decks');
const benches=getMap('courtyard').layout.assets.filter(a=>a.id==='theme_bench');
assert.equal(benches.length,4);for(const b of benches)assert.equal(b.rot,b.x>0?270:90,'All four benches face the reversed direction');

const core=getMap('shiftcore'),cs=core.layout.colliders;
let joins=0,rays=0;
for(const id of ['pipe_gantry','turbine']) {
  const parts=ARCHITECTURE[id];
  for(const p of parts.filter(p=>p.kind==='elbow'))for(const t of [0,1]) {
    const end=elbowPoint(p,t),line=parts.find(b=>b.pipe&&[b.a,b.b].some(a=>Math.hypot(...a.map((v,i)=>v-end[i]))<1e-6));
    assert(line,'Every elbow meets a real pipe segment');assert.equal(line.r,p.r,'Joint bore remains constant');
    const tangent=t?p.u.map(v=>-v):p.v,v=line.b.map((x,i)=>x-line.a[i]),len=Math.hypot(...v);
    assert(Math.abs(tangent.reduce((sum,x,i)=>sum+x*v[i]/len,0))>.999999,'The elbow tangent follows the straight pipe');joins++;
  }
}
for(const a of core.layout.assets.filter(a=>a.id==='theme_pipe_gantry'))for(const p of ARCHITECTURE.pipe_gantry.filter(p=>p.kind==='elbow'))for(const t of Array.from({length:65},(_,i)=>i/64)) {
  const at=elbowPoint(p,t),o={x:a.x+at[0]*S+1.5,y:at[1],z:a.z+at[2]*S};
  const hit=rayWorld(o,{x:-1,y:0,z:0},cs,2);
  assert(hit.n>=0&&Math.abs(hit.t-(1.5-p.r*S))<.015,'Shots hit the curved connection rather than an empty square corner');rays++;
}
console.log(`✓ Removed deck stubs, four reversed benches, ${joins} tangent pipe joins and ${rays} placed elbow hits`);
