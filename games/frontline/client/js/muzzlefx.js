// 총구 화염 (three.quarks). 1인칭은 총 장면(vmScene), 다른 플레이어는 전장 장면(scene)에 따로 그린다.
//   효과 파일: content/vfx/muzzle_flash.json (만드는 스크립트: tools/vfx/make_muzzle.mjs)
//   파일을 못 읽으면 false 를 돌려주고, 부르는 쪽은 예전 화염을 그대로 쓴다
import { scene, vmScene } from './scene.js';
import { createQuarksLayer } from './quarksfx.js';

const ID = 'muzzle_flash';
const mine = createQuarksLayer(vmScene, { onTop: true }), others = createQuarksLayer(scene);
// 1인칭 효과가 준비되면 resolve(true) — viewmodel.js 가 예전 화염을 숨긴다
export const firstPersonReady = mine.prepare(ID, 6);
others.prepare(ID, 24);

export const myMuzzle = (anchor, scale) => mine.play(ID, { follow: anchor, scale });
export const worldMuzzle = (pos, dir, scale = 1) => others.play(ID, { pos, dir, scale });
export function updateMuzzleFx(dt) { mine.update(dt); others.update(dt); }
export function clearMuzzleFx() { mine.clear(); others.clear(); }
