// Read the production mannequin's rest/idle transforms for Blender authoring.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { THREE as T, TPAnimator, newCharState, root } from '../tests/animation-fixture.mjs';
const animator=TPAnimator.create(); animator.model.rotation.y=0;
animator.root.updateMatrixWorld(true);
const rest=Object.fromEntries([...animator.bones].map(([n,b])=>[n,{world:b.matrixWorld.toArray(),parent:b.parent?.name,position:b.position.toArray(),quaternion:b.quaternion.toArray()}]));
const state=newCharState();
for(let frame=0;frame<120;frame++)animator.update(1/60,state);
animator.root.updateMatrixWorld(true);
const idle=Object.fromEntries([...animator.bones].map(([n,b])=>[n,{world:b.matrixWorld.toArray(),position:b.position.toArray(),quaternion:b.quaternion.toArray()}]));
const name='mannequin_thirdperson_v_2';
const data={character:name,sha256:createHash('sha256').update(await readFile(root+'content/characters/'+name+'.glb')).digest('hex'),rest,idle};
await mkdir(root+'art/animations/crouch_v1',{recursive:true});
await writeFile(root+'art/animations/crouch_v1/basis.json',JSON.stringify(data,null,2)+'\n');
console.log(`Exported ${Object.keys(rest).length} bone transforms; model top ${(new T.Box3().setFromObject(animator.model)).max.y.toFixed(3)}m`);
