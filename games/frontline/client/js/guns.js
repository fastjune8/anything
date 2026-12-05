// 총과 병사 모델. 총은 상자/원통을 조합해 만들고, 파츠(조준경·총열·손잡이·탄창·개머리판)는 setGunParts 로 갈아 끼운다.
// 조준경·총구 장치·앞 손잡이는 Blender 파츠 모델(content/parts/<id>.glb, partmodels.js)이 있으면 그것을 쓴다.
import * as THREE from 'three';
import { modelFor, modelIdFor } from './gunmodels.js';
import { gunSpec } from './modelrules.js';
import { dressGun, dressGunLite } from './gunmat.js';
import { attachClips, resetClipPose } from './gunanim.js';
import { attachDecor } from './gundecor.js';
import { WEAPON_SCALE, scaleSpec, scaled } from './guns/shapes.js';
import { BUILD } from './guns/build.js';
import { attachArms, setGunParts } from './guns/parts.js';
export { WEAPON_SCALE } from './guns/shapes.js';
export { setGunParts, attachArms } from './guns/parts.js';
export { buildSoldier } from './guns/soldier.js';

// 총 모델 그룹 + 기준점(spec) → 파츠를 달 수 있는 총 객체. 코드로 만든 총과 Blender 모델(modelrules.js)이 같이 쓴다
// detail = false: 질감 셰이더 없이 재질 값만 (다른 플레이어가 든 총 — 작게 보이고 수가 많다)
export function wrapGun(group, spec, parts, detail = true) {
  const att = new THREE.Group(); group.add(att); // 파츠 모델이 들어가는 곳
  const gun = { group, att, ...spec, base: { muzzleZ: spec.muzzleZ, sightY: spec.sightY, adsZ: spec.adsZ, magPos: spec.mag ? spec.mag.position.clone() : null } };
  setGunParts(gun, parts);
  return detail ? dressGun(gun) : dressGunLite(gun); // 색 칸별 질감 + 총마다 자기 재질 (효과용)
}

// 등록된 모델(.glb)로 총 만들기. 부착 지점이 모자라면 null (→ 코드로 만든 총)
function buildFromModel(src, modelId, withArms, parts, detail) {
  const group = new THREE.Group(), root = src.clone(true);
  group.userData.gunRoot = true;     // 스킨 무늬의 좌표 기준 (gunpattern.js)
  root.scale.setScalar(WEAPON_SCALE); // 총 크기 배율 → gunSpec 의 기준점도 줄어든 자리로 나온다
  root.userData.gunModel = modelId;  // 모양 스킨이 바꿀 자리 (gunskinmodels.js)
  group.add(root); group.updateMatrixWorld(true);
  const spec = gunSpec(group);
  if (!spec) return null;
  spec.small = (spec.small || 1) * WEAPON_SCALE; // 조준경·총구 장치 파츠도 같은 배율
  const armL = withArms ? attachArms(group, spec) : null;
  const gun = wrapGun(group, spec, parts, detail);
  gun.model = modelId; // 어떤 모델로 만들었는지 (확인·테스트용)
  gun.modelScale = WEAPON_SCALE;
  gunInstances.set(root, gun);
  return attachClips(gun, root, root.animations, armL); // 모션 클립 (재장전 등, docs/GUN_MODELING.md 11). anim_hand_l = 왼손 목표
}

// Preserve the public gun/group identity used by FP, TP, muzzle FX and loadout.
// A model skin replaces geometry AND its authored sockets/rig, never just skin.
const gunInstances = new WeakMap();
export const gunForModelRoot = root => gunInstances.get(root);
export const captureGunVariant = gun => ({ props: { ...gun }, children: gun.group.children.filter(o=>o!==gun.flash) });
export function createGunVariant(gun, src, model) {
  const next = buildFromModel(src,model,!!gun.armL,gun.parts,!!gun.mats);
  let reference;
  gun.animRoot.traverse(o=>{if(o.isMesh&&!reference)reference=o;});
  if(next&&reference)next.animRoot.traverse(o=>{if(o.isMesh){o.castShadow=reference.castShadow;o.receiveShadow=reference.receiveShadow;o.renderOrder=reference.renderOrder;o.layers.mask=reference.layers.mask;}});
  return next ? captureGunVariant(next) : null;
}
export function activateGunVariant(gun, variant) {
  const keep = { group:gun.group, flash:gun.flash, weaponId:gun.weaponId, skin:gun.skin }, parts=gun.parts;
  gun.mixer?.stopAllAction();
  for (const child of [...keep.group.children]) if (child!==keep.flash) keep.group.remove(child);
  for (const child of variant.children) keep.group.add(child);
  for (const key of Object.keys(gun)) delete gun[key];
  Object.assign(gun,variant.props,keep);
  gun.actions={}; gun.mixer=null; gun.poseNodes=null; gun.motion=null;
  gunInstances.set(gun.animRoot,gun);
  attachDecor(gun,gun.animRoot);
  setGunParts(gun,parts); resetClipPose(gun);
  if(gun.flash)gun.flash.position.set(0,gun.rigidParts?gun.barrelY:.005,gun.muzzleZ-(gun.rigidParts?0:.05));
}

// withArms: 1인칭 뷰모델용 팔 포함 여부
// 무기 데이터에 등록된 모델이 연결돼 있으면 그 모델로, 아니면 코드로 만든 총
// detail: 질감 셰이더까지 (1인칭·무기고). 다른 플레이어의 총은 false
export function buildGun(id, withArms, parts, detail = true) {
  const src = modelFor(id);
  if (src) { const g = buildFromModel(src, modelIdFor(id), withArms, parts, detail); if (g) { g.weaponId=id; return g; } }
  const group = new THREE.Group(), body = scaled(group, WEAPON_SCALE);
  group.userData.gunRoot = true; // 총 모양은 줄인 그룹 안에
  const spec = scaleSpec((BUILD[id] || BUILD.ar)(body), WEAPON_SCALE); // 모델도 코드 모양도 없는 무기(모델을 못 불러온 새 무기)는 소총 모양으로
  const armL = withArms ? attachArms(group, spec) : null;
  const gun = wrapGun(group, spec, parts, detail);
  gun.armL = armL;
  return gun;
}
