import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getMap } from '../shared/maps/index.js';
import { modelParts, geometry } from '../tools/maps/themed/build_assets.mjs';
import { buildLayout } from '../shared/maps/build.js';
import { checkMap } from '../shared/content/schema.js';
import { rayWorld, rayBeam } from '../shared/collision.js';
import { castRay } from '../shared/sim/hitscan.js';
import { newMove, stepMove, NO_MOVE } from '../shared/sim/movement.js';
import { DT } from '../shared/sim/config.js';
import { createNav } from '../server/bots/nav.js';

let hits=0,gaps=0;
const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
for(const id of ['courtyard','aster','shiftcore']) {
  const map=getMap(id),{layout:_layout,...data}=map;assert.deepEqual(checkMap(data),[]);
  const cs=map.layout.colliders,rails=cs.filter(c=>c.beam&&c.rayOnly),old=cs.filter(c=>!c.rayOnly);
  assert.equal(rails.length,id==='shiftcore'?4:8);
  assert(rails.every(c=>c.rayOnly&&!c.noRaycast&&!c.noImpact));
  const nav=createNav(map),priorNav=createNav({...map,layout:{...map.layout,colliders:old}});
  for(let x=-map.half+.25;x<map.half;x+=.5)for(let z=-map.half+.25;z<map.half;z+=.5) {
    assert.equal(nav.isBlocked(x,z),priorNav.isBlocked(x,z),'Shot-only rails do not obstruct bot navigation');
  }
  const meshes=[];
  for(const a of map.layout.assets)for(const p of modelParts(a.id.replace('theme_','')).filter(p=>p.role==='handrail')) {
    const mesh=new THREE.Mesh(geometry(p,a.id.replace('theme_','')),mat);
    mesh.position.set(a.x,a.y||0,a.z);mesh.rotation.y=-(a.rot||0)*Math.PI/180;mesh.updateMatrixWorld();meshes.push(mesh);
  }
  assert.equal(meshes.length,rails.length,'Every visible rail has a ray collider');
  for(const c of rails) {
    const b=c.beam,centre=new THREE.Vector3((c.minX+c.maxX)/2,(c.minY+c.maxY)/2,(c.minZ+c.maxZ)/2);
    const along=new THREE.Vector3(b.dx,b.dy,b.dz),cross=new THREE.Vector3(-b.dz,0,b.dx).normalize();
    for(const t of [.09,.19,.36,.61,.84])for(const q of [-1,1]) {
      const target=centre.clone().addScaledVector(along,t-.5),o=target.clone().addScaledVector(cross,2*q),d=cross.clone().multiplyScalar(-q);
      const hit=rayWorld(o,d,cs,2.2),visual=new THREE.Raycaster(o,d,0,2.2).intersectObjects(meshes)[0];
      assert(visual,'Probe hits the authored visual rail');
      assert(hit.n>=0&&Math.abs(hit.t-visual.distance)<.008,`${id}: hitscan follows the rendered round rail`);
      const prior=rayWorld(o,d,old,2.2);assert(prior.t>hit.t+.08,'Probe avoids posts and reproduces the former missing rail');
      const behind=target.clone().addScaledVector(d,.6),player={id:17,x:behind.x,y:behind.y-.8,z:behind.z,crouch:false};
      assert.equal(castRay(o,d,3,[],[player]).hits.length,1);
      assert.equal(castRay(o,d,3,[c],[player]).hits.length,0,'Rail stops damage to a target behind it');hits++;
      // Probe clear space beside the inclined cylinder, inside its large AABB.
      o.y+=.2;assert.equal(rayBeam(o,d,c,2.2),null,'No invisible rectangular wall around a diagonal rail');gaps++;
    }
    // Shared movement/vault queries ignore the shot-only bound at every frame.
    const from=centre.clone().addScaledVector(cross,.7),s=newMove(from.x,centre.y-.9,from.z,Math.atan2(cross.x,cross.z)),control=structuredClone(s);
    for(let t=0;t<70;t++) {
      const input={...NO_MOVE,fwd:1,sprint:true,crouch:t>8,jump:t===3};
      stepMove(s,input,cs,DT);stepMove(control,input,old,DT);assert.deepEqual(s,control,'Rail hit bounds do not alter traversal');
    }
  }
  meshes.forEach(m=>m.geometry.dispose());
}
mat.dispose();

// Rotation, mirroring, axial end caps and an origin inside the broad bounds
// but outside the cylinder. Use the full schema/build route, not a ray fixture only.
const obj={type:'box',x:4,y:1,z:2,w:4.2,h:2.2,d:.2,mat:'metal',shape:'beam',rayOnly:true,beam:{dx:4,dy:2,dz:0,r:.1,scaleXZ:1}};
for(const rot of [0,90,180,270]) {
  const cs=buildLayout({id:'rail',half:20,objects:[{...obj,rot,sym:true}]}).colliders;assert.equal(cs.length,2);
  for(const c of cs) {
    const u=new THREE.Vector3(c.beam.dx,c.beam.dy,c.beam.dz),len=u.length();u.normalize();
    const centre=new THREE.Vector3((c.minX+c.maxX)/2,(c.minY+c.maxY)/2,(c.minZ+c.maxZ)/2);
    for(const q of [-1,1]) {
      const hit=rayBeam(centre.clone().addScaledVector(u,q*(len/2+1)),u.clone().multiplyScalar(-q),c,3);
      assert(hit&&Math.abs(hit.t-1)<1e-8,'Both finite end caps are hittable after rotation');
    }
    assert.equal(rayBeam(centre,u,c,3),null);
  }
}
assert.deepEqual(obj.beam,{dx:4,dy:2,dz:0,r:.1,scaleXZ:1},'Map expansion does not mutate authored endpoints');
console.log(`✓ All three maps: ${hits} round-rail visual/hitscan probes, ${gaps} clear-gap probes, target occlusion and unchanged movement`);
