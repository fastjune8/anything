// Actual skinned phalanges against all grip surfaces, including the pommel under the thumb.
// Kept self-contained so the same probe runs in Node and Chrome.
export function knifeContact(T,skin,gun,only=null){
 skin.skeleton.update();gun.group.updateWorldMatrix(true,true);
 const inv=gun.group.matrixWorld.clone().invert(),surfaces=[];
 for(const name of ['handle','handle_panel','handle_screws','pommel','core_pommel','glass_breaker']){
  const mesh=gun.group.getObjectByName(name);if(!mesh)continue;
  const m=inv.clone().multiply(mesh.matrixWorld),p=mesh.geometry.attributes.position,index=mesh.geometry.index,triangles=[];
  for(let i=0;i<(index?.count??p.count);i+=3)triangles.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,index?index.getX(i+k):i+k).applyMatrix4(m))));
  surfaces.push({name,triangles});
 }
 const gp=skin.geometry.attributes.position,js=skin.geometry.attributes.skinIndex,ws=skin.geometry.attributes.skinWeight;
 const out={},point=new T.Vector3(),closest=new T.Vector3(),hit=new T.Vector3(),ray=new T.Ray(),direction=new T.Vector3(1,.137,.219).normalize();
 const empty=()=>({gap:Infinity,penetration:0,near:0,vertices:0});
 for(let i=0;i<gp.count;i++){
  let weight=0,bone;for(let k=0;k<4;k++)if(ws.getComponent(i,k)>weight){weight=ws.getComponent(i,k);bone=skin.skeleton.bones[js.getComponent(i,k)];}
  const match=/^Right(Thumb|Index|Middle|Ring|Little)([123])(?:Support)?$/.exec(bone.name);if(!match||(only&&match[1]!==only))continue;
  skin.applyBoneTransform(i,point.fromBufferAttribute(gp,i)).applyMatrix4(skin.matrixWorld).applyMatrix4(inv);
  let distance=Infinity,nearest,penetration=0,capGap=Infinity;ray.set(point,direction);
  for(const {name,triangles}of surfaces){
   let d=Infinity;const hits=[];
   for(const triangle of triangles){const dist=point.distanceTo(triangle.closestPointToPoint(point,closest));d=Math.min(d,dist);if(dist<distance){distance=dist;nearest=closest.clone();}if(ray.intersectTriangle(triangle.a,triangle.b,triangle.c,false,hit)){const h=hit.distanceTo(point);if(h>1e-7&&!hits.some(v=>Math.abs(v-h)<1e-6))hits.push(h);}}
   if(hits.length%2)penetration=Math.max(penetration,d);
   if(name==='pommel'||name==='core_pommel'||name==='glass_breaker')capGap=Math.min(capGap,d);
  }
  const r=out[match[1]]||(out[match[1]]={...empty(),segments:{}}),s=r.segments[match[2]]||(r.segments[match[2]]=empty());
  for(const entry of [r,s]){if(distance<entry.gap){entry.gap=distance;entry.point=point.toArray();entry.handle=nearest.toArray();}entry.penetration=Math.max(entry.penetration,penetration);if(distance<.003)entry.near++;entry.vertices++;}
  if(match[1]==='Thumb'&&match[2]==='3')r.padToPommel=Math.min(r.padToPommel??Infinity,capGap);
 }
 for(const [finger,r]of Object.entries(out))if(finger!=='Thumb'){
  const positions=[1,3].map(k=>skin.skeleton.bones.find(b=>b.name==='Right'+finger+k).getWorldPosition(new T.Vector3()).applyMatrix4(inv));
  const angles=positions.map(p=>Math.atan2(p.y,p.x));r.wrapAngle=Math.abs(Math.atan2(Math.sin(angles[1]-angles[0]),Math.cos(angles[1]-angles[0])));
 }
 return out;
}
