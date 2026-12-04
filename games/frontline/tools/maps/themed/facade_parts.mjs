// One window assembly per pane. Edges butt together; there are no overlapping
// old/new sills or full-length cross-bars drawn on the same plane.
export function windowParts(p, shutters=false) {
  const zFace=p.face.endsWith('z'),q=p.face[0]==='p'?1:-1;
  // Through-wall reveals line the aperture slightly inward. Otherwise their
  // inner faces coincide with the wall's aperture edges and flicker.
  const inset=p.revealInset||0,span=(zFace?p.w:p.d)-2*inset,depth=zFace?p.d:p.w;
  const y=p.y+inset,height=p.h-2*inset;
  const plane=(zFace?p.z:p.x)-q*depth/2;
  const group=`window:${p.x},${p.y},${p.z}`,parts=[];
  const add=(u,y,w,h,front,back,color,role)=>{
    const n=plane+q*(front+back)/2;
    parts.push({kind:'box',x:zFace?p.x+u:n,y,z:zFace?n:p.z+u,
      w:zFace?w:front-back,h,d:zFace?front-back:w,
      solid:false,bevel:0,color,surface:role==='shutter'?'roof':'stone',
      facade:group,face:p.face,role});
  };
  const stone='#c8bca2',metal='#8d9b94',jamb=.12+inset,mullion=.055;
  const front=p.revealDepth?p.revealDepth/2+depth/2:.16,back=p.revealDepth?-p.revealDepth/2+depth/2:-.01;
  for(const q of [-1,1])add(q*(span/2+jamb/2),y,jamb,height,front,back,stone,'jamb');
  add(0,y+height,span+2*jamb,.14+inset,front,back,stone,'lintel');
  add(0,p.y-.14,span+2*jamb,.14+inset,front+.08,back,stone,'sill');
  if(p.crossbars!==false) {
    add(0,p.y,mullion,p.h,.10,.055,stone,'mullion');
    // Two transoms meet the mullion's edges instead of crossing its front face.
    for(const q of [-1,1])add(q*(span+mullion)/4,p.y+p.h*.53-.025,(span-mullion)/2,.05,.10,.055,metal,'transom');
  }
  if(shutters)for(const q of [-1,1]) {
    const u=q*(span/2+jamb+.06+.11);
    add(u,p.y,.22,p.h,.11,0,'#506d68','shutter');
    add(u,p.y+.2,.18,.045,.125,.11,'#82918a','shutter-brace');
  }
  return parts;
}
