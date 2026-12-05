import * as THREE from 'three';
import { windowDefs } from '../../../shared/maps/windows.js';

// Individual panes stay sortable. One bounded pool renders all shattering glass.
export function createWindows(scene) {
  let defs=[],meshes=new Map(),cursor=0;
  const stats={panes:0,meshes:0,broken:0,shards:0},broken=new Set();
  const material=new THREE.MeshStandardMaterial({color:'#8daaaa',transparent:true,opacity:.18,roughness:.3,metalness:.05,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
  const shardGeo=new THREE.BufferGeometry();
  shardGeo.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.35,0,.5,-.25,0,.05,.6,0],3));shardGeo.computeVertexNormals();
  const shardMat=new THREE.MeshStandardMaterial({color:'#c2e7e6',metalness:.25,roughness:.16,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
  const count=192,shards=new Array(count).fill(null),pool=new THREE.InstancedMesh(shardGeo,shardMat,count),dummy=new THREE.Object3D();
  pool.name='Window glass shards';pool.frustumCulled=false;pool.visible=false;pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(pool);
  const now=()=>performance.now()/1000;
  function update() {
    const t=now();let active=0;
    for(let i=0;i<count;i++) {
      const p=shards[i],age=p?t-p.at:2;
      if(p&&age<p.life) {
        dummy.position.set(p.x+p.vx*age,p.y+p.vy*age-4.9*age*age,p.z+p.vz*age);
        dummy.rotation.set(p.rx+age*p.spin,p.ry+age*p.spin*.7,age*p.spin*.4);
        dummy.scale.setScalar(p.size*Math.min(1,(p.life-age)*4));active++;
      } else {shards[i]=null;dummy.scale.setScalar(0);}
      dummy.updateMatrix();pool.setMatrixAt(i,dummy.matrix);
    }
    pool.instanceMatrix.needsUpdate=true;pool.visible=active>0;stats.shards=active;
  }
  pool.onBeforeRender=update;
  function setMap(layout) {
    defs=windowDefs(layout);meshes=new Map();broken.clear();
    shards.fill(null);pool.visible=false;cursor=0;
    Object.assign(stats,{panes:defs.length,meshes:0,broken:0,shards:0});
  }
  function addPane(mesh) {
    mesh.geometry.computeBoundingBox();const c=mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
    const def=defs.find(p=>Math.hypot(p.x-c.x,p.y-c.y,p.z-c.z)<.02);
    if(!def)throw new Error('Window mesh has no matching collision pane');
    mesh.name=`Window pane ${def.id}`;mesh.userData.windowId=def.id;meshes.set(def.id,mesh);stats.meshes=meshes.size;
  }
  function breakPane(id,instant=false,direction=[0,0,1]) {
    const p=defs.find(p=>p.id===id);if(!p||broken.has(id))return false;
    broken.add(id);stats.broken=broken.size;const mesh=meshes.get(id);if(mesh)mesh.visible=false;
    if(!instant) {
      for(let i=0;i<24;i++) {
        const k=cursor++%count;
        shards[k]={x:p.x+(Math.random()-.5)*p.w,y:p.y+(Math.random()-.5)*p.h,z:p.z+(Math.random()-.5)*p.d,
          vx:(Math.random()-.5)*2+direction[0]*1.3,vy:1.1+Math.random()*2+direction[1],vz:(Math.random()-.5)*2+direction[2]*1.3,
          rx:Math.random()*Math.PI,ry:Math.random()*Math.PI,spin:3+Math.random()*7,size:.045+Math.random()*.11,life:.9+Math.random()*.5,at:now()};
      }
      update();
    }
    return true;
  }
  function setStates(ids=[]) {
    broken.clear();for(const mesh of meshes.values())mesh.visible=true;
    stats.broken=0;stats.shards=0;shards.fill(null);pool.visible=false;
    for(const id of ids)breakPane(id,true);
  }
  return {setMap,addPane,breakPane,setStates,material,stats};
}
