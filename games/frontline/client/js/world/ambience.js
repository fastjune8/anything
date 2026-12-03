import { createPowerEffects } from './power-effects.js';
import { courtyardPaving } from './paving.js';
import * as THREE from 'three';
import { FOOTPRINTS, CORE_CEILING, CORE_LIGHTS } from '../../../shared/maps/architecture.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bounded visual ambience: theme terrain, one paving batch and one particle draw.
// No shadow-casting point lights, full-screen bloom, or particles at player eye height.
export function createAmbience(scene) {
  const root = new THREE.Group(); root.name = 'Map ambience'; scene.add(root);
  const resources = new Set();
  const own = value => { resources.add(value); return value; };
  let power=null;
  const stats = { signs: 0, particles: 0, meshes: 0, lights: 0 };
  function clear() {
    power=null;root.clear();
    for (const r of resources) r.dispose();
    resources.clear();
    stats.signs = stats.particles = stats.meshes = stats.lights = 0;
  }
  function add(geometry, material) {
    const mesh = new THREE.Mesh(own(geometry), material); mesh.frustumCulled = true;
    root.add(mesh); stats.meshes++; return mesh;
  }
  function setMap(layout) {
    clear();
    if (!layout.presentation) return;
    const { theme, scale: s } = layout.presentation;
    const amber = theme === 'aster' ? '#efcf8a' : theme === 'courtyard' ? '#f5d897' : '#d5e3be';
    if (layout.presentation.revision === 2) {
      const points = FOOTPRINTS[theme];
      const shape = new THREE.Shape(points.map(([x,z]) => new THREE.Vector2(x*s,-z*s)));
      let land;
      if(theme==='courtyard')land=courtyardPaving(own);
      else {
        const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
        const ctx=canvas.getContext('2d');
        const industrial=theme==='shiftcore', rows=industrial?4:12, cols=industrial?4:8;
        ctx.fillStyle=industrial?'#596862':'#9a9585';ctx.fillRect(0,0,512,512);
        for(let j=0;j<rows;j++) for(let i=-1;i<=cols;i++) {
          const n=(Math.sin(i*34+j*71)*.5+.5),v=Math.round((industrial?124:174)+n*13);
          ctx.fillStyle=industrial?`rgb(${v-12},${v},${v-7})`:`rgb(${v+8},${v+4},${v-9})`;
          const x=(i+(j%2&&!industrial?.5:0))*512/cols,y=j*512/rows;
          ctx.fillRect(x+1,y+1,512/cols-2,512/rows-2);
          if(industrial) {ctx.fillStyle='#65736c';for(const dx of [5,122])for(const dy of [5,122])ctx.fillRect(x+dx,y+dy,2,2);}
        }
        const pavingTex=own(new THREE.CanvasTexture(canvas));pavingTex.name=`Paving / ${theme}`;pavingTex.colorSpace=THREE.SRGBColorSpace;pavingTex.wrapS=pavingTex.wrapT=THREE.RepeatWrapping;pavingTex.anisotropy=4;
        land=own(new THREE.MeshStandardMaterial({map:pavingTex,roughness:.95}));
      }
      const quay = new THREE.ExtrudeGeometry(shape,{depth:1.5,bevelEnabled:false,curveSegments:1}).rotateX(-Math.PI/2).translate(0,-1.485,0);
      const qp=quay.attributes.position,uv=quay.attributes.uv;
      const tile=theme==='courtyard'?4.8:6;
      for(let i=0;i<uv.count;i++)uv.setXY(i,qp.getX(i)/tile,qp.getZ(i)/tile);
      const terrain=add(quay,land);terrain.name=`District floor / ${theme}`;terrain.receiveShadow=true;
      // Flush paving and service-lane inlays. No symbols, labels or wall-mounted graphics.
      const pavement=[];
      // Courtyard is one continuous stone surface: no pale slabs over the floor.
      if(theme==='aster') {
        for(const q of [-1,1]) for(let z=28;z<43;z+=.7) pavement.push(new THREE.BoxGeometry(16*s,.03,.55*s).translate(q*17*s,.035,q*z*s));
      } else if(theme==='shiftcore') {
        for(const q of [-1,1]) {
          pavement.push(new THREE.BoxGeometry(37*s,.03,.18).translate(q*25*s,.03,q*11*s));
          pavement.push(new THREE.BoxGeometry(.18,.03,38*s).translate(q*10*s,.03,q*23*s));
        }
      }
      if(pavement.length) {const m=own(new THREE.MeshStandardMaterial({color:theme==='shiftcore'?'#b3a474':theme==='aster'?'#8e8061':'#ccc4ad',roughness:.9})); const p=add(mergeGeometries(pavement),m);p.name=`Service inlay / ${theme}`;p.receiveShadow=true;pavement.forEach(g=>g.dispose());}
    }
    const lamps = (layout.lamps || []).map(l => new THREE.BoxGeometry(l.w, l.h ?? 0.045, l.d).translate(l.x, l.y, l.z));
    if (lamps.length) {
      const mat = own(new THREE.MeshBasicMaterial({ color: amber, toneMapped: false }));
      add(mergeGeometries(lamps), mat); lamps.forEach(g => g.dispose());
    }
    if(layout.presentation.enclosed) {
      // Six finite-range, shadow-free ceiling lights: broad pools with soft falloff.
      for(const [x,z] of CORE_LIGHTS) {
        const compact=s/.88; // Maintain the previous light level in the shorter room.
        const light=own(new THREE.PointLight(x===0?'#c5ddd0':'#e4d1ad',170*compact*compact,32*compact,2));
        light.position.set(x*s,CORE_CEILING-1.4,z*s); light.castShadow=false;
        root.add(light); stats.lights++;
      }
    }
    power=createPowerEffects({root,own,add,layout});
    if(theme==='shiftcore')stats.lights++;
    // Sparse motes float above rooftops (base y>=7.5m, vertical sway +/-0.35m).
    const count = theme === 'shiftcore' ? 40 : 64, points = [], phase = [];
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963, r = 8 + (i * 17 % 35);
      const y=layout.presentation.enclosed?7.5+(i%4)/3*(Math.min(10.5,CORE_CEILING-.85)-7.5):7.5+i%9;
      points.push(Math.cos(a) * r * s, y, Math.sin(a) * r * s); phase.push(i * 0.73);
    }
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1)); geo.computeBoundingSphere(); geo.boundingSphere.radius += 1;
    const mat = own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { time: { value: 0 }, color: { value: new THREE.Color(amber) } },
      vertexShader: 'attribute float phase; uniform float time; void main(){ vec3 p=position; p.x+=sin(time*.14+phase)*.6; p.y+=sin(time*.19+phase)*.35; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(38./max(1.,-v.z),1.,2.5); }',
      fragmentShader: 'uniform vec3 color; void main(){float a=1.-smoothstep(.12,.5,length(gl_PointCoord-.5)); gl_FragColor=vec4(color,a*.18);}' }));
    const particles = new THREE.Points(geo, mat);
    particles.onBeforeRender = () => { mat.uniforms.time.value = performance.now() / 1000; };
    root.add(particles); stats.particles = count; stats.meshes++;
    if (theme === 'aster') {
      const sea=own(new THREE.MeshStandardMaterial({color:'#477d78',roughness:.34,metalness:.15}));
      const waterTime={value:0};
      sea.onBeforeCompile=shader=>{
        shader.uniforms.waterTime=waterTime;
        shader.vertexShader='uniform float waterTime;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.y += sin(position.x*.35+waterTime*.45)*.08+cos(position.z*.22+waterTime*.3)*.06;');
      };
      const water=add(new THREE.PlaneGeometry(600,600,100,100).rotateX(-Math.PI/2).translate(0,-1.1,0),sea);
      water.onBeforeRender=()=>{waterTime.value=performance.now()/1000;};
      // Distant breakwaters are below the play space and cannot obstruct fighting sightlines.
      const jetty=own(new THREE.MeshStandardMaterial({color:'#838e7c',roughness:1}));
      for(const q of [-1,1]) add(new THREE.BoxGeometry(80,1.5,5).translate(q*70,-.8,q*80),jetty);
    }
  }
  return { setMap, stats, get powerStats(){return power?.stats||{consoles:0,broken:0,glows:0};}, breakConsole:(...args)=>power?.breakConsole(...args),setConsoleStates:ids=>power?.setConsoleStates(ids), dispose() { clear(); scene.remove(root); } };
}
