import { CORE_CEILING, CORE_LIGHTS } from './architecture.js';
// Architecture is supplied by collision-backed GLBs. No decorative wall signs or text atlases.
// Only thin tread markers are generated here; they have no movement or bullet collision.
export function dressLayout(layout, presentation) {
  if (!presentation) return layout;
  const s=presentation.scale;
  const boxes=[], lamps=[];
  for(const a of layout.assets || []) {
    if(a.id==='theme_theatre') lamps.push({x:a.x,y:5.635,z:a.z-4.1*s,w:16*s,d:.1});
  }
  if(presentation.enclosed) for(const [x,z] of CORE_LIGHTS) lamps.push({x:x*s,y:CORE_CEILING-.365,z:z*s,w:4.5*s,d:.5*s});
  for(const b of layout.boxes) if (!b.invisible && !b.noCollide && !b.swap && b.h > .2 && b.h <= 3.5 && (b.w < 1 || b.d < 1) && b.mat === 'concrete') {
    boxes.push({...b,y:b.y+b.h,h:.018,mat:'concrete',tint:0xd8c99e,noCollide:true,noShadow:true,decor:true});
  }
  return {...layout,boxes:[...layout.boxes,...boxes],signs:[],lamps};
}
