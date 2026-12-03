import * as THREE from 'three';
import { rng } from './proctex.js';
import { derivedMaps } from './materials.js';

// Original deterministic limestone paving. Unequal courses and staggered stone
// widths avoid the perfectly uniform floor grid; all maps are owned by ambience.
export function courtyardPaving(own) {
  const S=1024,r=rng(624),canvas=document.createElement('canvas');canvas.width=canvas.height=S;
  const g=canvas.getContext('2d');g.fillStyle='#85877c';g.fillRect(0,0,S,S);
  const heights=[.94,1.12,.85,1.08,.96,1.15,.9,1.04,.88,1.08],total=heights.reduce((a,b)=>a+b,0);
  let y=0;
  for(let row=0;row<heights.length;row++) {
    const h=heights[row]/total*S,weights=Array.from({length:8},()=>.72+r()*.58),sum=weights.reduce((a,b)=>a+b,0);
    let x=-(row%2?.43:.07)*S/8;
    for(const weight of weights) {
      const w=weight/sum*S,gap=1.8+r()*.7,cut=2+r()*3,v=158+r()*25,warm=r()*5;
      const vertices=[[gap+cut,gap],[w-gap-cut,gap],[w-gap,gap+cut],[w-gap,h-gap-cut],[w-gap-cut,h-gap],[gap+cut,h-gap],[gap,h-gap-cut],[gap,gap+cut]];
      for(const wrap of [-S,0,S]) {
        g.save();g.translate(x+wrap,y);g.beginPath();vertices.forEach(([xx,yy],i)=>i?g.lineTo(xx,yy):g.moveTo(xx,yy));g.closePath();
        const color=g.createLinearGradient(0,0,w,h);color.addColorStop(0,`rgb(${v+warm+5},${v+3},${v-3})`);color.addColorStop(1,`rgb(${v+warm-3},${v-4},${v-9})`);
        g.fillStyle=color;g.fill();g.strokeStyle='rgba(219,213,194,.22)';g.lineWidth=1.3;g.stroke();
        // Small shallow edge chips, spread sparsely rather than dark outlines.
        g.clip();g.strokeStyle='rgba(98,104,94,.18)';g.lineWidth=.7;
        for(let j=0;j<2;j++){const xx=r()*w,yy=r()*h;g.beginPath();g.moveTo(xx,yy);g.lineTo(xx+4+r()*9,yy+1+r()*4);g.stroke();}
        g.restore();
      }
      x+=w;
    }
    y+=h;
  }
  const pixels=g.getImageData(0,0,S,S);
  for(let yy=0;yy<S;yy++)for(let xx=0;xx<S;xx++) {
    const i=(yy*S+xx)*4,cloud=2*Math.sin(xx*Math.PI*8/S)*Math.cos(yy*Math.PI*6/S)+1.5*Math.sin((xx+yy)*Math.PI*18/S),grain=(r()-.5)*8;
    for(let c=0;c<3;c++)pixels.data[i+c]+=cloud+grain;
  }
  g.putImageData(pixels,0,0);
  const map=own(new THREE.CanvasTexture(canvas));map.name='Courtyard limestone / original';map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;
  const maps=derivedMaps(canvas,{rough:.94,metal:0},{blur:2,rv:.12},8);own(maps.normal);own(maps.orm);
  return own(new THREE.MeshStandardMaterial({name:'Courtyard limestone',map,normalMap:maps.normal,normalScale:new THREE.Vector2(.35,.35),roughnessMap:maps.orm,roughness:1,metalness:0}));
}
