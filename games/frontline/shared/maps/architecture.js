// Authoring source for both GLB meshes and collision. Metres before horizontal compaction.
// Main solids have matching collision; small recessed details and roof fixtures are visual only.
// A further 12% horizontal reduction from the previous .88-sized layouts.
// Character size, cover heights and floor levels remain in physical metres.
export const MAP_SCALE = .7744;
const C = { stone:'#c5b8a1', cream:'#ded1ad', clay:'#a47c54', roof:'#4c6662', dark:'#334342', metal:'#667a76', trim:'#dccba2', window:'#344c4a', brass:'#b99554' };
function recipe(make) {
  const p=[];
  const box=(x,y,z,w,h,d,color=C.stone,solid=true)=>{ const part={kind:'box',x,y,z,w,h,d,color,solid};p.push(part);return part; };
  const cyl=(x,y,z,r,h,color=C.metal,solid=true,top=r)=>p.push({kind:'cyl',x,y,z,w:r*2,h,d:r*2,top,color,solid});
  const roof=(x,y,z,w,h,d,color=C.roof)=>{ for(const q of [-1,1]) p.push({kind:'ramp',x:x+q*w/4,y,z,w:w/2,h,d,color,solid:true,dir:q<0?'e':'w'}); for(let zz=z-d/2+.7;zz<z+d/2;zz+=1.4) for(const q of [-1,1]) p.push({kind:'beam',a:[x,y+h+.02,zz],b:[x+q*w/2,y+.02,zz],r:.025,color:'#78908a',solid:false}); };
  const detail=(x,y,z,w,h,d,color)=>box(x,y,z,w,h,d,color,false);
  // Explicit facade normal: an arcade's interior wall does not face away from the model origin.
  // Window trim is authored once, in facade_parts.mjs, instead of stacked legacy/new frames.
  const pane=(x,y,z,w,h,d,face)=>p.push({kind:'box',x,y,z,w,h,d,color:C.window,solid:false,role:'window',face});
  const beam=(a,b,r,color=C.metal)=>p.push({kind:'beam',a,b,r,color,solid:false});
  // Arched stone voussoirs, modelled as individual wedge segments above the clear opening.
  const arch=(x,y,z,r,thick,depth,color=C.trim)=>p.push({kind:'arch',x,y,z,r,thick,depth,color,solid:false});
  const windows=(w,d,h,cz=0)=>{ for(const q of [-1,1]) for(let x=-w/2+1.5;x<w/2-1;x+=3) for(let y=2.7;y<h-1;y+=2.8) {
    pane(x,y,cz+q*(d/2+.025),1.25,1.55,.06,q>0?'pz':'nz');
  }};
  make({box,cyl,roof,detail,beam,arch,windows,pane}); return p;
}
export const ARCHITECTURE = {
  town_house: recipe(({box,roof,detail,windows,pane})=>{
    box(0,0,0,6,5.5,15,C.clay); roof(0,5.5,0,6,1.9,15);
    windows(6,15,5.5);
    for(const q of [-1,1]) { detail(q*3.04,3.4,0,.08,.15,14.9,C.trim);
      for(let z=-6;z<=6;z+=3) pane(q*3.04,1,z,.07,1.8,1.6,q>0?'px':'nx'); }
    for(const x of [-1.6,1.6]) { box(x,5.4,3,.7,2.9,.8,C.stone); detail(x,8.3,3,.9,.15,1,C.dark); }
  }),
  town_block: recipe(({box,roof,pane})=>{
    // Three attached houses with unequal rooflines; their street wall stays continuous.
    for(const [z,d,h,color] of [[-9.5,9,7.2,'#b89870'],[0,10,9.2,'#c7c2a2'],[9.5,9,8,'#ddd1b2']]) {
      box(0,0,z,9,h,d,color); roof(0,h,z,9,2.2,d);
      box(0,h+1.8,z,.7,1.7,.8,C.stone);
      for(const q of [-1,1]) for(let dz=-d/2+1.4;dz<d/2-1;dz+=2.8) for(let y=1.1;y<h-1;y+=2.7) {
        pane(q*4.54,Math.min(y,h-2.1),z+dz,.08,1.5,1.3,q>0?'px':'nx');
      }
    }
  }),
  theatre: recipe(({box,roof,detail,arch,pane})=>{
    // One continuous portico plane: arches, piers and canopy share their bearings.
    // The fly tower stands on a flat hall roof, so no pitched roof cuts through it.
    box(0,0,3,14,7.8,10,C.cream); box(0,7.8,3,14.2,.3,10.2,C.roof);
    box(0,8.1,5,8,2.9,6,C.clay); roof(0,11,5,8,1.6,6);
    for(const q of [-1,1]) { box(q*9,0,3,4,5.65,10,C.clay); roof(q*9,5.65,3,4,1.3,10); }
    const front=-5.8;
    for(const x of [-9,-3,3,9]) {
      box(x,0,front,.7,5.65,.7,C.stone); detail(x,0,front,.9,.3,.9,C.trim);
    }
    box(0,5.65,-4.1,22,.35,4.3,C.cream);
    detail(0,6,-4.1,22.15,.16,4.4,C.roof);
    for(const x of [-6,0,6]) {
      arch(x,2.6,front,2.65,.38,.32);
      detail(x,0,-2.025,2,2.8,.06,C.dark); arch(x,2.8,-2.025,1,.18,.06);
    }
    // Upper windows only: door and window outlines no longer cross each other.
    for(const q of [-1,1]) for(const x of [-4.5,0,4.5]) {
      pane(x,6.4,3+q*5.03,1.5,1.1,.06,q>0?'pz':'nz');
    }
  }),
  arcade: recipe(({box,roof,arch,pane})=>{
    // The slab supplies the top 0.35m of the visible wall. Preserve the original
    // collision union while avoiding two exposed faces on the back cornice.
    box(0,0,3.8,12,5.5,.4,C.clay).renderHeight=5.15;
    for(const x of [-5.7,0,5.7]) box(x,0,-1.15,.5,5.15,.6,C.stone);
    box(0,5.15,1.2,12,.35,5.6,C.cream); roof(0,5.5,1.2,12,1.3,5.6);
    for(const x of [-2.85,2.85]) arch(x,2.3,-1.15,2.55,.32,.24);
    for(const x of [-4,4]) pane(x,.8,3.575,2,1.6,.06,'nz');
  }),
  harbor_shed: recipe(({box,roof,detail,beam})=>{
    // Portal warehouse: two 3.8m-high exits and a clear interior cargo lane.
    for(const q of [-1,1]) { box(q*6.7,0,0,.6,5.2,16,C.cream); box(q*4.5,0,-7.7,4.4,5.2,.6,C.cream); box(q*4.5,0,7.7,4.4,5.2,.6,C.cream); }
    for(const q of [-1,1]) box(0,3.8,q*7.7,4.6,1.4,.6,C.roof);
    roof(0,5.2,0,14,3,16,C.roof);
    for(const q of [-1,1]) for(const z of [-7,-3.5,0,3.5,7]) { detail(q*7.04,0,z,.08,5.15,.18,C.clay); }
    for(const q of [-1,1]) { detail(0,3.5,q*8.04,4.4,.22,.1,C.brass); beam([-6,5.25,q*8.04],[0,7.9,q*8.04],.14,C.trim); beam([0,7.9,q*8.04],[6,5.25,q*8.04],.14,C.trim); }
    box(-4.3,0,2,2.8,1.4,3,C.clay); box(4.3,0,-2,2.8,1.4,3,C.clay);
  }),
  lighthouse: recipe(({cyl,detail,box})=>{
    cyl(0,0,0,2.3,.5,C.stone); cyl(0,.5,0,1.85,7,C.cream);
    cyl(0,3.1,0,1.88,.4,C.clay,false); cyl(0,6.7,0,2.2,.35,C.roof);
    cyl(0,7.5,0,1.45,1.8,C.window); cyl(0,9.3,0,1.9,1.5,C.roof,true,0);
    for(const q of [-1,1]) { box(q*1.35,7.5,0,.12,1.8,.12,C.brass); detail(0,8.1,q*1.45,1.4,.4,.08,'#e6d3a2'); }
    cyl(0,10.8,0,.08,.7,C.brass,false);
  }),
  dock_crane: recipe(({box,beam,cyl,detail})=>{
    for(const q of [-1,1]) {
      box(q*3,0,0,.65,8,.65,C.brass);
      box(q*3,0,0,1.1,.22,1.1,C.metal);
    }
    box(0,8,0,7,.65,1.1,C.brass);
    box(0,8.65,0,1,5.5,1,C.metal); // mast reaches the stay apex
    box(3,11.5,0,14,.55,.65,C.brass);
    beam([-4,11.7,0],[0,14,0],.13); beam([0,14,0],[10,11.7,0],.13);
    beam([8,11.5,0],[8,5,0],.05,C.dark); cyl(8,4.8,0,.25,.3,C.metal,false);
    box(-2,8.65,0,2.4,2.3,2,C.roof); // cabin bears on the header, clear of the legs
    for(const q of [-1,1]) detail(-2,9.3,q*1.025,2.1,1.1,.06,C.window);
  }),
  turbine: recipe(({box,cyl,detail,beam})=>{
    box(0,0,0,8,.65,14,C.stone);
    for(const z of [-4,4]) { cyl(0,.65,z,3,5.2,C.metal); cyl(0,5.85,z,2.8,.7,C.brass); cyl(0,6.55,z,2.1,1,C.roof); cyl(0,7.55,z,2.35,.25,C.dark,false);
      for(const q of [-1,1]) { detail(q*3.02,2.6,z,.08,.4,2,C.brass); }
    }
    box(0,1.1,0,2,3,2,C.roof);
    for(const q of [-1,1]) { box(q*3.5,.65,0,.45,5.8,.45,C.clay); beam([q*3.5,6.3,-4],[q*3.5,6.3,4],.2,C.brass); for(const z of [-4,4]) beam([q*3.5,6.3,z],[q*2.7,6.3,z],.2,C.brass); }
  }),
  reactor: recipe(({box,cyl,detail})=>{
    cyl(0,0,0,2.6,.45,C.stone); cyl(0,.45,0,2.1,5.7,C.metal);
    cyl(0,5.8,0,2.65,.55,C.brass); cyl(0,6.35,0,1.6,1.2,C.roof);
    for(const q of [-1,1]) { box(q*2.35,0,0,.55,5.8,1,C.clay); box(0,0,q*2.35,1,5.8,.55,C.clay); detail(0,3.6,q*2.64,.8,1.2,.06,'#b9cba2'); }
    cyl(0,7.55,0,.55,1.4,C.brass);
  }),
  planter: recipe(({box,detail,cyl})=>{
    box(0,0,0,6,1.05,1.4,C.stone); detail(0,1.05,0,5.7,.04,1.1,'#4c5142');
    for(const q of [-1,1]) detail(0,.35,q*.71,5.85,.22,.06,C.clay);
    for(const x of [-2.6,-1.3,0,1.3,2.6]) cyl(x,1.09,0,.5,.25,'#7c8760',false,.35);
  }),
  cargo_stack: recipe(({box,detail})=>{
    box(0,0,0,6,1.1,1.4,C.clay);
    for(const x of [-2.7,0,2.7]) for(const q of [-1,1]) detail(x,0,q*.72,.14,1.1,.06,C.dark);
    for(const y of [.25,.55,.85]) for(const q of [-1,1]) detail(0,y,q*.72,5.9,.04,.06,C.trim);
    for(const x of [-2,0,2]) detail(x,1.1,0,1.95,.04,1.4,C.trim);
  }),
  transformer: recipe(({box,detail})=>{
    box(0,0,0,12,2.6,2,C.metal);
    for(const x of [-4,0,4]) {
      for(const q of [-1,1]) {detail(x,.5,q*1.03,3.3,1.7,.06,C.dark);for(let y=.7;y<2.2;y+=.25)detail(x,y,q*1.08,3.2,.06,.06,C.metal);}
      detail(x,2.6,0,3.7,.12,2.1,C.roof);
    }
    for(const x of [-5.7,5.7]) for(const q of [-1,1])detail(x,.4,q*1.05,.2,1.8,.06,C.brass);
  }),
  machine_gate: recipe(({box,detail,beam})=>{
    for(const q of [-1,1]) { box(q*4.8,0,0,1.4,6,3,C.metal); detail(q*4.8,.2,-1.54,.8,3.8,.1,C.brass); }
    box(0,5.2,0,11,1,3,C.roof);
    for(const q of [-1,1]) beam([-4,5.3,q*1.53],[4,6.1,q*1.53],.12,C.brass);
  }),
};
// The power-room entry portal spans z; its opening faces the two opposing spawns.
ARCHITECTURE.machine_gate = ARCHITECTURE.machine_gate.map(p => p.kind === 'beam'
  ? {...p,a:[-p.a[2],p.a[1],p.a[0]],b:[-p.b[2],p.b[1],p.b[0]]}
  : {...p,x:-p.z,z:p.x,w:p.d,d:p.w});
