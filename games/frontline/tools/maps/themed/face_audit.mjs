// Conservative exposed coplanar-box audit in authoring metres. Touching edges
// are fine; same-facing faces with overlapping area can flicker at oblique angles.
// Buried contacts are masked by a third box (e.g. a sill covering mullion ends).
export const range=(p,k)=>k==='y'?[p.y,p.y+p.h]:[p[k]-p[k==='x'?'w':'d']/2,p[k]+p[k==='x'?'w':'d']/2];
export function overlapVolume(a,b) {
  return ['x','y','z'].every(k=>Math.min(range(a,k)[1],range(b,k)[1])-Math.max(range(a,k)[0],range(b,k)[0])>1e-6);
}
export function coplanarFaces(parts) {
  const boxes=parts.map((p,i)=>({...p,index:i})).filter(p=>p.kind==='box'),bad=[];
  const inside=(p,v)=>['x','y','z'].every(k=>v[k]>range(p,k)[0]+1e-7&&v[k]<range(p,k)[1]-1e-7);
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)for(const axis of ['x','y','z'])for(const side of [0,1]) {
    const a=boxes[i],b=boxes[j],plane=range(a,axis)[side];
    if(Math.abs(plane-range(b,axis)[side])>1e-6 || (axis==='y'&&!side&&plane<=.001))continue;
    const other=['x','y','z'].filter(k=>k!==axis);
    const intervals=other.map(k=>[Math.max(range(a,k)[0],range(b,k)[0]),Math.min(range(a,k)[1],range(b,k)[1])]);
    if(intervals.some(([lo,hi])=>hi-lo<=1e-5))continue;
    let exposed=false;
    for(const u of [.15,.5,.85])for(const v of [.15,.5,.85]) {
      const sample={[axis]:plane+(side?1:-1)*.0001};
      for(let k=0;k<2;k++)sample[other[k]]=intervals[k][0]+(intervals[k][1]-intervals[k][0])*(k?v:u);
      if(!boxes.some((p,k)=>k!==i&&k!==j&&inside(p,sample)))exposed=true;
    }
    if(exposed)bad.push({a:a.index,b:b.index,axis,side,plane,area:intervals.reduce((s,[lo,hi])=>s*(hi-lo),1),roles:[a.role||a.color,b.role||b.color]});
  }
  return bad;
}
