// 3인칭 병사 모델 (마네킹을 불러오지 못할 때)
import * as THREE from 'three';
import { bx } from './shapes.js';

// ───────── 3인칭 병사 모델 ─────────
export function buildSoldier(colorSet) {
  const uniform = new THREE.MeshStandardMaterial({ color: colorSet.uniform, roughness: 0.95 });
  const vest = new THREE.MeshStandardMaterial({ color: colorSet.vest, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb98a6a, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.85 });

  const root = new THREE.Group();
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * 0.1, 0.86, 0);
    bx(leg, 0.16, 0.76, 0.19, 0, -0.38, 0, uniform);
    bx(leg, 0.17, 0.12, 0.27, 0, -0.8, -0.03, dark);
    root.add(leg); legs.push(leg);
  }
  const upper = new THREE.Group(); upper.position.y = 0.86; root.add(upper);
  bx(upper, 0.4, 0.6, 0.22, 0, 0.3, 0, uniform);
  bx(upper, 0.44, 0.42, 0.27, 0, 0.34, 0, vest);
  bx(upper, 0.3, 0.16, 0.08, 0, 0.2, -0.17, vest);
  bx(upper, 0.1, 0.09, 0.1, 0, 0.64, 0, skin);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), skin);
  head.position.set(0, 0.76, 0); upper.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), vest);
  helmet.position.set(0, 0.775, 0.005); upper.add(helmet);

  // 어깨 축 (상하 조준)
  const aim = new THREE.Group(); aim.position.set(0, 0.52, 0); upper.add(aim);
  const armGeo = (from, to) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, a.distanceTo(b)), uniform);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
    aim.add(m);
  };
  armGeo([0.24, 0, 0], [0.14, -0.1, -0.3]);
  armGeo([-0.24, 0, 0], [0.08, -0.08, -0.5]);
  const gunSlot = new THREE.Group(); gunSlot.position.set(0.12, -0.03, -0.38); aim.add(gunSlot);

  root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return { root, legs, upper, aim, gunSlot, mats: { uniform, vest } };
}
