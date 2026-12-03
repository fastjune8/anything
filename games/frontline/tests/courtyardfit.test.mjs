import assert from 'node:assert/strict';
import { ARCHITECTURE, FOOTPRINTS, footprintBorder, MAP_SCALE } from '../shared/maps/architecture.js';
import { getMap } from '../shared/maps/index.js';
import { modelParts } from '../tools/maps/themed/build_assets.mjs';
import { range, overlapVolume, coplanarFaces } from '../tools/maps/themed/face_audit.mjs';
const ids=['town_house','town_block','theatre','arcade'];
const contains=(p,v)=>p.kind==='box'&&['x','y','z'].every(k=>v[k]>=range(p,k)[0]-1e-6&&v[k]<=range(p,k)[1]+1e-6);
let windows=0;
for(const id of ids) {
  const parts=modelParts(id),panes=parts.filter(p=>p.role==='window');
  assert(panes.length>0);
  assert.deepEqual(coplanarFaces(parts),[],`${id}: exposed coincident box faces`);
  for(const pane of panes) {
    const name=`window:${pane.x},${pane.y},${pane.z}`,assembly=parts.filter(p=>p.facade===name);
    assert.equal(assembly.filter(p=>p.role==='sill').length,1,`${id}: exactly one sill`);
    assert.equal(assembly.filter(p=>p.role==='lintel').length,1,`${id}: exactly one lintel`);
    assert.equal(assembly.filter(p=>p.role==='jamb').length,2,`${id}: two jambs`);
    for(let i=0;i<assembly.length;i++)for(let j=i+1;j<assembly.length;j++)assert(!overlapVolume(assembly[i],assembly[j]),`${id}: frame members cross inside ${name}`);
    const axis=pane.face[1],q=pane.face[0]==='p'?1:-1;
    const plane=range(pane,axis)[q>0?0:1];
    const wallPoint={x:pane.x,y:pane.y+pane.h/2,z:pane.z};wallPoint[axis]=plane-q*.02;
    assert(parts.some(p=>p.solid&&contains(p,wallPoint)),`${id}: glazing must face away from its backing wall`);
    for(const a of assembly) {
      assert((range(a,axis)[q>0?1:0]-plane)*q>0,`${id}: frame faces into wall`);
      for(const feature of parts.filter(p=>['quoin','downpipe','cornice'].includes(p.role))) {
        const b=feature.kind==='beam'?{kind:'box',x:feature.a[0],y:Math.min(feature.a[1],feature.b[1])-feature.r,z:feature.a[2],w:feature.r*2,h:Math.abs(feature.b[1]-feature.a[1])+feature.r*2,d:feature.r*2}:feature;
        assert(!overlapVolume(a,b),`${id}: ${feature.role} crosses ${a.role} at ${name}`);
      }
    }
    windows++;
  }
  // Ensure the audit would catch a reintroduced duplicate exposed jamb.
  const jamb=parts.find(p=>p.role==='jamb');
  assert(coplanarFaces([...parts,{...jamb}]).length>0,`${id}: positive overlap control`);
}
console.log(`✓ ${windows} window assemblies: unique trim, butted joints, correct facing and clearance from gutters/quoins/cornices`);
console.log('✓ All four courtyard building models: no exposed coplanar box-face overlaps; deliberate duplicate controls are detected');
// Back-wall/slab visual union equals the original physical union, including its top edge.
const base=ARCHITECTURE.arcade.filter(p=>p.solid&&p.kind==='box'),visual=modelParts('arcade').filter(p=>p.solid&&p.kind==='box');
let n=0;
for(let x=-5.9;x<6;x+=.7)for(let z=3.55;z<4.06;z+=.05)for(let y=3.55;y<4.11;y+=.025) {
  const v={x,y,z};assert.equal(visual.some(p=>contains(p,v)),base.some(p=>contains(p,v)),`Arcade visible/collision union mismatch: ${JSON.stringify(v)}`);n++;
}
console.log(`✓ Arcade wall/roof contact: ${n} samples match the revised occupied volume without duplicate wall faces`);

// Audit the assembled district, including stair treads and joints between
// separate models. Per-model facade checks cannot see these shared seams.
const placed=[];
for(const a of getMap('courtyard').layout.assets) {
  const co=Math.round(Math.cos((a.rot||0)*Math.PI/180)),si=Math.round(Math.sin((a.rot||0)*Math.PI/180));
  for(const p of modelParts(a.id.slice(6))) {
    const boxes=[];
    if(p.kind==='box')boxes.push(p);
    if(p.kind==='steps') {
      const count=Math.ceil(p.h/.3),run=p.d/count;
      for(let j=0;j<count;j++)boxes.push({...p,kind:'box',z:p.z-p.d/2+run*(j+.5),d:run,h:p.h*(j+1)/count});
    }
    for(const b of boxes)placed.push({...b,x:a.x/MAP_SCALE+b.x*co-b.z*si,z:a.z/MAP_SCALE+b.x*si+b.z*co,y:(a.y||0)+b.y,w:co?b.w:b.d,d:co?b.d:b.w});
  }
}
assert.deepEqual(coplanarFaces(placed),[],'Whole courtyard: exposed shared faces must not overlap');
const tread=placed.find(p=>p.kind==='box'&&p.color==='#e0d1b4');
assert(coplanarFaces([tread,{...tread}]).length>0,'Duplicate stair nosing is detected');
console.log(`✓ Whole courtyard: ${placed.length} boxes including step treads and placed joints have no exposed coplanar overlaps`);

// The new corner partition changes geometry ownership, never the wall volume.
const border=footprintBorder(FOOTPRINTS.courtyard),old=FOOTPRINTS.courtyard.map((a,i)=>{
  const b=FOOTPRINTS.courtyard[(i+1)%FOOTPRINTS.courtyard.length];
  return {x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,w:Math.abs(a[0]-b[0])||.5,d:Math.abs(a[1]-b[1])||.5};
});
const edges=k=>[...new Set([...old,...border].flatMap(p=>range(p,k)))].sort((a,b)=>a-b),xs=edges('x'),zs=edges('z');
const covered=(rs,x,z)=>rs.some(p=>Math.abs(x-p.x)<p.w/2&&Math.abs(z-p.z)<p.d/2);
for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++) {
  const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2;
  assert.equal(covered(border,x,z),covered(old,x,z),'Perimeter union is unchanged');
}
console.log('✓ Partitioned perimeter exactly preserves all original edge-strip cells');
