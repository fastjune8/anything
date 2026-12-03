import * as THREE from 'three';
import { consoleDefs } from '../../../shared/maps/consoles.js';

// Small local surfaces, shared geometry and finite lights; no full-screen bloom.
export function createPowerEffects({root,own,add,layout}) {
  const s=layout.presentation.scale,panels=[];
  const stats={consoles:0,broken:0,glows:0};
  const now=()=>performance.now()/1000;
  function dashboard(panel,t) {
    const {ctx:c,canvas,brokenAt}=panel,w=canvas.width,h=canvas.height,age=t-brokenAt;
    c.fillStyle='#071619';c.fillRect(0,0,w,h);
    if(brokenAt!==null) {
      if(age<.65) {
        for(let i=0;i<32;i++) {
          const v=Math.floor(80+Math.sin(i*57+t*127)*65);
          c.fillStyle=`rgb(${v},${v+30},${v+20})`;
          c.fillRect(0,(i*17+Math.floor(t*173))%h,w,2+i%4);
        }
      } else {
        c.strokeStyle='#253c3e';c.lineWidth=1.5;
        c.beginPath();c.moveTo(w*.48,0);c.lineTo(w*.45,h*.39);c.lineTo(w*.59,h*.51);c.lineTo(w*.54,h);c.stroke();
      }
    } else for(let i=0;i<3;i++) {
      const x=i*w/3+14,cw=w/3-28;
      c.fillStyle='#0b282d';c.fillRect(x,12,cw,h-24);
      c.strokeStyle='#21464a';c.lineWidth=1;
      for(let y=42;y<h-10;y+=20){c.beginPath();c.moveTo(x+8,y);c.lineTo(x+cw-8,y);c.stroke();}
      c.fillStyle='#a4d3be';c.font='12px monospace';c.fillText(['LOAD','COOLANT','CORE'][i],x+10,28);
      c.font='bold 20px monospace';c.fillText((68+i*7+Math.sin(t*.9+i)*4).toFixed(1)+(i===1?' °C':' %'),x+10,54);
      c.strokeStyle='#65cdb5';c.lineWidth=2;c.beginPath();
      for(let u=0;u<cw-16;u++) {const y=87+Math.sin(u*.08-t*1.8+i)*8+Math.sin(u*.22-t*3)*3;u?c.lineTo(x+8+u,y):c.moveTo(x+8,y);}c.stroke();
      c.fillStyle=Math.sin(t*2+i)>-.2?'#e4cc89':'#5a6451';c.fillRect(x+cw-18,23,6,6);
    }
    panel.texture.needsUpdate=true;
  }
  for(const def of consoleDefs(layout)) {
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=128;
    const texture=own(new THREE.CanvasTexture(canvas));texture.colorSpace=THREE.SRGBColorSpace;
    const material=own(new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
    const panel={...def,canvas,ctx:canvas.getContext('2d'),texture,material,brokenAt:null,last:-1};
    panels.push(panel);
    for(const q of [-1,1]) {
      const mesh=add(new THREE.PlaneGeometry((def.length-.36)*s,1.25),material);
      mesh.name=`Control screen ${def.id} ${q<0?'front':'back'}`;
      // World asset rotation uses the map's x/z convention, opposite Three's Y rotation.
      const co=Math.cos(def.angle),si=Math.sin(def.angle),z=q*.671*s;
      mesh.position.set(def.x-z*si,def.y+1.51,def.z+z*co);
      mesh.rotation.y=-def.angle+(q<0?Math.PI:0);
      mesh.onBeforeRender=()=>{
        const t=now();
        if(panel.brokenAt!==null&&panel.last>panel.brokenAt+.65)return;
        if(t-panel.last>.10){dashboard(panel,t);panel.last=t;}
      };
    }
    dashboard(panel,now());
  }
  stats.consoles=panels.length;
  // Bounded sparks share one geometry per console and disappear after the short fault.
  for(const p of panels) {
    const positions=[];for(let i=0;i<12;i++)positions.push((Math.sin(i*7)*.7)*s,Math.cos(i*3)*.4,0);
    const geo=own(new THREE.BufferGeometry());geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    const mat=own(new THREE.PointsMaterial({color:'#a7edeb',size:.045,transparent:true,depthWrite:false,toneMapped:false}));
    const mesh=new THREE.Points(geo,mat);mesh.visible=false;root.add(mesh);p.sparks=mesh;
    mesh.onBeforeRender=()=>{const age=now()-p.brokenAt;mesh.visible=age<.65;mat.opacity=Math.max(0,1-age/.65);};
  }
  function glowMaterial() {
    return own(new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
      uniforms:{time:{value:0},pulse:{value:1}},
      vertexShader:'varying vec3 p; varying vec3 n; varying vec3 eye; void main(){p=position;n=normalize(normalMatrix*normal);vec4 v=modelViewMatrix*vec4(position,1.);eye=normalize(-v.xyz);gl_Position=projectionMatrix*v;}',
      fragmentShader:'uniform float time; uniform float pulse; varying vec3 p; varying vec3 n; varying vec3 eye; void main(){float band=.5+.5*sin(p.y*7.-time*1.7+sin(p.x*6.+p.z*4.)*.3);float rim=pow(1.-abs(dot(normalize(n),normalize(eye))),2.);float wave=.67+.33*sin(time*1.35);vec3 c=mix(vec3(.025,.24,.7),vec3(.15,.92,1.),band*.65+rim*.35);gl_FragColor=vec4(c*(1.+rim)*pulse,(.22+band*.2+rim*.25)*wave);}'
    }));
  }
  for(const a of layout.assets||[]) {
    if(a.id==='theme_lighthouse') {
      const mat=own(new THREE.MeshBasicMaterial({color:'#ffe7a1',toneMapped:false}));
      const metal=own(new THREE.MeshStandardMaterial({color:'#687e75',metalness:.55,roughness:.4}));
      const stand=add(new THREE.CylinderGeometry(.12*s,.24*s,.7,16),metal);stand.position.set(a.x,7.85,a.z);
      const base=add(new THREE.CylinderGeometry(.58*s,.58*s,.08,24),metal);base.position.set(a.x,8.18,a.z);
      const lens=add(new THREE.SphereGeometry(.24*s,20,12),mat);lens.position.set(a.x,8.43,a.z);
      const glass=own(new THREE.MeshPhysicalMaterial({color:'#dce7cf',transparent:true,opacity:.24,metalness:.1,roughness:.1,depthWrite:false}));
      const housing=add(new THREE.CylinderGeometry(.52*s,.52*s,.6,24,1,true),glass);housing.position.set(a.x,8.48,a.z);
      for(const y of [8.24,8.36,8.48,8.6,8.72]) {
        const ring=add(new THREE.TorusGeometry(.53*s,.012,6,32).rotateX(Math.PI/2),metal);ring.position.set(a.x,y,a.z);
      }
      lens.onBeforeRender=()=>{mat.color.setRGB(1,.86+.05*Math.sin(now()*.6),.55);};
    }
    if(!['theme_reactor','theme_turbine'].includes(a.id))continue;
    const core=a.id==='theme_reactor',material=glowMaterial();
    for(const dz of core?[0]:[-4,4]) {
      const z=a.z+dz*s,y=core?3.15:7.05;
      const mesh=add(core?new THREE.CylinderGeometry(1.5*s,1.5*s,4.7,40,16,true):new THREE.CircleGeometry(1.7*s,48).rotateX(-Math.PI/2),material);
      mesh.name=core?'Reactor glow':'Turbine glow';
      mesh.position.set(a.x,y,z);stats.glows++;
      const bright=own(new THREE.MeshBasicMaterial({color:'#65e4f2',toneMapped:false,transparent:true,opacity:.65,depthWrite:false}));
      for(const dy of core?[-1.6,0,1.6]:[0,.13]) {
        const ring=add(new THREE.TorusGeometry((core?1.18:1.2)*s,.04,6,48).rotateX(Math.PI/2),bright);ring.position.set(a.x,y+dy,z);
      }
      mesh.onBeforeRender=()=>{const t=now();material.uniforms.time.value=t;material.uniforms.pulse.value=.9+.2*Math.sin(t*1.35);bright.opacity=.5+.18*Math.sin(t*1.35);};
    }
    if(core) {
      const light=own(new THREE.PointLight('#53cfe8',22,12,2));light.position.set(a.x,3.4,a.z);root.add(light);
    }
  }
  function breakConsole(id,instant=false,point=null) {
    const p=panels[id];if(!p||p.brokenAt!==null)return false;
    p.brokenAt=instant?now()-1:now();stats.broken++;
    if(!instant) {
      p.sparks.visible=true;
      p.sparks.position.set(point?.[0]??p.x,point?.[1]??1.5,point?.[2]??p.z);
      const co=Math.cos(p.angle),si=Math.sin(p.angle),side=Math.sign(-(p.sparks.position.x-p.x)*si+(p.sparks.position.z-p.z)*co)||1;
      p.sparks.position.x-=si*side*.1;p.sparks.position.z+=co*side*.1;
    }
    dashboard(p,now());return true;
  }
  function setConsoleStates(ids=[]) {
    for(const p of panels){p.brokenAt=null;p.sparks.visible=false;dashboard(p,now());}
    stats.broken=0;for(const id of ids)breakConsole(id,true);
  }
  return {breakConsole,setConsoleStates,stats};
}
