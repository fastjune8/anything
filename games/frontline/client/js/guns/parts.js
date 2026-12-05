// 총에 다는 파츠 모델과 팔 붙이기
import * as THREE from 'three';
import { partModel } from '../partmodels.js';
import { M, WEAPON_SCALE, bx, cy, limb, scaled } from './shapes.js';

// ───────── 파츠 모델 ─────────
// 각 총의 BUILD 가 돌려주는 기준점: optic [윗면 높이, z], barrelY(총열 높이), grip [총열덮개 아랫면 높이, z], stock/mag/scope(크기를 바꿀 부품)
// 조준경: o = 받침 윗면이 원점인 그룹. 반환 = 조준선 높이
const OPTIC = {
  reddot(o) {
    bx(o, 0.03, 0.016, 0.05, 0, -0.002, 0, M.steel);
    bx(o, 0.003, 0.04, 0.042, -0.0175, 0.026, 0, M.steel); bx(o, 0.003, 0.04, 0.042, 0.0175, 0.026, 0, M.steel);
    bx(o, 0.038, 0.003, 0.042, 0, 0.047, 0, M.steel);
    bx(o, 0.0018, 0.0018, 0.001, 0, 0.028, 0, M.dot);
    return 0.028;
  },
  acog(o) {
    // 앞이 넓은 속 빈 통: 눈을 대면 안쪽 벽이 얇은 테두리로만 보여서 시야가 넓다
    const geo = new THREE.CylinderGeometry(0.019, 0.028, 0.06, 24, 1, true); geo.rotateX(Math.PI / 2);
    const tube = new THREE.Mesh(geo, M.tube); tube.position.set(0, 0.036, 0); o.add(tube);
    bx(o, 0.024, 0.02, 0.06, 0, 0.002, -0.01, M.steel);
    bx(o, 0.0012, 0.0012, 0.001, 0, 0.036, -0.03, M.dot);
    return 0.036;
  },
};
// 총구 장치: 반환 = 총구가 앞으로 나간 길이
const BARREL = {
  suppressor(a, y, z, s) { cy(a, 0.019 * s, 0.17 * s, 0, y, z - 0.08 * s, M.polymer); cy(a, 0.0205 * s, 0.012 * s, 0, y, z - 0.012 * s, M.steel); return 0.165 * s; },
  comp(a, y, z, s) { cy(a, 0.0145 * s, 0.05 * s, 0, y, z - 0.02 * s, M.steel); bx(a, 0.034 * s, 0.006 * s, 0.012 * s, 0, y, z - 0.03 * s, M.steel); return 0.045 * s; },
  long(a, y, z, s) { cy(a, 0.0095 * s, 0.13 * s, 0, y, z - 0.06 * s, M.steel); cy(a, 0.0125 * s, 0.02 * s, 0, y, z - 0.118 * s, M.steel); return 0.128 * s; },
};
const GRIP = {
  vertical(a, y, z) { bx(a, 0.026, 0.085, 0.028, 0, y - 0.04, z, M.polymer); },
  angled(a, y, z) { bx(a, 0.028, 0.03, 0.1, 0, y - 0.014, z, M.polymer, 0.35); },
  stubby(a, y, z) { bx(a, 0.03, 0.045, 0.032, 0, y - 0.02, z, M.polymer); },
};
const MAG_SCALE = { ext: 1.32, fast: 0.84 };

