// Verify the authored visual geometry as well as the gameplay boxes: a visible
// doorway must stay open even if the collision still says the player can pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { modelParts, geometry } from '../tools/maps/themed/build_assets.mjs';
import { ARCHITECTURE, MAP_SCALE as S } from '../shared/maps/architecture.js';
import { coplanarFaces, overlapVolume } from '../tools/maps/themed/face_audit.mjs';
const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
for(const [id,x,z,end] of [['harbor_shed',0,-9,9],['arcade',-2.85,-3,3.3],['arcade',2.85,-3,3.3],['theatre',0,-7,-2.3]]) {
  const meshes=modelParts(id).map(p=>new THREE.Mesh(geometry(p,id),material));
  for(const m of meshes)m.updateMatrixWorld();
  for(const y of [.3,1.5,2.8]) {
    const ray=new THREE.Raycaster(new THREE.Vector3(x*S,y,z*S),new THREE.Vector3(0,0,1),0,(end-z)*S);
    assert.equal(ray.intersectObjects(meshes).length,0,`${id} visual passage obstructed at y=${y}`);
  }
  meshes.forEach(m=>m.geometry.dispose());
}
console.log('✓ Actual GLB geometry keeps warehouse portals, arcade bays and theatre portico clear');
// The deck underside must be a clean slab: the old free-ended diagonal braces
// intercepted these rays well below it, despite having no supporting column.
const deck=modelParts('harbor_gallery').map(p=>new THREE.Mesh(geometry(p,'harbor_gallery'),material));
deck.forEach(m=>m.updateMatrixWorld());
for(const q of [-1,1])for(const x of [-8*.28,8*.28]) {
  const ray=new THREE.Raycaster(new THREE.Vector3((x+q*.3)*S,1.5,q*5.6*S),new THREE.Vector3(0,1,0),0,2);
  const hits=ray.intersectObjects(deck);
  assert(hits.length&&Math.abs(hits[0].point.y-2.65)<1e-5,'No hanging brace beneath harbor deck');
}
deck.forEach(m=>m.geometry.dispose());
console.log('✓ Harbor deck underside: all four former brace locations meet the slab directly');
// Probe the transparent apertures from both sides. Old doubled cross-frames
// obstructed these optical rays despite having a transparent pane between them.
const shed=modelParts('harbor_shed'),glass=shed.filter(p=>p.role==='warehouse-glass');
const frameRoles=['jamb','sill','lintel'];
assert.deepEqual(coplanarFaces(shed).filter(f=>f.roles.some(r=>frameRoles.includes(r))),[],'Warehouse reveals do not share exposed faces with the wall or each other');
for(const pane of glass) {
  const g=geometry(pane,'harbor_shed');
  assert.equal(g.attributes.position.count,6,'A warehouse window is one two-triangle sheet');
  for(let i=0;i<6;i++)assert(Math.abs(g.attributes.position.getZ(i)-pane.z*S)<1e-6,'No back skin or glass edge overlays');
  g.dispose();
  const frame=shed.filter(p=>p.facade===`window:${pane.x},${pane.y},${pane.z}`);
  assert.equal(frame.filter(p=>p.role==='jamb').length,2);
  assert.equal(frame.filter(p=>p.role==='sill').length,1);
  assert.equal(frame.filter(p=>p.role==='lintel').length,1);
  assert.equal(frame.length,4,'Single clear reveal, no cross-bars');
  for(let i=0;i<frame.length;i++)for(let j=i+1;j<frame.length;j++)assert(!overlapVolume(frame[i],frame[j]),'Reveal members meet without crossing');
}
const jamb=shed.find(p=>p.role==='jamb');
assert(coplanarFaces([...shed,{...jamb}]).some(f=>f.roles.includes('jamb')),'Duplicate reveal positive control');
const opaque=shed.filter(p=>!['glazing','window_glazing'].includes(p.surface)).map(p=>new THREE.Mesh(geometry(p,'harbor_shed'),material));
opaque.forEach(m=>m.updateMatrixWorld());
let windowRays=0;
for(const p of glass)for(const q of [-1,1])for(const dx of [-.45,0,.45])for(const dy of [.2,.77,1.25]) {
  const ray=new THREE.Raycaster(new THREE.Vector3((p.x+dx)*S,p.y+dy,(p.z+q*.8)*S),new THREE.Vector3(0,0,-q),0,1.6*S);
  assert.equal(ray.intersectObjects(opaque).length,0,`Warehouse window blocked at ${p.x},${p.z},${dx},${dy},${q}`);windowRays++;
}
assert.equal(glass.length,8,'Eight separate single panes per warehouse');
opaque.forEach(m=>m.geometry.dispose());
console.log(`✓ Warehouse windows: ${windowRays} optical rays clear of cross-bars on both faces`);
// Lantern glass is a vertical shell. Transparent caps previously occupied the
// exact same planes as its opaque floor and roof, causing moving-camera flicker.
const lantern=modelParts('lighthouse'),shell=lantern.find(p=>p.surface==='glazing');
const shellGeo=geometry(shell,'lighthouse'),shellMesh=new THREE.Mesh(shellGeo,material);shellMesh.updateMatrixWorld();
for(let i=0;i<shellGeo.attributes.normal.count;i++)assert(Math.abs(shellGeo.attributes.normal.getY(i))<1e-6,'No horizontal glass caps against the lantern floor/roof');
for(const dir of [-1,1])for(const x of [-.8,0,.8]) {
  const ray=new THREE.Raycaster(new THREE.Vector3(x*S,8.4,.3*S),new THREE.Vector3(0,dir,0),0,1.2);
  assert.equal(ray.intersectObject(shellMesh).length,0,'Vertical interior view has no competing transparent surface');
}
assert(new THREE.Raycaster(new THREE.Vector3(0,8.4,0),new THREE.Vector3(0,0,1),0,2).intersectObject(shellMesh).length>0,'The vertical lantern enclosure remains');
shellGeo.dispose();console.log('✓ Lighthouse glass has no floor/roof overlap and retains its vertical enclosure');
// These repeatable source files are the inputs embedded in the shipping GLBs.
const dir=new URL('../tools/maps/themed/surfaces/',import.meta.url);
const sources=JSON.parse(fs.readFileSync(new URL('sources.json',dir)));
assert.equal(sources.length,3);
for(const s of sources) {
  assert.equal(s.license,'CC0-1.0');assert.match(s.archiveSHA256,/^[0-9a-f]{64}$/);
  for(const [file,sha] of Object.entries(s.outputs))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL(file,dir))).digest('hex'),sha,`${file} source hash`);
}
console.log('✓ Three attributed CC0 PBR sources, all baked tile hashes match');
const wood=JSON.parse(fs.readFileSync(new URL('wood-source.json',dir)));
for(const [file,sha] of Object.entries(wood.outputs))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL(file,dir))).digest('hex'),sha,`${file} original timber tile hash`);
// GLBs must really reference the new normal/roughness/color maps, have complete
// finite UVs, and remain self-contained for offline play (no external URI).
for(const id of Object.keys(ARCHITECTURE)) {
  const b=fs.readFileSync(new URL(`../content/assets/theme_${id}.glb`,import.meta.url));
  const n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n);
  if(id==='harbor_shed') {
    const windows=j.meshes.flatMap(m=>m.primitives).filter(p=>j.materials[p.material].name==='District_window_glazing');
    assert.equal(windows.length,8,'Each pane has its own sortable primitive');
    assert(windows.every(p=>j.accessors[p.attributes.POSITION].count===6));
  }
  assert(j.images.length>=3 && j.images.every(i=>i.bufferView!==undefined&&!i.uri));
  assert(j.materials.some(m=>m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture));
  for(const p of j.meshes.flatMap(m=>m.primitives)) {
    const uv=j.accessors[p.attributes.TEXCOORD_0],pos=j.accessors[p.attributes.POSITION];
    assert.equal(uv.count,pos.count);
    const v=j.bufferViews[uv.bufferView];
    for(let i=0;i<v.byteLength;i+=4)assert(Number.isFinite(bin.readFloatLE(v.byteOffset+i)),`${id} finite UV`);
  }
}
console.log(`✓ All ${Object.keys(ARCHITECTURE).length} models carry complete UVs and embedded PBR maps without external requests; original timber hashes match`);
material.dispose();