// Orthogonal footprints provide explicit quay/room edges rather than a square carpet of blockout fill.
export const FOOTPRINTS = {
  courtyard:[[-58,-40],[-44,-40],[-44,-43],[44,-43],[44,-40],[58,-40],[58,10],[47,10],[47,32],[34,32],[34,44],[-34,44],[-34,32],[-47,32],[-47,10],[-58,10]],
  aster:[[-60,-23],[-48,-23],[-48,-36],[-26,-36],[-26,-45],[-8,-45],[-8,-36],[28,-36],[28,-25],[48,-25],[48,1],[60,1],[60,23],[48,23],[48,36],[26,36],[26,45],[8,45],[8,36],[-28,36],[-28,25],[-48,25],[-48,-1],[-60,-1]],
  shiftcore:[[-56,-12],[-46,-12],[-46,-35],[-12,-35],[-12,-43],[12,-43],[12,-35],[36,-35],[36,-18],[56,-18],[56,12],[46,12],[46,35],[12,35],[12,43],[-12,43],[-12,35],[-36,35],[-36,18],[-56,18]],
};
// Collision approximates circular cross-sections with <=0.12m conservative steps.
export function architectureSolids(id) {
  const out=[];
  for(const p of ARCHITECTURE[id]) {
    if(!p.solid) continue;
    const {x,y,z,w,h,d,color}=p;
    if(p.kind==='cyl') {
      const n=Math.ceil(w/.22), step=w/n;
      const slices=p.top===0?Math.ceil(h/.2):1;
      for(let k=0;k<slices;k++) {
        const r=w/2*(1-k/slices);
        for(let i=0;i<n;i++) {
          const a=-w/2+i*step,b=a+step, near=a>0?a:b<0?b:0;
          if(Math.abs(near)>=r) continue;
          const depth=2*Math.sqrt(r*r-near*near);
          out.push({type:'box',x:x+(a+b)/2,y:y+k*h/slices,z,w:step,h:h/slices,d:depth,mat:'metal',tint:color});
        }
      }
    } else if(p.kind==='ramp') out.push({type:'ramp',x,y,z,len:w,w:d,h,dir:p.dir,mat:'concrete',tint:color});
    else out.push({type:'box',x,y,z,w,h,d,mat:'concrete',tint:color});
  }
  return out;
}

export const CORE_CEILING = 10.5;
export const CORE_LIGHTS = [[-29,-18],[-29,18],[0,-14],[0,14],[29,-18],[29,18]];
export function footprintSlabs(points) {
  const zs=[...new Set(points.map(p=>p[1]))].sort((a,b)=>a-b), slabs=[];
  for(let k=0;k<zs.length-1;k++) {
    const z=(zs[k]+zs[k+1])/2, xs=[];
    for(let i=0;i<points.length;i++) {
      const a=points[i],b=points[(i+1)%points.length];
      if((a[1]>z)!==(b[1]>z)) xs.push(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]));
    }
    xs.sort((a,b)=>a-b);
    for(let i=0;i<xs.length;i+=2) slabs.push({x:(xs[i]+xs[i+1])/2,z,w:xs[i+1]-xs[i],d:zs[k+1]-zs[k]});
  }
  return slabs;
}
