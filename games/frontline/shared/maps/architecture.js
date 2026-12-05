import { makeFurnishings, storageCrate } from './furnishings.js';
import { roundedPipe, elbowPoint } from './pipes.js';
// Authoring source for both GLB meshes and collision. Metres before horizontal compaction.
// Main solids and rooftop housings have matching collision; small trim is visual only.
// A further 12% horizontal reduction from the previous .88-sized layouts.
// Character size, cover heights and floor levels remain in physical metres.
export const MAP_SCALE = .7744;
const C = { stone:'#c5b8a1', cream:'#ded1ad', clay:'#a47c54', roof:'#4c6662', dark:'#334342', metal:'#667a76', trim:'#dccba2', window:'#344c4a', brass:'#b99554' };
function recipe(make) {
  const p=[];
  const box=(x,y,z,w,h,d,color=C.stone,solid=true)=>{ const part={kind:'box',x,y,z,w,h,d,color,solid};p.push(part);return part; };
  const cyl=(x,y,z,r,h,color=C.metal,solid=true,top=r)=>{const part={kind:'cyl',x,y,z,w:r*2,h,d:r*2,top,color,solid};p.push(part);return part;};
  const tube=(x,y,z,r,inner,h,color=C.metal,solid=true)=>p.push({kind:'tube',x,y,z,w:r*2,h,d:r*2,inner,color,solid});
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
  make({box,cyl,tube,roof,detail,beam,arch,windows,pane,parts:p}); return p;
}
export const ARCHITECTURE = {
  town_house: recipe(({box,roof,detail,pane})=>{
    box(0,0,0,6,5.5,15,C.clay); roof(0,5.5,0,6,1.9,15);
    // One floor grid and one window design wraps around every facade.
    for(const q of [-1,1]) {
      for(const y of [.95,3.5]) {
        for(const x of [-1.45,1.45])pane(x,y,q*7.53,1.25,1.4,.06,q>0?'pz':'nz');
        for(const z of [-5.5,-2.75,0,2.75,5.5])pane(q*3.04,y,z,.07,1.4,1.25,q>0?'px':'nx');
      }
      detail(q*3.04,2.82,0,.08,.13,14.9,C.trim);
      detail(0,2.82,q*7.54,6,.13,.08,C.trim);
    }
    for(const x of [-1.6,1.6]) { box(x,5.4,3,.7,2.9,.8,C.stone); detail(x,8.3,3,.9,.15,1,C.dark); }
  }),
  town_block: recipe(({box,roof,pane,detail})=>{
    for(const [z,d,h,color] of [[-9.5,9,7.2,'#b89870'],[0,10,9.2,'#c7c2a2'],[9.5,9,8,'#ddd1b2']]) {
      box(0,0,z,9,h,d,color); roof(0,h,z,9,2.2,d);
      box(0,h+1.8,z,.7,1.7,.8,C.stone);
      // Each house has complete storeys beneath its cornice: 3 / 4 / 3 floors.
      const floors=h>9?4:3,storey=(h-2.6)/(floors-1);
      for(const q of [-1,1])for(const dz of [-2.7,0,2.7])for(let f=0;f<floors;f++) {
        pane(q*4.54,.65+f*storey,z+dz,.08,1.35,1.3,q>0?'px':'nx');
      }
      for(const q of [-1,1])for(let f=1;f<floors;f++)detail(q*4.54,f*storey-.12,z,.08,.1,d-.08,C.trim);
    }
  }),
  theatre: recipe(({box,roof,detail,arch,pane})=>{
    // One continuous portico plane: arches, piers and canopy share their bearings.
    // The fly tower stands on a flat hall roof, so no pitched roof cuts through it.
    // Brick hall with a real recessed entrance pocket, rather than a broad
    // white rectangle behind a door painted onto the same wall plane.
    box(0,0,3.3,14,7.8,9.4,C.clay);
    for(const q of [-1,1])box(q*5,0,-1.7,4,7.8,.6,C.clay);
    box(0,5,-1.7,6,2.8,.6,C.clay);
    box(0,7.8,3,14.2,.3,10.2,C.roof);
    box(0,8.1,5,8,2.9,6,C.clay); roof(0,11,5,8,1.6,6);
    for(const q of [-1,1]) { box(q*9,0,3,4,5.65,10,C.clay); roof(q*9,5.65,3,4,1.3,10); }
    const front=-5.8;
    for(const x of [-9,-3,3,9]) {
      box(x,0,front,.7,5.65,.7,C.stone); detail(x,0,front,.9,.3,.9,C.trim);
    }
    box(0,5.65,-4.1,22,.35,4.3,C.cream);
    detail(0,6,-4.1,22.15,.16,4.4,C.roof);
    for(const x of [-6,0,6])arch(x,2.6,front,2.65,.38,.32);
    Object.assign(detail(0,0,-1.435,5.2,4.7,.07,C.dark),{role:'theatre-door'});
    // Upper windows only: door and window outlines no longer cross each other.
    for(const q of [-1,1]) for(const x of [-4.5,0,4.5]) {
      pane(x,6.4,3+q*5.03,1.5,1.1,.06,q>0?'pz':'nz');
    }
  }),
  arcade: recipe(({box,roof,arch,pane,detail})=>{
    // A low shopping arcade: three supported arch bays and a closed shop front.
    box(0,0,3.8,12,4,.4,C.clay).renderHeight=3.65;
    for(const x of [-5.7,-1.9,1.9,5.7])box(x,0,-1.15,.5,3.65,.6,C.stone);
    box(0,3.65,1.2,12,.35,5.6,C.cream);roof(0,4,1.2,12,.9,5.6);
    for(const x of [-3.8,0,3.8])arch(x,1.8,-1.15,1.55,.35,.28);
    for(const x of [-4,4])pane(x,1,3.575,2,1.65,.06,'nz');
    detail(0,0,3.575,1.8,2.65,.06,C.dark);
    for(const q of [-1,1])detail(q*.96,0,3.52,.12,2.77,.1,C.trim);
    detail(0,2.65,3.52,1.8,.12,.1,C.trim);
    detail(.58,1.15,3.45,.05,.35,.1,C.brass);
  }),
  harbor_shed: recipe(({box,roof,detail,beam,parts})=>{
    // Portal warehouse: two 3.8m-high exits and a clear interior cargo lane.
    for(const q of [-1,1])box(q*6.7,0,0,.6,5.2,16,C.cream);
    for(const end of [-1,1])for(const q of [-1,1]) {
      box(q*4.5,0,end*7.7,4.4,1,.6,C.cream);
      box(q*4.5,2.45,end*7.7,4.4,2.75,.6,C.cream);
      for(const [a,b] of [[2.3,2.85],[4.15,4.65],[5.95,6.7]])box(q*(a+b)/2,1,end*7.7,b-a,1.45,.6,C.cream);
      for(const x of [3.5,5.3]) {
        const glass=box(q*x,1,end*7.7,1.3,1.45,.08,'#ffffff');
        Object.assign(glass,{surface:'window_glazing',role:'warehouse-glass',renderPlane:'z',glass:true,noImpact:true});
      }
    }
    for(const q of [-1,1]) box(0,3.8,q*7.7,4.6,1.4,.6,C.roof);
    roof(0,5.2,0,14,3,16,C.roof);
    // Reachable ridge vent: the housing and overhanging cap block players and
    // shots. Keep the same authored surfaces used by the former visual detail.
    Object.assign(box(0,7.9,0,1.25,.87,5.8,'#506b63'),{surface:'metal',bevel:0,role:'warehouse-vent'});
    Object.assign(box(0,8.77,0,1.55,.12,6.1,'#8b9a8e'),{surface:'roof',bevel:0,role:'warehouse-vent'});
    for(const q of [-1,1]) for(const z of [-7,-3.5,0,3.5,7]) { detail(q*7.04,0,z,.08,5.15,.18,C.clay); }
    for(const q of [-1,1]) { detail(0,3.5,q*8.04,4.4,.22,.1,C.brass); beam([-6,5.25,q*8.04],[0,7.9,q*8.04],.14,C.trim); beam([0,7.9,q*8.04],[6,5.25,q*8.04],.14,C.trim); }
    for(const q of [-1,1])parts.push(...storageCrate().map(p=>p.a?{...p,a:[p.a[0]+q*4.3,p.a[1],p.a[2]-q*2],b:[p.b[0]+q*4.3,p.b[1],p.b[2]-q*2]}:{...p,x:p.x+q*4.3,z:p.z-q*2}));
  }),
  lighthouse: recipe(({cyl,box})=>{
    cyl(0,0,0,2.3,.5,C.stone); cyl(0,.5,0,1.85,7,C.cream);
    cyl(0,3.1,0,1.88,.4,C.clay,false); cyl(0,6.7,0,2.2,.35,C.roof);
    // The lantern has vertical glazing only. Its old transparent end caps
    // coincided with the opaque floor/roof and flickered when seen from inside.
    Object.assign(cyl(0,7.5,0,1.45,1.8,C.window),{surface:'glazing',openEnded:true});
    cyl(0,9.3,0,1.9,1.5,C.roof,true,0);
    for(const q of [-1,1])box(q*1.35,7.5,0,.12,1.8,.12,C.brass);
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
  turbine: recipe(({box,cyl,tube,detail,parts})=>{
    box(0,0,0,8,.65,14,C.stone);
    for(const z of [-4,4]) { cyl(0,.65,z,3,5.2,C.metal); cyl(0,5.85,z,2.8,.7,C.brass); tube(0,6.55,z,2.1,1.75,1,C.roof); tube(0,7.55,z,2.35,1.75,.25,C.dark);
      // Support feet at the grille bars (7.82 + .025), without filling the
      // visible opening or intercepting shots headed for the plate below.
      Object.assign(cyl(0,7.775,z,1.8,.07),{invisible:true,noImpact:true,noRaycast:true});
      for(const q of [-1,1]) { detail(q*3.02,2.6,z,.08,.4,2,C.brass); }
    }
    box(0,1.1,0,2,3,2,C.roof);
    for(const q of [-1,1]) {
      box(q*3.5,.65,0,.45,5.8,.45,C.clay);
      parts.push(...roundedPipe([[q*2.7,6.3,-4],[q*3.5,6.3,-4],[q*3.5,6.3,4],[q*2.7,6.3,4]],.2,.34,C.brass,false));
    }
  }),
  reactor: recipe(({box,cyl,detail})=>{
    cyl(0,0,0,2.6,.45,C.stone); const jacket=cyl(0,.45,0,2.1,5.35,C.window);jacket.surface='glazing';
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
    for(const q of [-1,1]) {
      beam([-4,5.68,q*1.62],[4,5.68,q*1.62],.12,C.brass);
      for(const x of [-4,4])beam([x,5.68,q*1.62],[x,5.68,q*1.4],.18,C.metal);
    }
  }),
};
Object.assign(ARCHITECTURE,makeFurnishings(MAP_SCALE));
ARCHITECTURE.cargo_stack=[-2,0,2].flatMap(x=>storageCrate(1.92,1.1,1.4).map(p=>p.a?{...p,a:[p.a[0]+x,p.a[1],p.a[2]],b:[p.b[0]+x,p.b[1],p.b[2]]}:{...p,x:p.x+x}));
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
// Perimeter masonry uses the identical brick/stone textures, tint and metre UVs
// as the district buildings. Its three solid courses also define collision.
ARCHITECTURE.town_perimeter=recipe(({box})=>{
  for(const {x,z,w,d} of footprintBorder(FOOTPRINTS.courtyard)) {
    for(const [y,h,color,surface] of [[0,.22,C.stone,'stone'],[.22,2.82,C.clay,'brick'],[3.04,.16,C.trim,'stone']]) {
      Object.assign(box(x,y,z,w,h,d,color),{surface,bevel:0,role:'district-boundary'});
    }
  }
});
// Partition the union of edge strips into disjoint rectangles. This preserves
// the exact boundary volume without two cap surfaces occupying each corner.
export function footprintBorder(points, thickness=.5) {
  const edges=points.map((a,i)=>{
    const b=points[(i+1)%points.length],x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,w=Math.abs(a[0]-b[0])||thickness,d=Math.abs(a[1]-b[1])||thickness;
    return {loX:x-w/2,hiX:x+w/2,loZ:z-d/2,hiZ:z+d/2};
  });
  const xs=[...new Set(edges.flatMap(e=>[e.loX,e.hiX]))].sort((a,b)=>a-b),zs=[...new Set(edges.flatMap(e=>[e.loZ,e.hiZ]))].sort((a,b)=>a-b),rects=[];
  for(let j=0;j<zs.length-1;j++) {
    const loZ=zs[j],hiZ=zs[j+1],z=(loZ+hiZ)/2;
    let start=null;
    for(let i=0;i<xs.length;i++) {
      const x=(xs[i]+xs[i+1])/2,filled=i<xs.length-1&&edges.some(e=>x>e.loX&&x<e.hiX&&z>e.loZ&&z<e.hiZ);
      if(filled&&start===null)start=xs[i];
      if(!filled&&start!==null) {
        const last=rects.find(r=>r.loX===start&&r.hiX===xs[i]&&r.hiZ===loZ);
        if(last)last.hiZ=hiZ;else rects.push({loX:start,hiX:xs[i],loZ,hiZ});
        start=null;
      }
    }
  }
  return rects.map(r=>({x:(r.loX+r.hiX)/2,z:(r.loZ+r.hiZ)/2,w:r.hiX-r.loX,d:r.hiZ-r.loZ}));
}
// Collision approximates circular cross-sections with <=0.12m conservative steps.
export function architectureSolids(id) {
  const out=[];
  const roundBeam=(a,b,r,color,rayOnly=false)=>{
    const [dx,dy,dz]=b.map((v,i)=>v-a[i]),len=Math.hypot(dx,dy,dz);
    const [rx,ry,rz]=[dx,dy,dz].map(v=>r*Math.sqrt(Math.max(0,1-(v/len)**2)));
    out.push({type:'box',x:(a[0]+b[0])/2,y:Math.min(a[1],b[1])-ry,z:(a[2]+b[2])/2,
      w:Math.abs(dx)+2*rx,h:Math.abs(dy)+2*ry,d:Math.abs(dz)+2*rz,mat:'metal',tint:color,
      shape:'beam',beam:{dx,dy,dz,r,scaleXZ:1},...(rayOnly?{rayOnly:true}:{})});
  };
  for(const p of ARCHITECTURE[id]) {
    if(!p.solid) continue;
    const start=out.length;
    const {x,y,z,w,h,d,color}=p;
    if(p.kind==='elbow') {
      // Overlap the chord caps across each bend's bisector; touching caps leave
      // wedges that a shot can pass through (and rounding can open the seam).
      const steps=16,overlap=p.r*Math.tan(Math.PI/(4*steps))+.0001;
      for(let i=0;i<steps;i++) {
        const a=elbowPoint(p,i/steps),b=elbowPoint(p,(i+1)/steps),delta=b.map((v,k)=>v-a[k]),len=Math.hypot(...delta);
        roundBeam(a.map((v,k)=>v-delta[k]/len*overlap),b.map((v,k)=>v+delta[k]/len*overlap),p.r,p.color);
      }
    } else if(p.kind==='beam'&&p.rayOnly) {
      roundBeam(p.a,p.b,p.r,color,true);
    } else if(p.kind==='beam') {
      // Axis-aligned cylindrical pipes use conservative circular slices, not full box beams.
      const axis=p.a.findIndex((v,i)=>Math.abs(v-p.b[i])>.001);
      const other=[0,1,2].filter(i=>i!==axis),n=Math.ceil(2*p.r/.12),step=2*p.r/n;
      for(let i=0;i<n;i++) {
        const a=-p.r+i*step,b=a+step,near=a>0?a:b<0?b:0,half=Math.sqrt(Math.max(0,p.r*p.r-near*near));
        const lo=[...p.a],hi=[...p.a];lo[axis]=Math.min(p.a[axis],p.b[axis]);hi[axis]=Math.max(p.a[axis],p.b[axis]);
        lo[other[0]]+=a;hi[other[0]]+=b;lo[other[1]]-=half;hi[other[1]]+=half;
        out.push({type:'box',x:(lo[0]+hi[0])/2,y:lo[1],z:(lo[2]+hi[2])/2,w:hi[0]-lo[0],h:hi[1]-lo[1],d:hi[2]-lo[2],mat:'metal',tint:p.color});
      }
    } else if(p.kind==='steps')out.push({type:'stairs',x,y,z,w,h,len:d,dir:'n',mat:'concrete',tint:color});
    else if(p.kind==='tube') {
      const n=Math.ceil(w/.12),step=w/n,r=w/2;
      for(let i=0;i<n;i++) {
        const a=-r+i*step,b=a+step,near=a>0?a:b<0?b:0,far=Math.max(Math.abs(a),Math.abs(b));
        const outer=Math.sqrt(Math.max(0,r*r-near*near)),inner=Math.sqrt(Math.max(0,p.inner*p.inner-far*far));
        for(const q of [-1,1])out.push({type:'box',x:x+(a+b)/2,y,z:z+q*(outer+inner)/2,w:step,h,d:outer-inner,mat:'metal',tint:color});
      }
    } else if(p.kind==='cyl') {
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
    for(let i=start;i<out.length;i++)for(const key of ['invisible','noImpact','noRaycast','glass']) {
      if(p[key]!==undefined)out[i][key]=p[key];
    }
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
