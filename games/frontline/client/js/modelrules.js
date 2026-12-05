// 모델 규칙 (총·근접 무기 .glb): 이름 규칙(docs/GUN_MODELING.md)에 맞춰 부착 지점·부품·색 칸을 찾고,
// 게임의 총 기준점(spec, guns.js 의 BUILD 가 돌려주는 것과 같은 모양)으로 바꾼다. 규칙 검사도 여기서 한다.
//   축: glTF 로 내보내면 Blender 의 +Y(앞)가 -Z, +Z(위)가 +Y 가 된다 → 게임과 같은 방향 (총구 = -Z, 위 = +Y, 오른쪽 = +X)
import { slotOf } from './modelrules/constants.js';
export { SOCKETS, MELEE_SOCKETS, modelType, socketsFor, PARTS, SLOTS, SKINS, slotOf } from './modelrules/constants.js';
export { scanModel, gunSpec } from './modelrules/scan.js';
export { checkModel, CLIP_NAMES, aoInfo } from './modelrules/check.js';

// 스킨 적용 (색 칸별 색). palette = null 이면 모델 원래 색
export function applySkin(root, palette) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const mats = [].concat(o.material);
    for (const m of mats) {
      if (!m.userData.orig) m.userData.orig = { color: m.color.getHex(), emissive: m.emissive ? m.emissive.getHex() : 0 };
      const slot = slotOf(m.userData.slot || m.name);
      m.userData.slot = slot;
      const c = palette && palette[slot];
      m.color.setHex(c ? parseInt(c.slice(1), 16) : m.userData.orig.color);
      if (m.emissive && slot === 'core') { m.emissive.setHex(c ? parseInt(c.slice(1), 16) : m.userData.orig.emissive || m.userData.orig.color); m.emissiveIntensity = 1.4; }
    }
  });
}
