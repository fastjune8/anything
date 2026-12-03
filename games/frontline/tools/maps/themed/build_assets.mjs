// Reproducible glTF 2.0 authoring: metre-scale geometry, baked transforms, vertex-painted PBR.
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rampGeo } from '../../../client/js/world/geometry.js';
import { ARCHITECTURE, MAP_SCALE } from '../../../shared/maps/architecture.js';
const root=new URL('../../../content/assets/',import.meta.url);
export function geometry(p) {
  let g;
  if(p.kind==='box') g=new THREE.BoxGeometry(p.w,p.h,p.d);
  if(p.kind==='ramp') g=rampGeo(p.w,p.h,p.d,{axis:'x',up:p.dir==='e'?1:-1});
  if(p.kind==='cyl') g=new THREE.CylinderGeometry(p.top,p.w/2,p.h,32,1,false);
  if(p.kind==='arch') {
    const s=new THREE.Shape();
    s.absarc(0,0,p.r+p.thick,0,Math.PI,false); s.lineTo(-p.r,0); s.absarc(0,0,p.r,Math.PI,0,true); s.closePath();
    g=new THREE.ExtrudeGeometry(s,{depth:p.depth,bevelEnabled:false,curveSegments:16}); g.translate(0,0,-p.depth/2);
  }
  if(p.kind==='beam') {
    const a=new THREE.Vector3(...p.a),b=new THREE.Vector3(...p.b),v=b.clone().sub(a);
    g=new THREE.CylinderGeometry(p.r,p.r,v.length(),8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));
    const mid=a.add(b).multiplyScalar(.5); g.translate(mid.x,mid.y,mid.z);
  } else g.translate(p.x,p.y+(p.kind==='arch'?0:p.h/2),p.z);
  if(g.index) { const old=g; g=g.toNonIndexed(); old.dispose(); }
  g.deleteAttribute('uv'); g.scale(MAP_SCALE,1,MAP_SCALE);
  const color=new THREE.Color(p.color),colors=[];
  for(let i=0;i<g.attributes.position.count;i++) colors.push(color.r,color.g,color.b);
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); return g;
}
export function modelBounds(id) {
  const g=mergeGeometries(ARCHITECTURE[id].map(geometry));g.computeBoundingBox();const b=g.boundingBox;
  const out={w:2*Math.max(-b.min.x,b.max.x),d:2*Math.max(-b.min.z,b.max.z),h:b.max.y};g.dispose();return out;
}
function encode(id,geos) {
  const g=mergeGeometries(geos);g.computeBoundingBox();const bin=[],bufferViews=[],accessors=[];let offset=0;
  const put=(attr,type,min,max)=>{
    const data=Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength);
    bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target:34962});bin.push(data);offset+=data.length;
    accessors.push({bufferView:bufferViews.length-1,componentType:5126,count:attr.count,type,...(min?{min,max}:{})});return accessors.length-1;
  };
  const POSITION=put(g.attributes.position,'VEC3',g.boundingBox.min.toArray(),g.boundingBox.max.toArray());
  const NORMAL=put(g.attributes.normal,'VEC3'),COLOR_0=put(g.attributes.color,'VEC3');
  const j={asset:{version:'2.0',generator:'FRONTIER themed architecture'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:id}],meshes:[{primitives:[{attributes:{POSITION,NORMAL,COLOR_0},material:0}]}],materials:[{name:'ThemedArchitecture',pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:.08,roughnessFactor:.78}}],buffers:[{byteLength:offset}],bufferViews,accessors};
  let json=Buffer.from(JSON.stringify(j));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+offset,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const bh=Buffer.alloc(8);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
  fs.writeFileSync(new URL(`theme_${id}.glb`,root),Buffer.concat([header,json,bh,...bin]));
  console.log(`${id}: ${g.attributes.position.count/3} triangles, ${Math.round((28+json.length+offset)/1024)} KiB`);g.dispose();geos.forEach(x=>x.dispose());
}
if(process.argv[1]===new URL(import.meta.url).pathname) {
  for(const [id,parts] of Object.entries(ARCHITECTURE)) encode(id,parts.map(geometry));
  const old=JSON.parse(fs.readFileSync(new URL('index.json',root)));fs.writeFileSync(new URL('index.json',root),JSON.stringify([...new Set([...old,...Object.keys(ARCHITECTURE).map(id=>'theme_'+id)])],null,2)+'\n');
}
