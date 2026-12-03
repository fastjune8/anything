// Regenerate the three playable maps together with their shared collision recipes.
import fs from 'node:fs';
import { ARCHITECTURE, architectureSolids, MAP_SCALE as S, FOOTPRINTS, CORE_CEILING, CORE_LIGHTS, footprintSlabs } from '../../../shared/maps/architecture.js';
import { modelBounds } from './build_assets.mjs';
import { buildLayout } from '../../../shared/maps/build.js';
import { overlapTop } from '../../../shared/sim/movement.js';
import { BODY } from '../../../shared/sim/config.js';
import { formatContent } from '../../../shared/content/format.js';
const round=v=>Math.round(v*1e6)/1e6;
const bounds=Object.fromEntries(Object.keys(ARCHITECTURE).map(id=>[id,modelBounds(id)]));
function create(id,name,spawn,A,half) {
  const objects=[], flip=([x,z])=>[-x,id==='courtyard'?z:-z];
  const box=(x,z,w,d,h=1.2,mat='concrete',tint='#c5b8a1',y=0,extra={})=>objects.push({type:'box',x:x*S,z:z*S,w:w*S,d:d*S,h,y,mat,tint,...extra});
  const model=(kind,x,z,rot=0)=>{
    const id='theme_'+kind;
    const angle=rot*Math.PI/180,co=Math.round(Math.cos(angle)),si=Math.round(Math.sin(angle));
    for(const o of architectureSolids(kind)) {
      const xx=x+o.x*co-o.z*si,zz=z+o.x*si+o.z*co;
      const c={...o,x:xx*S,z:zz*S,replacedBy:id};
      for(const k of ['w','d','len']) if(c[k]!==undefined) c[k]*=S;
      if(rot) c.rot=rot;
      objects.push(c);
    }
    objects.push({type:'asset',id,x:x*S,z:z*S,...bounds[kind],...(rot?{rot}:{} )});
  };
  const pair=(kind,x,z)=>{model(kind,x,z);const p=flip([x,z]);model(kind,...p,id==='courtyard'?0:180);};
  const platform=(x,z,w,d,y)=>objects.push({type:'platform',x:x*S,z:z*S,w:w*S,d:d*S,y,t:.35,mat:id==='shiftcore'?'metal':'concrete',pillars:true});
  const slope=(type,x,z,w,len,h,dir)=>objects.push({type,x:x*S,z:z*S,w:w*S,len:len*S,h,dir,mat:'concrete'});
  // Visible perimeter parapets match collision; taller invisible safety bounds prevent escaping via skills.
  const P=FOOTPRINTS[id];
  for(let i=0;i<P.length;i++) {
    const [a,b]=[P[i],P[(i+1)%P.length]],x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,w=Math.abs(a[0]-b[0])||.5,d=Math.abs(a[1]-b[1])||.5;
    const wallHeight=id==='shiftcore'?CORE_CEILING+.6:id==='aster'?1.2:3.2;
    box(x,z,w,d,wallHeight,'concrete',id==='aster'?'#b7aa8e':id==='shiftcore'?'#64716c':'#b4a788');
    box(x,z,w,d,28-wallHeight,'concrete','#ffffff',wallHeight,{invisible:true,noImpact:true});
  }
  if(id==='courtyard') {
    pair('town_block',-53.5,-4); pair('town_house',-40,-17.5); pair('town_house',-20.5,-20.5);
    pair('arcade',-35,6); model('theatre',0,29); model('arcade',0,-31);
    for(const q of [-1,1]) {
      platform(q*22,24,18,14,3.5); slope('stairs',q*34,22,6,10,3.5,'n'); platform(q*34,29,6,4,3.5);
      box(q*43,-34,1.2,8,3.2,'concrete','#b29d79');
      // Upper gallery balustrades have open views toward the courtyard.
      box(q*22,30.7,18,.35,1,'concrete','#b1a688',3.5);
      box(q*17,19,5,1,1.1,'concrete','#c1ad83',3.5);
      // Offset colonnades replace the closed rectangular C room.
      for(const z of [-7,7]) { box(q*11,z,.7,.7,3.3); box(q*5.6,z,.7,.7,3.3); box(q*8.3,z,6,.6,.5,'concrete','#c9bb9c',3.2); }
      box(q*11,0,.6,5,1.15); model('planter',q*32,-31);
      box(q*9,-19,2,5,1.1,'concrete','#b29c77');
    }
    box(0,0,2.2,2.2,1.1,'concrete','#c6b493');
    box(0,0,.7,.7,3.1,'concrete','#756e58',1.1);
  } else if(id==='aster') {
    pair('harbor_shed',-30,15); pair('harbor_shed',-18,-27);
    pair('lighthouse',18,39); pair('dock_crane',-49,-7);
    for(const q of [-1,1]) {
      platform(q*-15,q*14,8,12,3);
      slope('stairs',q*-15,q*24.5,8,9,3,q===1?'s':'n');
      box(q*-18.8,q*14,.35,12,1,'wood','#a58a60',3);
      model('cargo_stack',q*-34,q*-12);
      box(q*-43,q*-18,1.4,7,3.2,'concrete','#b8a98b');
      // Broken quay walls leave broad crossing routes and oblique angles around C.
      box(q*-10,q*-4,.7,8,2.4,'concrete','#c7bea4');
      box(q*-5,q*9,10,.7,2.4,'concrete','#c7bea4');
      objects.push({type:'container',x:q*-32*S,z:q*-27*S,axis:'x',tint:'#748179'});
      for(const [x,z] of [[-39,0],[-10,-13]]) objects.push({type:'crate',x:q*x*S,z:q*z*S,s:1.3});
    }
    model('lighthouse',0,0);
  } else {
    // Closed roof and walls share exact footprint edges and physically block rays/movement.
    for(const r of footprintSlabs(P)) box(r.x,r.z,r.w,r.d,.35,'metal','#55635f',CORE_CEILING);
    for(const [x,z] of CORE_LIGHTS) box(x,z,5,.8,.35,'metal','#354742',CORE_CEILING-.35);
    pair('turbine',-29,0); pair('machine_gate',-44,0); model('reactor',0,0);
    pair('machine_gate',0,-29);
    for(const q of [-1,1]) {
      // 4m gallery feeds the central balcony, with a ground-level underpass.
      slope('ramp',q*-33,q*-29,6,20,4,q===1?'e':'w');
      platform(q*-19,q*-13,8,38,4); platform(q*-11.5,q*-17.5,7,15,4);
      box(q*-22.8,q*-10,.35,30,1.1,'metal','#7e8b78',4);
      box(q*-11.5,q*-10.2,7,.35,1,'metal','#b29a61',4);
      box(q*-43,q*-6,7,1.5,3,'concrete','#657470');
      model('transformer',q*-30,q*15);
      box(q*-13,q*4,1.2,8,2.4,'metal','#7c8c80');
      box(q*-5,q*-13,9,1.2,2.4,'metal','#7c8c80');
      // Pipe gantries are fully collidable overhead beams; they don't obscure standing eye level.
      box(q*-17,q*17,.7,.7,8,'metal','#9b895f');
      box(q*-17,q*-17,.7,.7,8,'metal','#9b895f');
      box(q*-17,0,.8,35,.8,'metal','#9b895f',7.2);
      box(q*-8,q*23,16,.7,.7,'metal','#8a987e',7.5);
      for(const x of [-16,0]) box(q*x,q*23,.35,.35,CORE_CEILING-8.2,'metal','#8a987e',8.2);
    }
  }
  const team0=[spawn,[spawn[0],spawn[1]+2],[spawn[0],spawn[1]-2],[spawn[0]+2,spawn[1]],[spawn[0]-2,spawn[1]]];
  const map={id,name,half:half*S,look:id,presentation:{theme:id,scale:S,revision:2,...(id==='shiftcore'?{enclosed:true}:{})},objects,spawns:{team:[team0,team0.map(flip)].map(t=>t.map(p=>p.map(v=>v*S))),ffa:[]},zones:[{id:'A',x:A[0]*S,z:A[1]*S,r:5.5*S},{id:'B',x:flip(A)[0]*S,z:flip(A)[1]*S,r:5.5*S},{id:'C',x:0,z:0,r:7.5*S}].map(z=>({...z,name:z.id+' '+(id==='courtyard'?'극장 지구':id==='aster'?'항만':'동력실'),height:2.4,below:.25}))};
  const cs=buildLayout(map).colliders;
  for(const t of map.spawns.team) for(const p of t) map.spawns.ffa.push(p);
  for(const [x,z] of [[-8,18],[8,-18],[-25,-12],[25,12],[-39,6],[39,-6]]) if(overlapTop(cs,x*S,0,z*S,BODY.STAND_H)===-Infinity) map.spawns.ffa.push([x*S,z*S]);
  // Stable decimal output also prevents tiny symmetry differences in server collision.
  return JSON.parse(JSON.stringify(map,(k,v)=>typeof v==='number'?round(v):v));
}
export const makeThemedMaps=()=>[
  create('courtyard','골목극장',[-50,-34],[-30,-20],58),
  create('aster','아스테르 항만',[-54,-16],[-33,-23],62),
  create('shiftcore','교차 동력실',[-51,0],[-32,-20],57),
];
if(process.argv[1]===new URL(import.meta.url).pathname) for(const map of makeThemedMaps()) {
  fs.writeFileSync(new URL(`../../../content/maps/${map.id}.json`,import.meta.url),formatContent(map));
  console.log(`${map.id}: ${map.objects.length} objects, ${buildLayout(map).colliders.length} colliders`);
}
