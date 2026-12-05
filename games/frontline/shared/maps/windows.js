// Shared by the exported GLB and its runtime fallback, without a second overlay.
export const WINDOW_GLASS={color:'#b1cbd3',opacity:.42,roughness:.1,metalness:.2,envMapIntensity:1.8};

// IDs follow generated collider order, so every client and room agrees on a pane.
export function windowDefs(layout) {
  return layout.colliders.filter(c=>Number.isInteger(c.windowId)).map(c=>({
    id:c.windowId,x:(c.minX+c.maxX)/2,y:(c.minY+c.maxY)/2,z:(c.minZ+c.maxZ)/2,
    w:c.maxX-c.minX,h:c.maxY-c.minY,d:c.maxZ-c.minZ,
  }));
}

// Mutate only the room/client's array, never the shared map definition or boxes.
export function removeWindow(colliders,id) {
  const i=colliders.findIndex(c=>c.windowId===id);
  if(i<0)return false;
  colliders.splice(i,1);return true;
}
