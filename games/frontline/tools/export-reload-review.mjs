// Capture solved TP bones for inspecting the exact runtime poses in Blender.
import { writeFileSync } from 'node:fs';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS } from '../tests/animation-fixture.mjs';
const out = process.argv[2] || '/tmp/frontline-reload-poses.json', clips = [];
for (const w of WEAPONS.filter(w => !['melee','kunai'].includes(w.kind))) {
  const a = TPAnimator.create(), g = buildGun(w.id,false,{},false), s = newCharState();
  if (w.kind === 'akimbo') g.twin = buildGun(w.id,false,{},false);
  a.setGun(g); s.rifle = true;
  for (let i = 0; i < 120; i++) a.update(1/60,s);
  const duration = w.id === 'm870' ? w.reload * 3 + .55 : w.reload;
  const samples = [], indices = [7101,7381,7873,4853,5124];
  const skin = a.inst.meshes[0], joints = skin.geometry.attributes.skinIndex, weights = skin.geometry.attributes.skinWeight;
  for (const name of ['LeftThumb1Support','LeftThumb2','LeftIndex1Support','LeftIndex2','RightThumb1Support']) {
    const joint = skin.skeleton.bones.findIndex(b => b.name === name);
    for (let i = 0; i < joints.count; i++) {
      if ([0,1,2,3].some(k => joints.getComponent(i,k) === joint && weights.getComponent(i,k) > .6)) { indices.push(i); break; }
    }
  }
  const frames = Math.ceil(duration*60);
  for (let frame = 0; frame <= frames; frame++) {
    const t = frame/60;
    s.shell = w.id === 'm870'; s.endF = null;
    if (w.id === 'm870' && t >= 3*w.reload) { s.reloadF = null; s.endF = Math.min(1,(t-3*w.reload)/.55); }
    else s.reloadF = w.id === 'm870' ? (t%w.reload)/w.reload : Math.min(1,t/w.reload);
    a.update(1/60,s); a.root.updateMatrixWorld(true);
    if (frame%4 && frame!==frames) continue; // 15Hz diagnostic bake; game playback remains continuous.
    const mesh = a.inst.meshes[0]; mesh.skeleton.update();
    samples.push({ frame: 1+frame/2, bones: Object.fromEntries([...a.bones].map(([n,b])=>[n,b.matrixWorld.toArray()])),
      skin: indices.map(i=>({i,p:mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).toArray()})) });
  }
  clips.push({ id:w.id,duration,samples });
}
writeFileSync(out,JSON.stringify({fps:30,clips})); console.log(out);
