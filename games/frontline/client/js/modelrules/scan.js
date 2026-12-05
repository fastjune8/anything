// 모델을 훑어 소켓·메시를 찾고 게임이 쓰는 치수를 만든다
import * as THREE from 'three';
import { EYE, PISTOL_LEN, keyOf, modelType } from './constants.js';

// 모델 안의 지점·부품·메시 찾기
export function scanModel(root) {
  root.updateMatrixWorld(true);
  const sockets = {}, parts = { irons: [] }, meshes = [], materials = new Map();
  root.traverse(o => {
    const s = keyOf(o.name, 'socket_');
    if (s !== null) { sockets[s] = o; return; }
    const p = keyOf(o.name, 'part_');
    if (p !== null) {
      if (p.startsWith('irons')) parts.irons.push(o);
      else if (!parts[p]) parts[p] = o;
    }
    if (o.isMesh) {
      meshes.push(o);
      for (const m of [].concat(o.material)) if (m) materials.set(m.uuid, m);
    }
  });
  return { sockets, parts, meshes, materials: [...materials.values()] };
}

export const posOf = o => o.getWorldPosition(new THREE.Vector3());
export function boxOf(meshes) {
  const b = new THREE.Box3();
  for (const m of meshes) b.expandByObject(m);
  return b;
}

// 게임용 기준점 (guns.js 의 wrapGun 에 그대로 넣는다). 필수 지점이 없으면 null
export function gunSpec(root, scan = scanModel(root)) {
  const { sockets: S, parts: P, meshes } = scan;
  if (modelType(scan) === 'melee') return meleeSpec(P, S);
  if (!S.ads || !S.muzzle || !S.hand_r || !S.hand_l) return null;
  const ads = posOf(S.ads), mz = posOf(S.muzzle), hr = posOf(S.hand_r), hl = posOf(S.hand_l);
  const len = boxOf(meshes).getSize(new THREE.Vector3()).z;
  const pistol = len < PISTOL_LEN;
  const eye = Number(S.ads.userData && S.ads.userData.eye) || (pistol ? EYE.pistol : EYE.rifle);
  const spec = {
    mag: P.mag || null, magPivotTop: true, stock: P.stock || null, scope: P.scope || null, irons: P.irons,
    muzzleZ: mz.z, barrelY: mz.y, sightY: ads.y, adsZ: -eye - ads.z,
    hip: pistol ? [0.15, -0.15, -0.44] : [0.19, -0.19, -0.42],
    gripZ: hr.z, gripY: hr.y, supportZ: hl.z, supportY: hl.y, pistol,
  };
  root.traverse(o => { if (o.userData.weaponProfile) spec.weaponProfile = o.userData.weaponProfile; });
  spec.rigidParts = spec.weaponProfile === 'highnoon_pbr_v1';
  if (S.optic) { const o = posOf(S.optic); spec.optic = [o.y, o.z]; }
  if (S.grip) { const g = posOf(S.grip); spec.grip = [g.y, g.z]; }
  if (pistol) spec.small = 0.72;
  return spec;
}

// 근접 무기: 가늠자·총구가 없다. 날 끝(socket_tip)을 총구 자리로 쓴다. 한 손 무기는 왼손 지점이 없어 손잡이 아래를 받친다
function meleeSpec(P, S) {
  if (!S.hand_r || !S.tip) return null;
  const hr = posOf(S.hand_r), tip = posOf(S.tip), hl = S.hand_l ? posOf(S.hand_l) : null;
  return {
    mag: null, stock: null, scope: null, irons: P.irons,
    muzzleZ: tip.z, barrelY: tip.y, sightY: 0.02, adsZ: -0.4, hip: [0.16, -0.14, -0.42],
    gripZ: hr.z, gripY: hr.y, supportZ: hl ? hl.z : hr.z, supportY: hl ? hl.y : undefined, oneHand: !hl, pistol: true, small: 0.8,
  };
}
