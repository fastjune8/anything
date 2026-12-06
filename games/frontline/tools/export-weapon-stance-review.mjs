// Capture idle, aim, carry, crouch and unchanged reloads on the actual TP rig.
import { writeFileSync, readFileSync } from 'node:fs';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS } from '../tests/animation-fixture.mjs';
const out = process.argv[2] || '/tmp/frontline-stance-poses.json', clips = [];
const { CHAR_FILES } = await import('../client/js/charassets.js');
const models=JSON.parse(readFileSync(new URL('../content/models.json',import.meta.url)));
for (const w of WEAPONS.filter(w => ['akimbo','m249','revolver'].includes(w.id))) {
  const a = TPAnimator.create(), g = buildGun(w.id,false,{},false), s = newCharState();
  if (w.kind === 'akimbo') g.twin = buildGun(w.id,false,{},false);
  a.setGun(g); s.rifle = true;
  for (let i = 0; i < 120; i++) a.update(1/60,s);
  const duration = w.id==='revolver'?9:10 + w.reload + 1;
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
    Object.assign(s,{ads:t>=2&&t<4?Math.min(1,(t-2)/.3):t>=4?Math.max(0,1-(t-4)/.3):0,fwd:t>=4&&t<6?2:t>=6&&t<8?7:0,sprint:t>=6&&t<8,crouch:t>=8&&t<10,reloadF:t>=10&&t<=10+w.reload?(t-10)/w.reload:null});
    s.shots=t>=2.5?Math.min(3,Math.floor((t-2.5)/(w.id==='revolver'?.5:.18))+1):0;
    if(w.id==='revolver'){
      Object.assign(s,{ads:t>=3.2&&t<4.6?Math.min(1,(t-3.2)/.2):t>=4.6?Math.max(0,1-(t-4.6)/.2):0,
        sprint:false,crouch:false,fwd:t>=5&&t<6?2:0,reloadF:t>=6.5&&t<7.25?(t-6.5)/w.reload:null});
      const start=[.8,1.3,1.8,7.8].find(time=>t+1e-6>=time&&t<time+.1-1e-6);
      s.firePrep=start===undefined?null:(t-start)/.1;
      s.shots=[.9,1.4,1.9,3.65,4.15,7.9].filter(time=>t+1e-6>=time).length;
    }
    a.update(1/60,s); a.root.updateMatrixWorld(true);
    if (frame%4 && frame!==frames) continue; // 15Hz diagnostic bake; game playback remains continuous.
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
