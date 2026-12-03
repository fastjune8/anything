// Surface dressing only. Collision stays in shared/maps/architecture.js.
// Thin trim follows solid faces; freestanding fittings are above traversable space.
import { windowParts } from './facade_parts.mjs';
export function detailParts(id, base) {
  const parts=[];
  const box=(x,y,z,w,h,d,color='#c8bca2',surface='stone',bevel=0)=>parts.push({kind:'box',x,y,z,w,h,d,color,surface,bevel,solid:false});
  const beam=(a,b,r=.04,color='#7d8c83',surface='metal')=>parts.push({kind:'beam',a,b,r,color,surface,solid:false});
  const ring=(x,y,z,r,tube=.06,color='#a8a38c',axis='y')=>parts.push({kind:'ring',x,y,z,r,tube,color,axis,surface:'metal',solid:false});
  const bolt=(x,y,z,axis='y')=>parts.push({kind:'bolt',x,y,z,r:.055,h:.045,color:'#c1bca8',axis,surface:'metal',solid:false});
  // Raised reveals, lintels, drip sills and cross-bars around the existing opaque glazing.
  // Frames lie against real walls, never across the arcade/warehouse passage openings.
  for(const p of base.filter(p=>p.role==='window'))parts.push(...windowParts(p,['town_house','town_block'].includes(id)));
  for(const p of base.filter(p=>!p.role && p.kind==='box' && p.color==='#344c4a' && Math.min(p.w,p.d)<.12)) {
    const faceZ=p.d<p.w, span=faceZ?p.w:p.d, dir=Math.sign(faceZ?p.z:p.x)||1;
    const frame=(u,y,w,h,depth,col='#c8bca2')=>box(p.x+(faceZ?u:dir*.07),y,p.z+(faceZ?dir*.07:u),faceZ?w:depth,h,faceZ?depth:w,col,'stone',0);
    for(const q of [-1,1])frame(q*(span/2+.055),p.y-.06,.12,p.h+.12,.18);
    frame(0,p.y+p.h,span+.3,.16,.22);
    frame(0,p.y-.16,span+.4,.12,.32);
    frame(0,p.y+p.h*.53,span,.045,.1,'#8d9b94');
    // Side shutter panels sit flush against the outer face and add depth at street scale.
    if(['town_house','town_block'].includes(id))for(const q of [-1,1]) {
      frame(q*(span/2+.26),p.y,.23,p.h,.13,'#506d68');
      for(const y of [p.y+.2])frame(q*(span/2+.26),y,.2,.045,.15,'#82918a');
    }
  }
  // Gabled roofs get broad eaves, ridge caps, verge boards and attached drain pipes.
  for(const p of base.filter(p=>p.kind==='ramp' && p.dir==='e' && p.role!=='walk-ramp')) {
    const cx=p.x+p.w/2, left=cx-p.w, right=cx+p.w;
    beam([cx,p.y+p.h+.035,p.z-p.d/2],[cx,p.y+p.h+.035,p.z+p.d/2],.095,'#8b9a8e','roof');
    for(const q of [-1,1]) {
      const z=p.z+q*(p.d/2+.025);
      // On attached houses the lower gable is buried in the adjoining house.
      // Do not put a verge trim through that neighbour's exposed facade.
      const hidden=id==='town_block' && base.some(b=>b.solid&&b.kind==='box'&&b.y===0&&b.h>p.y&&Math.abs(b.z-p.z-q*(p.d+b.d)/2)<.01);
      if(!hidden) {
        beam([left,p.y,z],[cx,p.y+p.h,z],.09,'#b1b2a0');
        beam([cx,p.y+p.h,z],[right,p.y,z],.09,'#b1b2a0');
      }
      beam([cx+q*p.w,p.y-.04,p.z-p.d/2],[cx+q*p.w,p.y-.04,p.z+p.d/2],.075,'#8b9a8e');
    }
  }
  if(['town_house','town_block'].includes(id)) {
    const houses=base.filter(p=>p.kind==='box'&&p.solid&&p.y===0);
    const w=houses[0].w,lo=Math.min(...houses.map(p=>p.z-p.d/2)),hi=Math.max(...houses.map(p=>p.z+p.d/2));
    // One continuous foundation. Side and end pieces meet edge-to-edge outside
    // the wall; their end faces cannot coincide with the exposed building face.
    for(const q of [-1,1]) {
      box(q*(w/2+.05),.08,(lo+hi)/2,.1,.45,hi-lo,'#b8b09b');
      box(0,.08,q<0?lo-.05:hi+.05,w+.2,.45,.1,'#b8b09b');
    }
    for(const p of houses) {
      // Rusticated foundation, corner quoins and cornice bands.
      for(const q of [-1,1]) {
        box(q*(p.w/2+.06),p.h-.32,p.z,.12,.22,p.d,'#d1c5ab');
        Object.assign(parts.at(-1),{role:'cornice',face:q>0?'px':'nx'});
        for(const end of [-1,1]) {
          if(houses.some(b=>b!==p&&Math.abs(b.z-p.z-end*(p.d+b.d)/2)<.01))continue;
          for(let y=.62;y<p.h-.4;y+=.64) {
            box(q*(p.w/2+.04),y,p.z+end*(p.d/2-.14),.14,Math.min(.42,p.h-.4-y),.24,'#c3b69a');
            Object.assign(parts.at(-1),{role:'quoin',face:q>0?'px':'nx'});
          }
          beam([q*(p.w/2+.12),.25,p.z+end*(p.d/2-.11)],[q*(p.w/2+.12),p.h-.05,p.z+end*(p.d/2-.11)],.055,'#647870');
          Object.assign(parts.at(-1),{role:'downpipe',face:q>0?'px':'nx'});
        }
      }
    }
  }
  if(id==='theatre') {
    // Three-layer entablature and individually carved dentils.
    box(0,5.98,-6.29,22.2,.16,.2,'#d3c5a5');
    box(0,5.55,-6.17,22.15,.12,.17,'#ae9a79');
    for(let x=-10.6;x<=10.6;x+=.55)box(x,5.76,-6.27,.22,.19,.18,'#e2d5b7');
    for(const x of [-9,-3,3,9]) {
      box(x,5.26,-5.8,.94,.25,.92,'#d5c9ad');
      box(x,5.51,-5.8,1.08,.14,1,'#c7b797');
      for(const dx of [-.22,0,.22])box(x+dx,.45,-6.165,.035,4.65,.05,'#a89b81');
      box(x,.3,-5.8,.8,.15,.82,'#ded0ae');
    }
    for(const x of [-6,0,6]) {
      // Keystone occupies the top of the ring, clear of the doorway.
      box(x,5.06,-6.015,.42,.45,.18,'#eee0b9');
    }
    // A deep stone portal with tall glazed leaves and a single fanlight above.
    // These reveals fill the pocket edges, joining the door to the brick facade.
    for(const x of [-2.8,2.8])box(x,0,-1.725,.4,4.7,.65,'#d5c6a5');
    box(0,4.7,-1.725,6,.3,.65,'#d5c6a5');
    box(0,0,-1.50,.07,3.95,.08,'#bfa779','metal');
    box(0,3.95,-1.50,5.2,.09,.08,'#bfa779','metal');
    box(0,4.08,-1.49,4.96,.48,.04,'#435953','glass');
    for(const q of [-1,1]) {
      box(q*1.3,.22,-1.50,2.25,.6,.06,'#435953','roof');
      box(q*1.3,1.06,-1.49,2.25,2.66,.04,'#435953','glass');
      box(q*.25,1.25,-1.57,.07,.85,.14,'#d7b96e','metal');
    }
    for(const q of [-1,1]) {
      box(0,7.72,3+q*5.07,14.16,.08,.22,'#d3c5a5');
      Object.assign(parts.at(-1),{role:'cornice',face:q>0?'pz':'nz'});
    }
    for(const x of [-4,4])box(x,7.88,-1.6,.4,.65,.5,'#bdac88');
    for(const q of [-1,1])box(q*6.7,8.1,3,.23,.5,9.5,'#b9b5a2');
    // Art-deco relief on the tower: stepped ribs instead of text/signage.
    for(const x of [-3,-2,-1,0,1,2,3])box(x,8.2,1.96,.16,2.45-Math.abs(x)*.18,.16,'#dcc9a1');
  }
  if(id==='arcade') {
    for(const x of [-5.7,-1.9,1.9,5.7]) {
      box(x,0,-1.15,.68,.2,.76);
      box(x,3.4,-1.15,.72,.25,.82,'#d9c8a6');
    }
    for(let x=-5.5;x<6;x+=.65)box(x,3.69,-1.66,.22,.2,.14,'#b2a080');
  }
  if(id==='harbor_shed') {
    // Tall portal frame with clear 4.3m-wide / 3.5m-high central opening.
    for(const q of [-1,1]) {
      for(const x of [-2.35,2.35])box(x,0,q*8.04,.22,5.18,.19,'#667a76','metal');
      box(0,4.0,q*8.05,4.5,.16,.18,'#8f9c8d','metal');
      box(0,4.35,q*8.06,3.3,.42,.08,'#344c4a','roof');
      for(const x of [-1.1,0,1.1])box(x,4.35,q*8.12,.045,.42,.045,'#d0c5a5','metal');
      beam([-6.6,5.2,q*8.06],[6.6,5.2,q*8.06],.075);
      beam([-6,5.25,q*8.05],[0,5.25,q*8.05],.08);
      for(const x of [-4,-2,0,2,4])beam([x,5.24,q*8.06],[x,8.2-Math.abs(x)*3/7,q*8.06],.06);
      for(const p of base.filter(p=>p.role==='warehouse-glass'&&Math.sign(p.z)===q)) {
        // One continuous reveal through the wall; one pane and no cross-bars.
        parts.push(...windowParts({...p,face:(q>0?'p':'n')+'z',revealDepth:.68,crossbars:false}));
      }
      for(let z=-7.5;z<=7.5;z+=.5)box(q*7.02,.38,z,.07,4.7,.065,'#adbaad','metal',0);
      for(const z of [-7,-3.5,0,3.5,7]) {
        box(q*7.09,0,z,.14,.28,.35,'#74877e','metal');
        for(const y of [.2,4.8])bolt(q*7.17,y,z,'x');
      }
      beam([q*7.15,.2,7.5],[q*7.15,5.2,7.5],.07,'#62766f');
    }
    // Ridge ventilation hood, attached along the roof crest, louvred on both sides.
    box(0,7.9,0,1.25,.87,5.8,'#506b63','metal');
    box(0,8.77,0,1.55,.12,6.1,'#8b9a8e','roof');
    for(const q of [-1,1])for(let z=-2.6;z<2.7;z+=.35)box(q*.64,8.23,z,.04,.42,.14,'#263e3c','roof',0);
  }
  if(id==='lighthouse') {
    // Service rail tied to the existing gallery, lantern mullions and Fresnel bands.
    ring(0,7.48,0,2.06,.045);ring(0,7.13,0,2.06,.035);
    for(let i=0;i<12;i++) {
      const a=i*Math.PI/6,x=Math.cos(a),z=Math.sin(a);
      beam([x*2.06,7.05,z*2.06],[x*2.06,7.5,z*2.06],.035);
      beam([x*1.46,7.5,z*1.46],[x*1.46,9.3,z*1.46],.045,'#d1b77b');
    }
    for(const y of [.5,1.1,5.9,7.46,9.28])ring(0,y,0,y>7?1.48:1.86,.055,'#b3b4a1');
    box(0,0,-1.85,.9,2.05,.08,'#38534e','roof');
    for(const q of [-1,1])box(q*.53,0,-1.85,.16,2.2,.18,'#c4bda4');
    box(0,2.1,-1.85,1.2,.16,.2,'#c4bda4');
  }
  if(id==='dock_crane') {
    // I-beam flanges, leg plates, open upper jib lattice and service ladder.
    for(const x of [-3,3]) {
      for(const q of [-1,1])box(x,0,q*.36,.8,8,.12,'#b69c67','metal');
      for(const y of [.35,3.8,7.7]){box(x,y,-.43,.74,.23,.08,'#647c74','metal');for(const dx of [-.24,.24])bolt(x+dx,y+.12,-.49,'z');}
    }
    for(const q of [-1,1]) {
      beam([-4,12.05,q*.35],[10,12.05,q*.35],.055,'#c1ac78');
      for(let x=-4;x<10;x+=1.4)beam([x,11.55,q*.35],[x+1.4,12.05,q*.35],.035);
    }
    for(const q of [-1,1])beam([.6,8.65,q*.32],[.6,14,q*.32],.035);
    for(let y=8.9;y<14;y+=.35)beam([.62,y,-.32],[.62,y,.32],.035);
    box(-2,10.95,0,2.6,.14,2.2,'#768b80','roof');
    for(const q of [-1,1])box(-2,9.3,q*1.07,.08,1.1,.08,'#c6b47b','metal');
    ring(8,4.74,0,.22,.055,'#9ca793','z');
  }
  if(['turbine','reactor'].includes(id)) {
    const zs=id==='turbine'?[-4,4]:[0],r=id==='turbine'?3:2.1;
    for(const z of zs) {
      for(const y of [1.0,1.25,3.0,5.35])ring(0,y,z,r+.025,.045,'#a2a791');
      // Vertical ribs and fasteners on the actual cylindrical casing.
      for(let i=0;i<20;i++) {
        const a=i*Math.PI/10,x=Math.cos(a),zz=Math.sin(a);
        beam([x*(r+.025),1.3,z+zz*(r+.025)],[x*(r+.025),5.3,z+zz*(r+.025)],.032,'#3b5550');
        for(const y of [1.05,5.4])bolt(x*(r+.065),y,z+zz*(r+.065),Math.abs(x)>.7?'x':'z');
      }
      const top=id==='turbine'?7.82:6.36,rad=id==='turbine'?1.8:1.35;
      ring(0,top,z,rad,.07,'#a1b2a1');
      for(let x=-rad+.15;x<rad;x+=.23) {
        const dz=Math.sqrt(rad*rad-x*x);
        beam([x,top,z-dz],[x,top,z+dz],.025,'#8b9f91');
      }
    }
    if(id==='reactor')for(const q of [-1,1]) {
      for(const x of [-.45,.45])box(x,3.48,q*2.64,.065,1.45,.1,'#dccd98','metal');
      for(const y of [3.48,4.87])box(0,y,q*2.64,.96,.065,.1,'#dccd98','metal');
      box(q*2.65,1.2,0,.09,.8,.65,'#3f5952','roof');
    }
    if(id==='turbine')for(const q of [-1,1])for(const z of [-4,4]) {
      ring(q*3.3,6.3,z,.29,.045,'#d5bb7e','x');
      box(q*3.03,2.7,z,.08,.5,1.1,'#354e47','roof');
      for(let dz=-.4;dz<.5;dz+=.16)box(q*3.1,2.78,z+dz,.04,.3,.06,'#b4c0a8','metal');
    }
  }
  if(id==='transformer') {
    for(const x of [-4,0,4])for(const q of [-1,1]) {
      for(const dx of [-1.65,1.65])box(x+dx,.35,q*1.08,.075,2,.1,'#a1af9e','metal');
      box(x,2.31,q*1.08,3.4,.08,.1,'#acbba7','metal');
      for(const dx of [-1.5,1.5])for(const y of [.45,2.28])bolt(x+dx,y,q*1.16,'z');
    }
  }
  if(id==='machine_gate') {
    // Entry is rotated in the base recipe; details use the same final orientation.
    for(const q of [-1,1]) {
      for(const side of [-1,1])box(side*1.53,.3,q*4.8,.08,4.7,.65,'#91a18c','metal');
      for(let y=.55;y<4.8;y+=.7)box(-1.6,y,q*4.8,.08,.12,.75,'#c6b379','metal');
      for(const z of [-3,-1.5,0,1.5,3])box(q*1.52,5.3,z,.1,.55,.13,'#8ca08f','metal');
    }
  }
  if(id==='planter')for(const q of [-1,1]) {
    box(0,.97,q*.72,6.08,.1,.16,'#d6c8a8');
    for(let x=-2.8;x<3;x+=.7)box(x,.05,q*.725,.025,.87,.02,'#9c927a','stone',0);
  }
  return parts;
}
