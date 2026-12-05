// Orthogonal pipe runs with tangent quarter-circle elbows. Shared by art and collision.
export function roundedPipe(points,r,bend,color,solid=true) {
  const parts=[];
  const line=(a,b)=>{if(Math.hypot(...b.map((v,i)=>v-a[i]))>1e-6)parts.push({kind:'beam',a,b,r,color,surface:'metal',solid,pipe:true});};
  let last=points[0];
  for(let i=1;i<points.length-1;i++) {
    const p=points[i],a=p.map((v,k)=>v-points[i-1][k]),b=points[i+1].map((v,k)=>v-p[k]);
    const la=Math.hypot(...a),lb=Math.hypot(...b),incoming=a.map(v=>v/la),outgoing=b.map(v=>v/lb);
    const radius=Math.min(bend,la*.45,lb*.45);
    if(radius<=r||Math.abs(incoming.reduce((s,v,k)=>s+v*outgoing[k],0))>1e-6)throw new Error('Pipe elbows require a clear right-angle bend');
    const enter=p.map((v,k)=>v-incoming[k]*radius),exit=p.map((v,k)=>v+outgoing[k]*radius);
    line(last,enter);
    parts.push({kind:'elbow',center:enter.map((v,k)=>v+outgoing[k]*radius),u:outgoing.map(v=>-v),v:incoming,bend:radius,r,color,surface:'metal',solid});
    last=exit;
  }
  line(last,points.at(-1));return parts;
}

export function elbowPoint(p,t) {
  const a=t*Math.PI/2;
  return p.center.map((v,i)=>v+p.bend*(p.u[i]*Math.cos(a)+p.v[i]*Math.sin(a)));
}
