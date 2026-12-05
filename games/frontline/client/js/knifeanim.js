// Fang's editable Blender controls. The attack timer and damage remain gameplay-owned.
import * as THREE from 'three';
let data=null;
try { const r=await fetch('/content/animations/fang_v1.json');if(!r.ok)throw Error(`HTTP ${r.status}`);data=await r.json(); }
catch(error){console.warn('팡 나이프 동작을 불러오지 못했습니다',error);}
export const knifeSource=data;
export const isFang=g=>!!data&&g?.weaponId==='knife'&&g.model===data.model;
const one=new THREE.Vector3(1,1,1);
const read=row=>({p:new THREE.Vector3(...row.p),q:new THREE.Quaternion(...row.q)});
function at(rows,f){const t=THREE.MathUtils.clamp(f,0,1)*(rows.length-1),i=Math.floor(t),a=read(rows[i]),b=read(rows[Math.min(i+1,rows.length-1)]);a.p.lerp(b.p,t-i);a.q.slerp(b.q,t-i);return a;}
export function knifePose(g,time,sprint,view){
 if(!isFang(g))return null;
 const rows=data.poses[view],active=time>=0&&time<data.duration;
 const pose=at(rows.swing,active?time/data.duration:0),idle=read(rows.swing[0]);
 const carry=at(rows.sprint,THREE.MathUtils.clamp(sprint,0,1)*(active?1-Math.sin(Math.PI*time/data.duration):1));
 pose.p.add(carry.p).sub(idle.p);pose.q.multiply(idle.q.clone().invert()).multiply(carry.q).normalize();return pose;
}
export function knifeHand(g,world=g.group.matrixWorld,view='tp'){
 const grip=read(view==='fp'?data.fpGrip:data.grip);return world.clone().multiply(new THREE.Matrix4().compose(grip.p,grip.q,one));
}
export function seatKnife(g,hand,view='tp'){
 const grip=read(view==='fp'?data.fpGrip:data.grip),world=hand.clone().multiply(new THREE.Matrix4().compose(grip.p,grip.q,one).invert());
 g.group.parent.updateWorldMatrix(true,false);
 new THREE.Matrix4().copy(g.group.parent.matrixWorld).invert().multiply(world).decompose(g.group.position,g.group.quaternion,g.group.scale);
 g.group.updateMatrixWorld(true);
}
export function knifeFingers(g,bones){
 if(!isFang(g))return false;
 const fingers=bones.has('ViewmodelRightGrip')?data.fpFingers:data.fingers;
 for(const [name,q]of Object.entries(fingers)){const b=bones.get(name);if(b?.userData.rest)b.quaternion.copy(b.userData.rest).multiply(new THREE.Quaternion(...q));}
 bones.get('RightHand')?.updateMatrixWorld(true);return true;
}
export function knifePole(bones,root,side){return new THREE.Vector3(...data[side==='Right'?'pole_r':'pole_l'].p).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).add(bones.get(side+'UpperArm').getWorldPosition(new THREE.Vector3()));}
export function knifeWorld(pose,root,chest,pitch=0){
 const q=root.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),THREE.MathUtils.clamp(pitch,-1.2,1.2)*.6));
 return new THREE.Matrix4().compose(pose.p.clone().applyQuaternion(q).add(chest.getWorldPosition(new THREE.Vector3())),q.multiply(pose.q),one);
}
const phase=time=>time>=0&&time<data.duration?time/data.duration:0;
export const knifeLeft=time=>at(data.left,phase(time));
export const knifeTorso=time=>at(data.torso,phase(time)).q;
