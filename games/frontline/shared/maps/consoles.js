// Stable console IDs derive from asset order, shared by the server and renderer.
export function consoleDefs(layout) {
  const s=layout.presentation?.scale||1;
  return (layout.assets||[]).filter(a=>a.id.startsWith('theme_control_console')).map((a,id)=>({
    id,x:a.x,z:a.z,y:a.y||0,angle:(a.rot||0)*Math.PI/180,s,
    length:a.id.endsWith('_short')?8:9,
  }));
}
export function consoleAtHit(defs,point,n) {
  if(n<0||n===2||n===3||n===6)return -1;
  for(const d of defs) {
    const co=Math.cos(d.angle),si=Math.sin(d.angle),dx=point.x-d.x,dz=point.z-d.z;
    const x=(dx*co+dz*si)/d.s,z=(-dx*si+dz*co)/d.s,y=point.y-d.y;
    if(Math.abs(Math.abs(z)-.6)>.055/d.s||y<.85||y>2.17)continue;
    const k=d.length/9;
    if([-3,0,3].some(c=>Math.abs(x-c*k)<=1.325*k))return d.id;
  }
  return -1;
}
