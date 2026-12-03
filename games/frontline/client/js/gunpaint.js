// 질감 셰이더 없는 총(다른 플레이어·3인칭의 내 몸·로비 무대)에 스킨 입히기.
//   이런 총은 같은 모델끼리 재질을 같이 쓰므로, 처음 칠할 때 이 총의 것으로 복제한 뒤 색을 바꾼다
import { applySkin } from './modelrules.js';
import { skinPalette } from './gunskins.js';

function paintOne(gun, key) {
  if ((gun.skin || null) === (key || null)) return;
  if (!gun.ownMats) {
    const copies = new Map();
    const own = m => { let c = copies.get(m); if (!c) copies.set(m, c = m.clone()); return c; };
    gun.group.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); });
    gun.ownMats = true;
  }
  gun.skin = key || null;
  applySkin(gun.group, key ? skinPalette(key) : null);
}
// key = 스킨 (없으면 모델 원래 색). 아킴보의 왼손 총도 같이
export function paintGun(gun, key) { paintOne(gun, key); if (gun.twin) paintOne(gun.twin, key); }
