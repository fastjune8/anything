import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE as T, buildGun, TPAnimator, newCharState, WEAPONS, root } from './animation-fixture.mjs';
import { poseClip, poseCycle, resetClipPose } from '../client/js/gunanim.js';
import { checkModel } from '../client/js/modelrules.js';
import { parseGlb, readAccessor } from '../tools/validate_garment.mjs';
const { setGunParts } = await import('../client/js/guns.js');
const { dressSkin } = await import('../client/js/gunskinmodels.js');

const file = root+'content/guns/sr_highnoon_v_1.glb', glb = parseGlb(readFileSync(file)), d = glb.json;
assert.equal(d.meshes.length,7); assert.equal(d.materials.length,2); assert(!d.skins?.length);
let tris = 0, badNormals = 0;
for (const mesh of d.meshes) for (const p of mesh.primitives) {
  const v = readAccessor(glb,p.attributes.POSITION), n = readAccessor(glb,p.attributes.NORMAL), idx = readAccessor(glb,p.indices);
  assert(!p.attributes.JOINTS_0 && !p.attributes.WEIGHTS_0);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), normal = new T.Vector3();
  tris += idx.length/3;
  for(let i=0;i<idx.length;i+=3) {
    a.fromArray(v,3*idx[i]); b.fromArray(v,3*idx[i+1]); c.fromArray(v,3*idx[i+2]);
    normal.subVectors(b,a).cross(c.sub(a)); assert(normal.length()>1e-12,'No zero-area triangles'); normal.normalize();
    for(let k=0;k<3;k++) if(a.fromArray(n,3*idx[i+k]).dot(normal)<-.01)badNormals++;
  }
}
assert.equal(tris,21009); assert.equal(badNormals,0,'Corner normals must face their triangle hemisphere');
const g = buildGun('awm',false,{},true), other = buildGun('awm',false,{},false);
const publicGroup=g.group, baseRoot=g.animRoot;
dressSkin(g.group,'desperado');dressSkin(other.group,'desperado');
assert.equal(g.model,'sr_highnoon_v_1'); assert.equal(WEAPONS.find(w=>w.id==='awm').reload,2.8);
assert.equal(g.group.getObjectsByProperty('name','part_bolt').length,1,'No old bolt may remain underneath the skin');
assert(!checkModel(g.animRoot,{bytes:readFileSync(file).length,clips:g.clips}).some(x=>x.level==='fail'));
const body = g.animRoot.getObjectByName('body'), flame = g.animRoot.getObjectByName('fx_embers');
assert(body.material.map && body.material.normalMap && body.material.roughnessMap && body.material.metalnessMap && body.material.emissiveMap);
assert.equal(body.material.map.colorSpace,T.SRGBColorSpace); assert.equal(body.material.normalMap.colorSpace,T.NoColorSpace);
assert.notEqual(body.material,flame.material); assert.notEqual(flame.material,other.animRoot.getObjectByName('fx_embers').material);
const emission = body.material.emissiveIntensity, otherEmission = other.animRoot.getObjectByName('fx_embers').material.emissiveIntensity;
g.decorTime=.7; flame.onBeforeRender(null,null,new T.PerspectiveCamera());
assert.equal(body.material.emissiveIntensity,emission); assert.equal(other.animRoot.getObjectByName('fx_embers').material.emissiveIntensity,otherEmission);
for(const mesh of g.decor){
  const geo=mesh.geometry,base=geo.attributes.position,morph=geo.morphAttributes.position[0];
  for(let i=0;i<base.count;i++)for(const sign of [-1,1]){
    const p=new T.Vector3().fromBufferAttribute(base,i).addScaledVector(new T.Vector3().fromBufferAttribute(morph,i),sign);
    assert(geo.boundingBox.containsPoint(p)&&geo.boundingSphere.containsPoint(p),'Culling bounds must include both signed morph extremes');
  }
}
setGunParts(g,{optic:'scope_lo',mag:'ext'});
assert.deepEqual(g.scope.scale.toArray(),[1,1,1]); assert.deepEqual(g.mag.scale.toArray(),[1,1,1]);
const rigid = ['body','part_scope','part_bolt','part_mag'].map(n=>g.animRoot.getObjectByName(n));
const restRight=g.reloadRig.right.position.clone();
for(const name of ['reload','cycle']) for(let i=0;i<=240;i++) {
  poseClip(g,name,i/240,false,0); g.group.updateMatrixWorld(true);
  assert(g.reloadRig.right.position.distanceTo(restRight)<1e-6,'Firing hand must keep the grip');
  for(const part of rigid) {
    assert.deepEqual(part.scale.toArray(),[1,1,1]); assert(!part.morphTargetInfluences?.length);
    assert(part.matrixWorld.determinant()>0);
    const p=part.geometry.attributes.position, a=new T.Vector3().fromBufferAttribute(p,0), b=new T.Vector3().fromBufferAttribute(p,Math.floor(p.count/2));
    const local=a.distanceTo(b)*g.modelScale;
    assert(Math.abs(a.applyMatrix4(part.matrixWorld).distanceTo(b.applyMatrix4(part.matrixWorld))-local)<1e-6,'Rigid edges cannot stretch');
  }
}
resetClipPose(g);assert(g.mag.visible && !g.reloadRig.discardedMagazine.visible);
assert(!poseCycle(g,2,0));assert(poseCycle(g,.55,0));
poseClip(g,'reload',.1,false,0);assert(!poseCycle(g,.65,0),'Reload cancellation cannot resume the previous shot cycle');
assert(poseCycle(g,.02,0),'A new shot starts a fresh cycle');resetClipPose(g);
poseCycle(g,2,0,false,10);assert(poseCycle(g,.05,0,false,11));
poseClip(g,'reload',.1,false,0);
assert(!poseCycle(g,.04,0,false,11),'Clock correction must not restart a cancelled cycle without a new shot');
assert(poseCycle(g,.02,0,false,12));resetClipPose(g);
// Real TP controller must consume shot state, then recover after reload/cancel.
const a=TPAnimator.create(),s=newCharState();s.rifle=true;a.setGun(g);
for(let i=0;i<90;i++)a.update(1/60,s);
s.shots++; let travel=0; const bolt=g.animRoot.getObjectByName('part_bolt'), boltRest=bolt.position.clone();
for(let i=0;i<90;i++){a.update(1/60,s);travel=Math.max(travel,bolt.position.distanceTo(boltRest));}
assert(travel>.065); assert(bolt.position.distanceTo(boltRest)<.001);
// The larger magazine needs actual surface contact, not merely a matching
// hand-grip socket. Check joint centres and distal pads in magazine space.
let palmError=0;
for(const f of [.28,.30,.49,.53,.58]) {
  s.reloadF=f;for(let i=0;i<90;i++)a.update(1/60,s);a.root.updateMatrixWorld(true);
  const control=g.reloadRig.magazineContact;
  assert(control.position.x>.98);
  palmError=Math.max(palmError,g.mag.localToWorld(new T.Vector3(...control.userData.anchor)).distanceTo(a.bones.get('LeftHandGrip').getWorldPosition(new T.Vector3())));
  for(const finger of ['Index','Middle','Ring','Little']) {
    for(const joint of [2,3]) {
      const p=g.mag.worldToLocal(a.bones.get('Left'+finger+joint).getWorldPosition(new T.Vector3()));
      assert(p.z<-.042,`${finger}${joint} must stay outside the magazine front`);
    }
    const pad=g.mag.worldToLocal(a.bones.get('Left'+finger+'3').localToWorld(new T.Vector3(0,.015,0)));
    assert(pad.z<-.042 && pad.z>-.061,`${finger} must wrap the front face without collapsing inside: ${pad.z}`);
  }
  for(const joint of [1,2,3]) {
    const p=g.mag.worldToLocal(a.bones.get('LeftThumb'+joint).getWorldPosition(new T.Vector3()));
    assert(p.x<-.030,'Thumb joints must stay on the near side instead of crossing the magazine core');
  }
  const pad=g.mag.worldToLocal(a.bones.get('LeftThumb3').localToWorld(new T.Vector3(0,.017,0)));
  assert(pad.x<-.030 && pad.x>-.050 && pad.z>-.060 && pad.z<-.025,'Thumb pad contacts the near/front corner');
}
assert(palmError<.012,`Magazine palm error: ${palmError}`);
for(const f of [.25,.5,.82]) {s.reloadF=f;for(let i=0;i<25;i++)a.update(1/60,s);s.reloadF=null;for(let i=0;i<90;i++)a.update(1/60,s);assert(g.mag.visible&&!g.reloadRig.discardedMagazine.visible);}
const highRoot=g.animRoot;
for(let i=0;i<4;i++){
 dressSkin(g.group,null);assert.equal(g.animRoot,baseRoot);assert.equal(g.model,'sr_longbow_v_2');assert.equal(g.group,publicGroup);poseClip(g,'reload',.3,false,0);assert(g.mag.position.distanceTo(g.magRest)>.05);
 dressSkin(g.group,'desperado');assert.equal(g.animRoot,highRoot);assert.equal(g.model,'sr_highnoon_v_1');assert.equal(g.group,publicGroup);poseClip(g,'reload',.3,false,0);assert(g.mag.position.distanceTo(g.magRest)>.05);
 g.decorTime=.7;flame.onBeforeRender(null,null,new T.PerspectiveCamera());assert.equal(flame.material.emissiveIntensity,flame.userData.decorEmission*(1+.12*Math.sin(.7*8.7)),'Repeated skin swaps cannot accumulate flame brightness');
}
console.log(`✓ High Noon: ${tris} triangles, 7 meshes/2 materials, valid normals, rigid parts, isolated PBR/FX, shot cycle and reload cancellation`);
