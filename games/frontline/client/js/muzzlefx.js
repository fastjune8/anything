// 총구 화염. 1인칭은 총 장면(vmScene), 다른 플레이어는 전장 장면(scene)에 따로 그린다.
//   기본(USE_POOLED_MUZZLE=false): three.quarks 파티클 효과 — content/vfx/muzzle_flash.json (만드는 스크립트: tools/vfx/make_muzzle.mjs)
//     파일을 못 읽으면 false 를 돌려주고, 부르는 쪽은 예전 화염(스프라이트)을 그대로 쓴다
//   USE_POOLED_MUZZLE=true: 새로 만든 고정 풀(weaponVfx.js createMuzzlePool). 첫 발부터 보이지만 모양이 단순해서 예전 파티클 화염보다 못하다는 평이 있어 기본은 끈다
import { scene, vmScene } from './scene.js';
import { createQuarksLayer } from './quarksfx.js';
import { createMuzzlePool } from './weaponVfx.js';
import { report, register } from './diagnostics.js';

export const USE_POOLED_MUZZLE = false;
const ID = 'muzzle_flash';

let mine, others, play1, play3;
export let firstPersonReady;
if (USE_POOLED_MUZZLE) {
  mine = createMuzzlePool(vmScene, { capacity: 4, onTop: true, lights: 1 });
  others = createMuzzlePool(scene);
  firstPersonReady = Promise.resolve(true);
  play1 = (anchor, scale) => mine.play(null, null, scale, anchor);
  play3 = (pos, dir, scale) => others.play(pos, dir, scale);
} else {
  mine = createQuarksLayer(vmScene, { onTop: true });
  others = createQuarksLayer(scene);
  firstPersonReady = mine.prepare(ID, 6); // 1인칭 효과가 준비되면 resolve(true) — viewmodel.js 가 예전 화염을 숨긴다
  others.prepare(ID, 24);
  play1 = (anchor, scale) => mine.play(ID, { follow: anchor, scale });
  play3 = (pos, dir, scale) => others.play(ID, { pos, dir, scale });
}
export const myMuzzle = (anchor, scale) => play1(anchor, scale);
export const worldMuzzle = (pos, dir, scale = 1) => play3(pos, dir, scale);
export function updateMuzzleFx(dt) { mine.update(dt); others.update(dt); }
export function clearMuzzleFx() { mine.clear(); others.clear(); }
export function disposeMuzzleFx() { mine.dispose(); others.dispose(); }
export const muzzleStats = () => ({ mode: USE_POOLED_MUZZLE ? 'pool' : 'quarks', mine: mine.stats(), others: others.stats() });
// 진단 (?diag): 파티클 효과를 못 읽으면 예전 스프라이트 화염으로 대체된다 → 조용히 지나가지 않고 기록한다
register('muzzle', muzzleStats);
firstPersonReady.then(ok => { if (!ok) report('muzzle-effect-missing', `총구 화염 효과(content/vfx/${ID}.json)를 읽지 못해 단순 화염으로 대체합니다`); });
