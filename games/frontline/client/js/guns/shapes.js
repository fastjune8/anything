// 코드로 만드는 총: 공용 재질·상자/원통 도형
import * as THREE from 'three';
import { dressMaterial } from '../gunmat.js';

// 무기 크기 (모든 총 공통 배율). 1.60 m 캐릭터에 맞춘 값 — 총 모델(.glb)·코드 모양은 그대로 두고 여기서만 줄인다.
// 총 모양은 안쪽 그룹을 줄이고, 밖에서 쓰는 기준점(손잡이·가늠자·총구 위치 등)은 같은 배율로 줄인 값을 돌려준다.
// 캐릭터 라이플 클립(build_animations_V.3.py 의 WEAPON_SCALE)도 같은 값으로 구웠다 — 바꾸면 클립도 다시 구워야 한다.
export const WEAPON_SCALE = 0.9;
const LEN_KEYS = ['muzzleZ', 'sightY', 'gripZ', 'gripY', 'supportZ', 'supportY', 'barrelY'];
// 코드로 만든 총의 기준점을 배율에 맞춘다 (hip·adsZ 는 카메라 기준 자리라 그대로)
export function scaleSpec(spec, k) {
  for (const key of LEN_KEYS) if (typeof spec[key] === 'number') spec[key] *= k;
  for (const key of ['optic', 'grip', 'tube']) if (Array.isArray(spec[key])) spec[key] = spec[key].map(v => v * k);
  spec.small = (spec.small || 1) * k;
  return spec;
}
// 파츠의 코드 모양을 총 배율로 그리는 그룹 (좌표는 줄이기 전 단위)
export function scaled(a, k) { const g = new THREE.Group(); g.scale.setScalar(k); a.add(g); return g; }

export const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0x1d1f22, metalness: 0.85, roughness: 0.42 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0x141516, metalness: 0.1, roughness: 0.75 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6a3d20, metalness: 0, roughness: 0.6 }),
  olive: new THREE.MeshStandardMaterial({ color: 0x424a30, metalness: 0.05, roughness: 0.8 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x0a1418, metalness: 0.9, roughness: 0.1 }),
  dot: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
  tube: new THREE.MeshStandardMaterial({ color: 0x0c0d0e, metalness: 0, roughness: 1, side: THREE.DoubleSide }), // 속이 빈 조준경 통 (안쪽 면도 보인다)
  sleeve: new THREE.MeshStandardMaterial({ color: 0x4b5338, roughness: 0.95 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.85 }),
};
for (const [k, m] of Object.entries(M)) { m.name = k; dressMaterial(m); } // 색 칸 재질 값 (steel = metal, polymer = dark …)

export function bx(g, w, h, d, x, y, z, mat, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m;
}
export function cy(g, r, len, x, y, z, mat) {
  const geo = new THREE.CylinderGeometry(r, r, len, 12); geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m;
}
// 가늠자(두 갈래). 반환한 부품들은 조준경을 달면 숨긴다 (irons)
export function rearSight(g, y, z) {
  return [bx(g, 0.005, 0.014, 0.006, -0.008, y, z, M.steel), bx(g, 0.005, 0.014, 0.006, 0.008, y, z, M.steel)];
}
export function limb(g, from, to, thick) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, len), M.sleeve);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
  g.add(m);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(thick * 0.85, thick * 0.95, thick * 1.1), M.glove);
  hand.position.copy(a); hand.quaternion.copy(m.quaternion); g.add(hand);
}
