// Physical v9 grip landmarks in unscaled weapon metres, measured after IK.
// These check actual finger pads, not the authored Euler controls.
export function measureRevolverGrip(T,bones,g){
 const pad=name=>g.group.worldToLocal(bones.get(name+'3').localToWorld(new T.Vector3(0,.013,0))).divideScalar(g.modelScale);
 const index=pad('RightIndex'),thumb=pad('RightThumb'),support=pad('LeftThumb');
 const row=bones.get('RightLittle1').getWorldPosition(new T.Vector3()).sub(bones.get('RightIndex1').getWorldPosition(new T.Vector3())).normalize().applyQuaternion(g.group.getWorldQuaternion(new T.Quaternion()).invert());
 return {index:index.toArray(),thumb:thumb.toArray(),support:support.toArray(),
  triggerError:index.distanceTo(new T.Vector3(0,-.047,-.004)),
  thumbError:thumb.distanceTo(new T.Vector3(-.021,-.060,.043)),
  supportError:support.distanceTo(new T.Vector3(-.025,-.078,.038)),
  gripAlignment:row.dot(new T.Vector3(0,-.92,.39).normalize())};
}
export function assertRevolverGrip(assert,r){
 assert(r.triggerError<.004,`index pad misses trigger guard: ${r.triggerError}m`);
 assert(r.thumbError<.006&&r.supportError<.006,'thumbs must fold beside the grip, rather than extend toward the cylinder');
 assert(r.gripAlignment>.90,'knuckles must follow the downward/backward grip rake');
}
