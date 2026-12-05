// Reproducible, offline glTF 2.0 authoring with shared CC0 PBR textures.
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { rampGeo } from '../../../client/js/world/geometry.js';
import { ARCHITECTURE, MAP_SCALE } from '../../../shared/maps/architecture.js';
import { detailParts } from './detail_parts.mjs';
import { SURFACES, surfaceFor } from './surfaces.mjs';
import { WINDOW_GLASS } from '../../../shared/maps/windows.js';
const root=new URL('../../../content/assets/',import.meta.url);
export const modelParts=id=>[...ARCHITECTURE[id].filter(p=>!p.invisible).map(p=>p.renderHeight===undefined?p:{...p,h:p.renderHeight}),...detailParts(id,ARCHITECTURE[id])];
function bevelBox(w,h,d,r) {
  // 6 planes + 12 bevels + 8 corner triangles: 44 triangles, rather than subdivision.
  const dims=[w/2,h/2,d/2],points=[];
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1])for(const a of [-1,1])for(const b of [-1,1]) {
    const p=[0,0,0],others=[0,1,2].filter(k=>k!==axis);
    p[axis]=sign*dims[axis];p[others[0]]=a*(dims[others[0]]-r);p[others[1]]=b*(dims[others[1]]-r);
    points.push(new THREE.Vector3(...p));
  }
  return new ConvexGeometry(points);
}
function stoneArch(p) {
  const geos=[],count=24;
  for(let i=0;i<count;i++) {
    const gap=.004,a=i*Math.PI/count+gap,b=(i+1)*Math.PI/count-gap;
    const s=new THREE.Shape();s.absarc(0,0,p.r+p.thick,a,b,false);
    s.lineTo(Math.cos(b)*p.r,Math.sin(b)*p.r);s.absarc(0,0,p.r,b,a,true);s.closePath();
    const g=new THREE.ExtrudeGeometry(s,{depth:p.depth,bevelEnabled:false,curveSegments:1});
    g.translate(0,0,-p.depth/2);geos.push(g);
  }
  // A recessed continuous mortar core prevents the carved seams becoming air gaps.
  const core=new THREE.Shape(),outer=p.r+p.thick-.01,inner=p.r+.01;
  core.absarc(0,0,outer,0,Math.PI,false);core.lineTo(-inner,0);core.absarc(0,0,inner,Math.PI,0,true);core.closePath();
  const fill=new THREE.ExtrudeGeometry(core,{depth:p.depth*.65,bevelEnabled:false,curveSegments:24});fill.translate(0,0,-p.depth*.325);geos.push(fill);
  const g=mergeGeometries(geos);geos.forEach(x=>x.dispose());return g;
}
export function geometry(p,id='') {
  let g;
  if(p.kind==='elbow') {
    const u=new THREE.Vector3(...p.u),v=new THREE.Vector3(...p.v),n=u.clone().cross(v);
    g=new THREE.TorusGeometry(p.bend,p.r,12,10,Math.PI/2)
      .applyMatrix4(new THREE.Matrix4().makeBasis(u,v,n)).translate(...p.center);
  } else if(p.renderPlane==='z')g=new THREE.PlaneGeometry(p.w,p.h);
  else if(p.kind==='box') {
    const r=p.bevel??(Math.min(p.w,p.h,p.d)>.25?.035:0);
    g=r?bevelBox(p.w,p.h,p.d,Math.min(r,p.w/5,p.h/5,p.d/5)):new THREE.BoxGeometry(p.w,p.h,p.d);
  }
  if(p.kind==='ramp')g=rampGeo(p.w,p.h,p.d,{axis:'x',up:p.dir==='e'?1:-1});
  if(p.kind==='cyl')g=new THREE.CylinderGeometry(p.top,p.w/2,p.h,48,1,!!p.openEnded);
  if(p.kind==='tube') {
    const shape=new THREE.Shape();shape.absarc(0,0,p.w/2,0,Math.PI*2,false);
    const hole=new THREE.Path();hole.absarc(0,0,p.inner,0,Math.PI*2,true);shape.holes.push(hole);
    g=new THREE.ExtrudeGeometry(shape,{depth:p.h,bevelEnabled:false,curveSegments:24}).rotateX(-Math.PI/2).translate(0,-p.h/2,0);
  }
  if(p.kind==='steps') {
    const n=Math.ceil(p.h/.3),run=p.d/n,rise=p.h/n,gs=[];
    for(let i=0;i<n;i++)gs.push(new THREE.BoxGeometry(p.w,rise*(i+1),run).translate(0,rise*(i+1)/2-p.h/2,-p.d/2+run*(i+.5)));
    g=mergeGeometries(gs);gs.forEach(x=>x.dispose());
  }
  if(p.kind==='arch')g=stoneArch(p);
  if(p.kind==='ring') {
    g=new THREE.TorusGeometry(p.r,p.tube,4,32);
    if(p.axis==='y')g.rotateX(Math.PI/2);
    if(p.axis==='x')g.rotateY(Math.PI/2);
  }
  if(p.kind==='bolt') {
    g=new THREE.CylinderGeometry(p.r,p.r,p.h,6);
    if(p.axis==='z')g.rotateX(Math.PI/2);
    if(p.axis==='x')g.rotateZ(Math.PI/2);
  }
  if(p.kind==='beam'||p.kind==='plank') {
    const a=new THREE.Vector3(...p.a),b=new THREE.Vector3(...p.b),v=b.clone().sub(a);
    g=(p.kind==='plank'?new THREE.BoxGeometry(p.r*2,v.length(),p.depth):new THREE.CylinderGeometry(p.r,p.r,v.length(),p.pipe?12:p.r>=.1?24:8)).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));
    const mid=a.add(b).multiplyScalar(.5);g.translate(mid.x,mid.y,mid.z);
  } else if(p.kind!=='elbow')g.translate(p.x,p.y+(['arch','ring','bolt'].includes(p.kind)?0:p.h/2),p.z);
  if(g.index){const old=g;g=g.toNonIndexed();old.dispose();}
  g.scale(MAP_SCALE,1,MAP_SCALE);
  const surface=surfaceFor(p,id),tile=SURFACES[surface].tile,color=new THREE.Color(p.color),colors=[],uv=[];
  const pos=g.attributes.position,n=g.attributes.normal;
  // Metre-scale projection keeps brick courses / grain at a consistent size across assets.
  for(let t=0;t<pos.count;t+=3) {
    const avg=new THREE.Vector3();for(let j=0;j<3;j++)avg.add(new THREE.Vector3().fromBufferAttribute(n,t+j));
    const axis=Math.abs(avg.y)>Math.max(Math.abs(avg.x),Math.abs(avg.z))?'y':Math.abs(avg.x)>Math.abs(avg.z)?'x':'z';
    for(let j=0;j<3;j++) {
      const i=t+j,x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      let u=(axis==='x'?z*(avg.x>0?-1:1):x*(axis==='z'&&avg.z<0?-1:1))/tile,v=(axis==='y'?z*(avg.y>0?-1:1):y)/tile;
      // Timber grain follows the long dimension of rails and seat/back slats.
      if(surface==='wood'&&p.w>p.h&&p.w>p.d&&axis!=='x')[u,v]=[v,u];
      uv.push(u,v);
      const shade=.93+.07*Math.min(1,Math.max(0,y)/1.2);colors.push(color.r*shade,color.g*shade,color.b*shade);
    }
  }
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.clearGroups();return g;
}
export function modelBounds(id) {
  const gs=modelParts(id).map(p=>geometry(p,id)),g=mergeGeometries(gs);g.computeBoundingBox();const b=g.boundingBox;
  // Float32 mesh positions can round inside the authored collision, especially
  // for the district-wide perimeter. Round selection extents outward by 0.1mm.
  const outward=v=>Math.ceil(Math.max(.5,v)*1e4)/1e4;
  const out={w:outward(2*Math.max(-b.min.x,b.max.x)),d:outward(2*Math.max(-b.min.z,b.max.z)),h:outward(b.max.y)};g.dispose();gs.forEach(x=>x.dispose());return out;
}
function encode(id) {
  const parts=modelParts(id),bin=[],bufferViews=[],accessors=[],images=[],textures=[],materials=[],primitives=[];let offset=0;
  const raw=(data,target)=>{
    const view=bufferViews.length;bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,...(target?{target}:{})});
    bin.push(data);offset+=data.length;
    const pad=(4-offset%4)%4;if(pad){bin.push(Buffer.alloc(pad));offset+=pad;}
    return view;
  };
  const put=(attr,type,min,max)=>{
    const data=Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength);
    accessors.push({bufferView:raw(data,34962),componentType:5126,count:attr.count,type,...(min?{min,max}:{})});return accessors.length-1;
  };
  const texCache=new Map();
  const tex=(source,channel)=>{
    const key=source+'-'+channel;if(texCache.has(key))return texCache.get(key);
    const ext=source==='wood'?'png':'jpg';
    const image=images.length;images.push({name:key,mimeType:ext==='png'?'image/png':'image/jpeg',bufferView:raw(fs.readFileSync(new URL(`surfaces/${key}.${ext}`,import.meta.url)))});
    const ti=textures.length;textures.push({source:image,sampler:0});texCache.set(key,ti);return ti;
  };
  let triangles=0;
  for(const key of Object.keys(SURFACES)) {
    const selected=parts.filter(p=>surfaceFor(p,id)===key);if(!selected.length)continue;
    // Transparent panes need independent depth sorting. A single two-triangle
    // sheet avoids blending both skins and edges of the former thin glass boxes.
    for(const batch of key==='window_glazing'?selected.map(p=>[p]):[selected]) {
      const gs=batch.map(p=>geometry(p,id)),g=mergeGeometries(gs);g.computeBoundingBox();
      const POSITION=put(g.attributes.position,'VEC3',g.boundingBox.min.toArray(),g.boundingBox.max.toArray());
      const NORMAL=put(g.attributes.normal,'VEC3'),COLOR_0=put(g.attributes.color,'VEC3'),TEXCOORD_0=put(g.attributes.uv,'VEC2');
      primitives.push({attributes:{POSITION,NORMAL,COLOR_0,TEXCOORD_0},material:materials.length});
      triangles+=g.attributes.position.count/3;g.dispose();gs.forEach(x=>x.dispose());
    }
    const s=SURFACES[key],pbr={baseColorFactor:[1,1,1,1],metallicFactor:s.metal,roughnessFactor:s.rough};
    const material={name:'District_'+key,pbrMetallicRoughness:pbr};
    if(key==='glazing'||key==='window_glazing'){pbr.baseColorFactor=[.65,.9,.9,.18];material.alphaMode='BLEND';material.doubleSided=true;}
    if(key==='window_glazing')pbr.baseColorFactor=[...new THREE.Color(WINDOW_GLASS.color).toArray(),WINDOW_GLASS.opacity];
    if(s.source){pbr.baseColorTexture={index:tex(s.source,'color')};pbr.metallicRoughnessTexture={index:tex(s.source,'orm')};material.normalTexture={index:tex(s.source,'normal'),scale:s.normal};}
    materials.push(material);
  }
  const j={asset:{version:'2.0',generator:'FRONTIER detailed architecture / ambientCG CC0 PBR'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:id}],meshes:[{primitives}],materials,images,textures,samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}],buffers:[{byteLength:offset}],bufferViews,accessors};
  let json=Buffer.from(JSON.stringify(j));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+offset,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const bh=Buffer.alloc(8);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
  fs.writeFileSync(new URL(`theme_${id}.glb`,root),Buffer.concat([header,json,bh,...bin]));
  console.log(`${id}: ${triangles} triangles, ${materials.length} materials, ${Math.round((28+json.length+offset)/1024)} KiB`);
}
if(process.argv[1]===new URL(import.meta.url).pathname) {
  for(const id of Object.keys(ARCHITECTURE))encode(id);
  const old=JSON.parse(fs.readFileSync(new URL('index.json',root)));fs.writeFileSync(new URL('index.json',root),JSON.stringify([...new Set([...old,...Object.keys(ARCHITECTURE).map(id=>'theme_'+id)])],null,2)+'\n');
}
