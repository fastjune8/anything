// Theme props authored in metres. These same solid parts generate map collision.
// All texture inputs are local; wood is an original deterministic procedural tile.
const stone='#c8bca2', steel='#657e7b', dark='#344a49', brass='#ba9c62', wood='#b39367';
export function partsBuilder() {
  const parts=[];
  const box=(x,y,z,w,h,d,color=stone,surface='stone',solid=true)=>{
    const p={kind:'box',x,y,z,w,h,d,color,surface,solid};parts.push(p);return p;
  };
  const beam=(a,b,r=.055,color=steel,surface='metal',solid=false)=>{const p={kind:'beam',a,b,r,color,surface,solid};parts.push(p);return p;};
  const rail=(...args)=>Object.assign(beam(...args),{solid:true,rayOnly:true,role:'handrail'});
  const tube=(x,y,z,r,inner,h,color=stone,surface='stone',solid=true)=>parts.push({kind:'tube',x,y,z,w:2*r,d:2*r,h,inner,color,surface,solid});
  const cyl=(x,y,z,r,h,color=steel,surface='metal',solid=true)=>parts.push({kind:'cyl',x,y,z,w:2*r,d:2*r,h,top:r,color,surface,solid});
  return {parts,box,beam,rail,tube,cyl};
}
export function storageCrate(w=2.8,h=1.4,d=3) {
  const {parts,box,beam}=partsBuilder(),edge=.12;
  box(0,0,0,w,h,d,wood,'wood');
  // Individual board seams, end battens, metal straps and diagonal packing braces.
  for(const q of [-1,1]) {
    for(let x=-w/2+.24;x<w/2;x+=.28)box(x,.13,q*(d/2+.005),.014,h-.26,.016,'#574b38','wood',false);
    for(let z=-d/2+.25;z<d/2;z+=.3)box(q*(w/2+.005),.13,z,.016,h-.26,.014,'#574b38','wood',false);
    for(const y of [.06,h-.14]) {
      box(0,y,q*(d/2+.045),w,.09,.09,wood,'wood',false);
      box(q*(w/2+.045),y,0,.09,.09,d,wood,'wood',false);
    }
    for(const x of [-w/2+edge,w/2-edge])box(x,.05,q*(d/2+.075),.14,h-.1,.08,wood,'wood',false);
    for(const z of [-d/2+edge,d/2-edge])box(q*(w/2+.075),.05,z,.08,h-.1,.14,wood,'wood',false);
    // Diagonal is a rectangular plank, not a round cable.
    parts.push({kind:'plank',a:[-w/2+.22,.22,q*(d/2+.13)],b:[w/2-.22,h-.22,q*(d/2+.13)],r:.065,depth:.065,color:wood,surface:'wood',solid:false});
    box(q*w*.29,0,0,.07,h+.025,d+.02,dark,'metal',false);
    for(const y of [.12,h-.12])for(const x of [-w/2+edge,w/2-edge])beam([x,y,q*(d/2+.12)],[x,y,q*(d/2+.145)],.025,dark);
  }
  for(let z=-d/2+.25;z<d/2;z+=.3)box(0,h+.006,z,w-.03,.014,.014,'#66563d','wood',false);
  return parts;
}
function masonry(w,d,h) {
  const {parts,box}=partsBuilder();
  // The cap owns the top surface; the collision core still reaches full height.
  box(0,0,0,w,h,d,'#ae8b65','brick').renderHeight=h-.18;
  const along=w>d,span=Math.max(w,d),depth=Math.min(w,d);
  const b=(u,y,l,hh,dd,c,s)=>box(along?u:0,y,along?0:u,along?l:dd,hh,along?dd:l,c,s,false);
  b(0,0,span+.08,.22,depth+.08,stone,'stone');
  b(0,h-.18,span+.08,.18,depth+.14,'#d8c7a7','stone');
  for(const q of [-1,1])b(q*(span/2-.18),.22,.44,h-.4,depth+.04,'#b99b77','brick');
  return parts;
}
function bulkhead(w,d,h) {
  const {parts,box}=partsBuilder(),along=w>d,span=Math.max(w,d),depth=Math.min(w,d);
  box(0,0,0,w,h,d,'#627e79','metal');
  const b=(u,y,v,l,hh,dd,c=steel)=>box(along?u:v,y,along?v:u,along?l:dd,hh,along?dd:l,c,'metal',false);
  for(const q of [-1,1]) {
    for(let u=-span/2+.28;u<span/2-.18;u+=.32)b(u,.16,q*(depth/2+.025),.1,h-.32,.05);
    for(const u of [-span/2+.15,span/2-.15])b(u,.12,q*(depth/2+.04),.2,h-.24,.1,dark);
    for(const y of [.04,h-.15])b(0,y,q*(depth/2+.06),span,.11,.12,dark);
    for(const u of [-span/2+.42,span/2-.42])b(u,.24,q*(depth/2+.07),.18,.32,.035,brass);
  }
  return parts;
}
function stair(w,len,h,theme) {
  const {parts,box,rail}=partsBuilder(),town=theme==='town';
  parts.push({kind:'steps',x:0,y:0,z:0,w,h,d:len,color:town?stone:steel,surface:town?'stone':'metal',solid:true});
  const n=Math.ceil(h/.3),run=len/n,rise=h/n;
  for(let i=0;i<n;i++) {
    const z=-len/2+(i+.5)*run,top=rise*(i+1);
    // A proud nosing wraps the step edge; none of its faces coincide with it.
    box(0,top-.025,z-run/2+.045,w+.04,.04,.11,town?'#e0d1b4':brass,town?'stone':'metal',false);
    if(!town)for(const dz of [-.1,.1])box(0,top+.003,z+dz,w-.25,.009,.025,dark,'metal',false);
  }
  for(const q of [-1,1]) {
    // Thin outer stringers: no transverse rail across the entry or landing.
    rail([q*(w/2-.13),.4,-len/2],[q*(w/2-.13),h+.4,len/2],town?.09:.06,town?stone:steel,town?'stone':'metal');
    rail([q*(w/2-.13),1.02,-len/2],[q*(w/2-.13),h+1.02,len/2],.055,town?dark:brass);
    for(let i=0;i<=4;i++) {
      const z=-len/2+i*len/4,y=i*h/4;
      box(q*(w/2-.13),y,z,.12,1.05,.12,town?dark:steel,'metal');
    }
  }
  return parts;
}
function gallery(w,d,y,theme,s) {
  const {parts,box,beam}=partsBuilder(),town=theme==='town',color=town?stone:steel;
  box(0,y-.35,0,w,.35,d,color,town?'stone':'metal');
  for(const q of [-1,1])for(const r of [-1,1]) {
    const x=q*(w/2-.25/s),z=r*(d/2-.25/s);
    box(x,0,z,.35/s,y-.35,.35/s,town?stone:dark,town?'stone':'metal');
    box(x,.02,z,.46/s,.15,.46/s,color,town?'stone':'metal',false);
    box(x,y-.6,z,.46/s,.25,.46/s,color,town?'stone':'metal',false);
  }
  for(const q of [-1,1]) {
    // Stone slabs meet directly at the town landing. Separate trim bands on
    // both slabs overlapped along that shared edge and the stair connection.
    if(!town) {
      box(0,y-.3,q*d/2,w,.16,.08,dark,'metal',false);
      box(q*w/2,y-.3,0,.08,.16,d,dark,'metal',false);
    }
    // Harbor decks have four full-height posts; omit the hanging braces that
    // ended in mid-air beneath the slab instead of connecting to those posts.
    if(theme==='core')for(const x of [-w*.28,w*.28])beam([x,y-.35,q*(d/2-.4)],[x+q*.6,y-1.1,q*(d/2-.4)],.06);
  }
  // Inlaid paving / anti-slip strips remain flush with the walkable top.
  for(let z=-d/2+.6;z<d/2;z+=town?1.2:.7)box(0,y+.002,z,w-.12,.006,town?.018:.035,town?'#a59880':'#93a398',town?'stone':'metal',false);
  return parts;
}
export function makeFurnishings(s) {
  const out={};
  out.town_wall=masonry(1.2,8,3.2);
  out.town_parapet=masonry(18,.35,1);
  out.town_balcony_cover=masonry(5,1,1.1);
  out.harbor_spawn=bulkhead(1.4,7,3.2);
  out.harbor_cover_long=bulkhead(10,.7,2.4);
  out.harbor_cover_short=bulkhead(.7,8,2.4);
  out.freight_crate=storageCrate(1.3/s,1.3,1.3/s);
  out.town_stairs=stair(6,10,3.5,'town');
  out.harbor_stairs=stair(8,9,3,'harbor');
  for(const [id,w,d,y,theme] of [['town_gallery',18,14,3.5,'town'],['town_landing',6,4,3.5,'town'],['harbor_gallery',8,12,3,'harbor'],['core_gallery',8,38,4,'core'],['core_balcony',7,15,4,'core']])out[id]=gallery(w,d,y,theme,s);
  {
    const {parts,box,beam}=partsBuilder();
    for(const z of [-.3,0,.3])box(0,.42,z,5,.14,.26,wood,'wood');
    for(const y of [.6,.82,1.04])box(0,y,.34,5,.17,.14,wood,'wood');
    for(const q of [-1,1])box(q*1.95,0,0,.22,.42,.75,dark,'metal');
    for(const q of [-1,1]) {
      box(q*1.95,.38,.42,.1,.86,.1,dark,'metal',false);
      beam([q*2.2,.5,-.3],[q*2.2,.83,-.3],.045,dark);
      beam([q*2.2,.83,-.3],[q*2.2,.83,.3],.045,dark);
    }
    out.bench=parts;
  }
  {
    const {parts,box,beam,tube,cyl}=partsBuilder();
    tube(0,0,0,1.42,1.02,.92,'#c0b292','stone');
    tube(0,.92,0,1.5,.96,.18,'#ddd0b2','stone');
    for(const y of [.3,.61])tube(0,y,0,1.425,1.42,.018,'#8e826d','stone',false);
    cyl(0,.12,0,1.02,.05,'#284a47','glass');
    for(const q of [-1,1])box(q*1.22,1.1,0,.18,1.3,.2,wood,'wood');
    beam([-1.32,2.25,0],[1.32,2.25,0],.1,wood,'wood');
    beam([0,.55,0],[0,2.25,0],.018,'#84765a','wood');
    tube(0,.42,0,.22,.18,.3,'#82694c','wood',false);
    out.well=parts;
  }
  {
    const {parts,box}=partsBuilder();
    for(const x of [-2.7,2.7])box(x,0,0,.7,3.2,.7,stone,'stone');
    box(0,3.2,0,6,.5,.6,'#d6c8a8','stone');
    for(const x of [-2.7,2.7]){box(x,0,0,.84,.2,.84,stone,'stone',false);box(x,3.05,0,.85,.15,.8,stone,'stone',false);}
    out.town_colonnade=parts;
  }
  {
    const {parts,box,rail}=partsBuilder();
    parts.push({kind:'ramp',role:'walk-ramp',x:0,y:0,z:0,w:20,h:4,d:6,dir:'e',color:steel,surface:'metal',solid:true});
    for(let x=-9.75;x<10;x+=.5)box(x,(x+10)*.2+.006,0,.065,.012,5.7,'#98a69c','metal',false);
    for(const q of [-1,1]) {
      rail([-10,1,q*2.8],[10,5,q*2.8],.055,brass);
      for(let x=-9.7;x<10;x+=3.9)box(x,(x+10)*.2,q*2.8,.12,1.05,.12,steel,'metal');
      for(let x=-8;x<10;x+=4)box(x,.15,q*3.025,.14,(x+10)*.2-.15,.05,dark,'metal',false);
    }
    out.core_ramp=parts;
  }
  {
    const {parts,box}=partsBuilder();
    box(0,0,0,9,2.4,1.2,dark,'metal');
    for(const q of [-1,1]) {
      for(const x of [-3,0,3]) {
        box(x,.85,q*.615,2.65,1.32,.03,'#151e20','glass',false);
        for(const dx of [-1.38,1.38])box(x+dx,.78,q*.65,.09,1.46,.1,steel,'metal',false);
        for(const y of [.78,2.16])box(x,y,q*.65,2.85,.08,.1,steel,'metal',false);
        for(let u=-1.1;u<1.2;u+=.37)box(x+u,.38,q*.63,.12,.12,.08,brass,'metal',false);
      }
      for(let x=-4;x<4.1;x+=.28)box(x,.08,q*.615,.04,.17,.04,steel,'metal',false);
    }
    out.control_console=parts;
    out.control_console_short=parts.map(p=>({...p,x:p.x*8/9,w:p.w*8/9}));
  }
  {
    const {parts,beam,cyl}=partsBuilder();
    // Smooth pipe legs, rounded elbow sockets and a continuous overhead header.
    for(const z of [-17,17]) {
      cyl(0,0,z,.35,7.55,brass,'metal');
      cyl(0,.03,z,.52,.18,dark,'metal');
      beam([0,7.55,z],[0,7.55,z>0?16.6:-16.6],.4,brass,'metal',true);
    }
    beam([0,7.55,-17],[0,7.55,17],.4,brass,'metal',true);
    for(const z of [-16,-8,0,8,16])beam([0,7.55,z-.08],[0,7.55,z+.08],.49,steel);
    out.pipe_gantry=parts;
  }
  {
    const {parts,beam}=partsBuilder();
    beam([-8,.44,0],[8,.44,0],.35,steel,'metal',true);
    for(const x of [-8,0,8])beam([x-.08,.44,0],[x+.08,.44,0],.44,dark);
    out.pipe_run=parts;
  }
  return out;
}
