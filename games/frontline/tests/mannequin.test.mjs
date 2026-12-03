import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { root, THREE as T } from './animation-fixture.mjs';
import { parseGlb, readAccessor } from '../tools/validate_garment.mjs';
const { CHAR_FILES, tpAsset, fpAsset } = await import('../client/js/charassets.js');

for (const [view, asset, base, legacy] of [
  ['tp',tpAsset,'hyperfps_thirdperson_v_10','hyperfps_thirdperson_v_8'],
  ['fp',fpAsset,'hyperfps_viewmodel_v_9','hyperfps_viewmodel_v_7'],
]) {
  assert(asset && asset.id === CHAR_FILES[view] && asset.id.startsWith('mannequin_'), 'game must load the official mannequin');
  const glb = parseGlb(readFileSync(root+`content/characters/${asset.id}.glb`)), doc=glb.json;
  assert.equal(doc.extras.skeletonSource,base);
  assert.equal(doc.extras.mannequinRuntimeVersion,2);
  assert.equal(doc.extras.handTopologyRevision,1);
  assert.equal(doc.extras.handSkinRevision,1);
  const old = parseGlb(readFileSync(root+`content/characters/${legacy}.glb`)).json;
  const names=doc.skins[0].joints.map(i=>doc.nodes[i].name);
  assert.equal(names.length,old.skins[0].joints.length+26);
  const supports=names.filter(n=>n.endsWith('Support'));
  assert.equal(supports.length,26);
  const p=doc.meshes[0].primitives[0], j=readAccessor(glb,p.attributes.JOINTS_0), w=readAccessor(glb,p.attributes.WEIGHTS_0);
  const totals=new Map(supports.map(n=>[n,0]));
  for(let i=0;i<w.length;i+=4) {
    let sum=0, distal=0; const fingers=new Set();
    for(let k=0;k<4;k++) {
      assert(Number.isFinite(w[i+k]) && w[i+k]>=0 && j[i+k]<names.length);sum+=w[i+k];
      const n=names[j[i+k]];
      if(totals.has(n))totals.set(n,totals.get(n)+w[i+k]);
      const f=/^(?:Left|Right)(Thumb|Index|Middle|Ring|Little)/.exec(n);
      // Midpoint supports carry the shared knuckle/web, not the finger pad.
      if(f && w[i+k]>.01){if(/[23]$/.test(n))distal+=w[i+k];fingers.add(f[1]);}
    }
    assert(Math.abs(sum-1)<1e-5,'normalized skin weights');
    if(distal>.8)assert(fingers.size===1,`${view} vertex ${i/4}: a finger pad must not follow a neighboring finger (${[0,1,2,3].map(k=>names[j[i+k]]+':'+w[i+k]).join(',')})`);
  }
  for(const [name,total] of totals)assert(total>1,`${view}: ${name} must actually deform the mesh`);
  const ibm=readAccessor(glb,doc.skins[0].inverseBindMatrices), identity=new T.Matrix4();
  asset.scene.updateMatrixWorld(true);
  names.forEach((name,i)=>{
    const m=asset.scene.getObjectByName(name).matrixWorld.clone().multiply(new T.Matrix4().fromArray(ibm,i*16));
    assert(m.elements.every((v,k)=>Math.abs(v-identity.elements[k])<1e-5),`${name}: correct mannequin inverse bind`);
  });
  if(view==='tp') {
    const src=parseGlb(readFileSync(root+'art/characters/mannequin_hands/mannequin_arcade_v4.glb'));
    const srcp=src.json.meshes[0].primitives[0], original=readAccessor(src,srcp.attributes.POSITION), current=readAccessor(glb,p.attributes.POSITION);
    const height=Math.max(...original.filter((_,i)=>i%3===1)), scale=1.6/height;
    assert.equal(current.length,original.length);
    current.forEach((v,i)=>assert(Math.abs(v-original[i]*scale)<1e-6,'repaired official mannequin silhouette retained'));
    assert.deepEqual(readAccessor(glb,p.indices),readAccessor(src,srcp.indices),'repaired hand topology retained');
  }
  console.log(`✓ ${view}: official mannequin, 26 weighted supports, bind pose, isolated finger pads`);
}

// The source used to have one fused four-finger surface. Independent finger
// rotations stretched its connecting triangles into spikes despite valid skin
// matrices. Verify real gaps and exact preservation outside the repaired hands.
for(const file of ['mannequin_arcade_v4.glb','mannequin_arcade_arms_v4.glb']) {
  const source=parseGlb(readFileSync(root+'../../Mannequin_Arcade_v4/'+file));
  const repaired=parseGlb(readFileSync(root+'art/characters/mannequin_hands/'+file));
  const arrays=g=>{const p=g.json.meshes[0].primitives[0];return {p:readAccessor(g,p.attributes.POSITION),ix:readAccessor(g,p.indices)};};
  const a=arrays(source),b=arrays(repaired);
  const torsoTriangles=({p,ix})=>{
    const result=[];
    for(let i=0;i<ix.length;i+=3){const ids=Array.from(ix.slice(i,i+3));if(ids.some(j=>Math.abs(p[j*3])>.58))continue;
      result.push(ids.map(j=>p.slice(j*3,j*3+3).join(',')).sort().join(';'));
    }return result.sort();
  };
  assert.deepEqual(torsoTriangles(b),torsoTriangles(a),file+': head, body, shoulders and arms unchanged');
  const adjacency=Array.from({length:b.p.length/3},()=>new Set());
  for(let i=0;i<b.ix.length;i+=3)for(let k=0;k<3;k++){const u=b.ix[i+k],v=b.ix[i+(k+1)%3];adjacency[u].add(v);adjacency[v].add(u);}
  for(const side of [-1,1]){
    const remaining=new Set(adjacency.map((_,i)=>i).filter(i=>b.p[i*3]*side>.608));
    let components=0;
    while(remaining.size){const queue=[remaining.values().next().value];remaining.delete(queue[0]);let size=0;
      while(queue.length){const i=queue.pop();size++;for(const j of adjacency[i])if(remaining.delete(j))queue.push(j);}
      if(size>4)components++;
    }
    assert.equal(components,4,file+': four independent finger surfaces beyond the knuckles');
  }
}
console.log('✓ Separate finger topology; original head, body, arms and shoulders retained');
