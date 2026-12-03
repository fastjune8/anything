// Architecture is supplied by collision-backed GLBs. No decorative wall signs or text atlases.
// Only thin tread markers are generated here; they have no movement or bullet collision.
export function dressLayout(layout, presentation) {
  if (!presentation) return layout;
  const boxes=[], lamps=[];
  for(const a of layout.assets || []) {
    if(a.id==='theme_reactor') for(const q of [-1,1])lamps.push({x:a.x,y:5,z:a.z+q*2.34,w:.45,d:.07});
    if(a.id==='theme_lighthouse') for(const q of [-1,1])lamps.push({x:a.x,y:8.4,z:a.z+q*1.29,w:.8,d:.06});
    if(a.id==='theme_theatre') lamps.push({x:a.x,y:5.58,z:a.z-4.6,w:14,d:.1});
  }
  for(const b of layout.boxes) if (!b.noCollide && !b.swap && b.h > .2 && b.h <= 3.5 && (b.w < 1 || b.d < 1) && b.mat === 'concrete') {
    boxes.push({...b,y:b.y+b.h+.01,h:.018,mat:'concrete',tint:0xd8c99e,noCollide:true,noShadow:true,decor:true});
  }
  return {...layout,boxes:[...layout.boxes,...boxes],signs:[],lamps};
}