// 총에 파츠를 단다 (이미 달린 것은 떼고 새로). parts = { optic, barrel, grip, mag, stock } 중 있는 것만.
// 조준선 높이·총구 위치 등 파츠에 따라 달라지는 값(sightY, adsZ, muzzleZ, magRest)도 함께 갱신한다.
export function setGunParts(gun, parts = {}) {
  gun.parts = { ...parts };
  const a = gun.att, b = gun.base;
  for (const c of [...a.children]) { c.traverse(o => { if (o.geometry && !o.userData.sharedGeo) o.geometry.dispose(); }); a.remove(c); }
  gun.muzzleZ = b.muzzleZ; gun.sightY = b.sightY; gun.adsZ = b.adsZ;
  const hasOptic = !gun.scope && !!gun.optic && !!OPTIC[parts.optic];
  for (const m of gun.irons || []) m.visible = !hasOptic; // 조준경을 달면 가늠자/가늠쇠는 접는다
  gun.opticGroup = null;

  if (gun.scope && !gun.rigidParts) { // Authored hard-surface optics retain their proportions.
    gun.scope.scale.z = parts.optic === 'scope_lo' ? 0.72 : 1;
    if (parts.optic === 'scope_hi') cy(scaled(a, WEAPON_SCALE), 0.027, 0.1, 0, 0.065, -0.25, M.steel);
  } else if (hasOptic) {
    const o = new THREE.Group(), s = gun.small || 1;
    o.position.set(0, gun.optic[0], gun.optic[1]); o.scale.setScalar(s); a.add(o);
    o.userData.base = o.position.clone(); gun.opticGroup = o; // 덮개가 열리는 총은 덮개를 따라간다 (gunanim.js)
    const pm = partModel(parts.optic); // Blender 파츠 모델이 있으면 그것, 없으면 코드로 만든 모양
    if (pm) o.add(pm.root);
    gun.sightY = gun.optic[0] + (pm ? (pm.sockets.sight ? pm.sockets.sight.position.y : 0.03) : OPTIC[parts.optic](o)) * s;
    if (parts.optic === 'acog') gun.adsZ = -0.09 - gun.optic[1]; // 접안부가 눈 가까이 오도록
  }
  const pb = BARREL[parts.barrel] && partModel(parts.barrel);
  if (pb) { // 총구 장치 모델: 원점 = 총구 끝, socket_muzzle = 새 총구 끝
    const s = gun.small || 1, g = new THREE.Group();
    g.position.set(0, gun.barrelY, b.muzzleZ); g.scale.setScalar(s); g.add(pb.root); a.add(g);
    gun.muzzleZ -= (pb.sockets.muzzle ? -pb.sockets.muzzle.position.z : 0.1) * s;
  } else if (BARREL[parts.barrel]) gun.muzzleZ -= BARREL[parts.barrel](a, gun.barrelY, b.muzzleZ, gun.small || 1);
  const pg = gun.grip && GRIP[parts.grip] && partModel(parts.grip);
  if (pg) { pg.root.position.set(0, gun.grip[0], gun.grip[1]); pg.root.scale.setScalar(WEAPON_SCALE); a.add(pg.root); } // 앞 손잡이 모델: 원점 = 총열 덮개 아랫면
  else if (gun.grip && GRIP[parts.grip]) GRIP[parts.grip](scaled(a, WEAPON_SCALE), gun.grip[0] / WEAPON_SCALE, gun.grip[1] / WEAPON_SCALE);

  const ms = gun.rigidParts ? 1 : MAG_SCALE[parts.mag] || 1;
  if (gun.mag) { // 탄창: 윗부분은 그대로 두고 아래로 길어지거나 짧아진다 (Blender 모델은 원점이 탄창 윗면이라 그냥 늘리면 된다)
    const prm = gun.mag.geometry && gun.mag.geometry.parameters;
    const h = !gun.magPivotTop && prm ? prm.height : 0;
    gun.mag.scale.y = ms; gun.mag.position.copy(b.magPos); gun.mag.position.y -= h * (ms - 1) / 2;
    gun.magRest = gun.mag.position.clone();
  } else if (gun.tube && parts.mag === 'ext') cy(scaled(a, WEAPON_SCALE), 0.012, 0.1, 0, gun.tube[0] / WEAPON_SCALE, gun.tube[1] / WEAPON_SCALE - 0.045, M.steel); // 산탄총: 연장 튜브

  if (gun.stock) {
    const st = gun.stock, p = st.geometry && st.geometry.parameters; // p: 코드로 만든 총의 상자 크기 (Blender 모델은 없음)
    if (parts.stock === 'light') st.scale.set(0.5, 0.62, 1);
    else if (parts.stock === 'heavy') { st.scale.set(1.22, 1.12, 1.05); if (p) bx(scaled(a, WEAPON_SCALE), 0.034, 0.02, p.depth * 0.6, 0, st.position.y + p.height * 0.56 + 0.008, st.position.z, M.polymer, st.rotation.x); }
    else st.scale.set(1, 1, 1);
  }
}

// 1인칭 팔 (손 위치: spec.gripZ/gripY = 오른손, supportZ/supportY = 왼손)
// 반환: 왼팔 그룹 (모션 클립의 anim_hand_l 을 따라 움직일 수 있게 따로 묶는다)
export function attachArms(group, spec) {
  const gy = spec.gripY ?? -0.085, armL = new THREE.Group(), armR = new THREE.Group();
  group.add(armL, armR); group.userData.armR = armR; // 오른팔도 따로: 아킴보가 팔을 교차할 때 돌린다
  limb(armR, [0.005, gy, spec.gripZ], [0.13, gy - 0.215, spec.gripZ + 0.42], 0.075);
  if (spec.pistol) limb(armL, [-0.02, (spec.supportY ?? -0.09), spec.supportZ], [-0.22, -0.3, 0.42], 0.075);
  else limb(armL, [-0.005, spec.supportY ?? -0.05, spec.supportZ], [-0.24, -0.3, spec.supportZ + 0.4], 0.075);
  return armL;
}
