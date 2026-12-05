// 무기 데이터에 연결한 모델(.glb)은 게임이 실제로 쓸 수 있어야 한다 (못 쓰면 말없이 코드로 만든 임시 모양이 나온다)
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS } from '../shared/weapons.js';
import { gunSpec } from '../client/js/modelrules.js';
import registry from '../content/models.json' with { type: 'json' };
import { check, failed } from './helpers.mjs';

globalThis.self = globalThis;
globalThis.createImageBitmap ||= async () => ({ width: 1, height: 1, close() {} });
const warn = console.warn; console.warn = () => {}; const error = console.error;
for (const w of WEAPONS.filter(x => x.model)) {
  const reg = registry.find(m => m.id === w.model);
  const bytes = fs.readFileSync(new URL(`../content/${reg.file}`, import.meta.url));
  console.error = () => {}; // Node 에는 텍스처를 그릴 곳이 없다
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  console.error = error;
  const group = new THREE.Group(); group.add(gltf.scene); group.updateMatrixWorld(true);
  const spec = gunSpec(group);
  check(spec && Number.isFinite(spec.muzzleZ) && spec.muzzleZ < spec.gripZ, `${w.name}: ${w.model} 을 게임에 쓸 수 있다`);
}
console.warn = warn;
process.exit(failed() ? 1 : 0);
