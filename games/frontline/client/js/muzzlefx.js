// 1인칭/월드 총구는 별도 고정 풀. 외부 효과 파일의 로드 여부와 무관하게 첫 발부터 보인다.
import { scene, vmScene } from './scene.js';
import { createMuzzlePool } from './weaponVfx.js';
const mine = createMuzzlePool(vmScene, { capacity: 4, onTop: true, lights: 1 });
const others = createMuzzlePool(scene);
export const firstPersonReady = Promise.resolve(true);
export const myMuzzle = (anchor, scale) => mine.play(null, null, scale, anchor);
export const worldMuzzle = (pos, dir, scale = 1) => others.play(pos, dir, scale);
export function updateMuzzleFx(dt) { mine.update(dt); others.update(dt); }
export function clearMuzzleFx() { mine.clear(); others.clear(); }
export function disposeMuzzleFx() { mine.dispose(); others.dispose(); }
export const muzzleStats = () => ({ mine: mine.stats(), others: others.stats() });
