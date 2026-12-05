// Capture actual Fang ready, repeated slashes, walk/sprint/crouch and recovery for Blender diagnostics.
import { writeFileSync, readFileSync } from 'node:fs';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS } from '../tests/animation-fixture.mjs';
const out = process.argv[2] || '/tmp/frontline-fang-poses.json', clips = [];
const { CHAR_FILES } = await import('../client/js/charassets.js');
const {nextKnifeCut}=await import('../shared/knifecombo.js');
let next=0,last=-Infinity;const attacks=[1,1.6,2.2,2.8,4.6,5.2,5.8,6.4].map(at=>{const cut=nextKnifeCut(next,at-last);next=1-cut;last=at;return{at,cut};});
const models=JSON.parse(readFileSync(new URL('../content/models.json',import.meta.url)));
for (const w of WEAPONS.filter(w => w.id === 'knife')) {
  const a = TPAnimator.create(), g = buildGun(w.id,false,{},false), s = newCharState();
  if (w.kind === 'akimbo') g.twin = buildGun(w.id,false,{},false);
  a.setGun(g); s.rifle = false;
  for (let i = 0; i < 120; i++) a.update(1/60,s);
  const duration = 8.4;
  const samples = [], indices = [];
  const skin = a.inst.meshes[0], joints = skin.geometry.attributes.skinIndex, weights = skin.geometry.attributes.skinWeight;
  for(const f of [0,.25,.5,.75,1])indices.push(Math.floor((joints.count-1)*f));
  const guns=[['main',g],...(g.twin?[['twin',g.twin]]:[])];
  for (const name of ['LeftThumb1Support','LeftThumb2','LeftIndex1Support','LeftIndex2','RightThumb1Support']) {
    const joint = skin.skeleton.bones.findIndex(b => b.name === name);
    for (let i = 0; i < joints.count; i++) {
      if ([0,1,2,3].some(k => joints.getComponent(i,k) === joint && weights.getComponent(i,k) > .6)) { indices.push(i); break; }
    }
  }
  const frames = Math.ceil(duration*60);
  for (let frame = 0; frame <= frames; frame++) {
    const t = frame/60;
    Object.assign(s,{fwd:t>=2&&t<3?2:t>=5&&t<6?7:0,sprint:t>=5&&t<6,crouch:t>=6&&t<7,reloadF:null});
    const fired=attacks.filter(a=>t>=a.at);s.shots=fired.length;s.meleeCut=fired.at(-1)?.cut??0;
    a.update(1/60,s); a.root.updateMatrixWorld(true);
    if (frame%2 && frame!==frames) continue; // 30Hz diagnostic bake; game playback remains continuous.
    const mesh = a.inst.meshes[0]; mesh.skeleton.update();
    samples.push({ frame: 1+frame/2, bones: Object.fromEntries([...a.bones].map(([n,b])=>[n,b.matrixWorld.toArray()])),
      skin: indices.map(i=>({i,p:mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).toArray()})),
      guns: Object.fromEntries(guns.map(([key,gun])=>{
        const nodes={};gun.animRoot.traverse(o=>{
          let visible=o.visible;for(let p=o.parent;p && p!==gun.group;p=p.parent)visible &&=p.visible;
          if(o.name)nodes[o.name]={matrix:o.matrixWorld.toArray(),visible};
        });return [key,nodes];
      })) });
  }
  clips.push({ id:w.id,duration,samples,guns:guns.map(([key])=>({key,file:models.find(m=>m.id===w.model).file})) });
}
writeFileSync(out,JSON.stringify({fps:30,characters:CHAR_FILES,clips})); console.log(out);
