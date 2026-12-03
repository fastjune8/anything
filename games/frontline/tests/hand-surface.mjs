// Inspect the deformed surface, not only a weighted skin matrix determinant.
// Self-contained so the browser suite can use the exact same probe.
export function makeHandSurfaceProbe(T, mesh) {
  const geo=mesh.geometry, p=geo.attributes.position, j=geo.attributes.skinIndex, w=geo.attributes.skinWeight;
  const selected=new Map(), bones=new Map(mesh.skeleton.bones.map(b=>[b.name,b]));
  for(let i=0;i<p.count;i++) {
    let max=0, bone;
    for(let k=0;k<4;k++)if(w.getComponent(i,k)>max){max=w.getComponent(i,k);bone=mesh.skeleton.bones[j.getComponent(i,k)];}
    const match=/^(Left|Right)(Hand|WristSupport|(?:Thumb|Index|Middle|Ring|Little)[123](?:Support)?)$/.exec(bone.name);
    if(match)selected.set(i,match[1]);
  }
  const seen=new Set(), edges=[], a=new T.Vector3(), b=new T.Vector3();
  for(let i=0;i<geo.index.count;i+=3)for(let k=0;k<3;k++) {
    const u=geo.index.getX(i+k),v=geo.index.getX(i+(k+1)%3);
    if(!selected.has(u)||selected.get(u)!==selected.get(v))continue;
    const key=Math.min(u,v)+':'+Math.max(u,v);if(seen.has(key))continue;seen.add(key);
    const length=a.fromBufferAttribute(p,u).distanceTo(b.fromBufferAttribute(p,v));
    if(length>.0001)edges.push({u,v,length,side:selected.get(u)});
  }
  const points=new Map([...selected.keys()].map(i=>[i,new T.Vector3()]));
  return () => {
    mesh.skeleton.update();const active={};
    for(const side of ['Left','Right'])active[side]=bones.get(side+'Hand')?.getWorldScale(a).length()>.5;
    for(const [i,side] of selected)if(active[side])mesh.applyBoneTransform(i,points.get(i).fromBufferAttribute(p,i));
    let ratio=1, detail=null;
    for(const edge of edges)if(active[edge.side]) {
      const value=points.get(edge.u).distanceTo(points.get(edge.v))/edge.length;
      if(value>ratio){ratio=value;detail=edge;}
    }
    return {ratio,detail};
  };
}
