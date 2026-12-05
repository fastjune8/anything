// 먼 산 두 줄 (장면 장식, 충돌 없음). 색은 분위기가 정한다
import * as THREE from 'three';
import { rng } from './proctex.js';

export function createHills(scene) {
  // ── 먼 산 ──  (가까운 줄 26개 + 더 멀고 크고 옅은 줄 14개: 안개 속에서 겹겹이 깊이가 생긴다)
  const r = rng(99);
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x4d5a45, roughness: 1, flatShading: true });
  const hillFarMat = new THREE.MeshStandardMaterial({ color: 0x4d5a45, roughness: 1, flatShading: true });
  const hills = [];
  for (let i = 0; i < 40; i++) {
    const far = i >= 26, a = far ? ((i - 26) / 14) * Math.PI * 2 + r() * 0.3 : (i / 26) * Math.PI * 2 + r() * 0.2;
    const dist = far ? 480 + r() * 90 : 330 + r() * 120, h = far ? 45 + r() * 45 : 22 + r() * 40;
    const hill = new THREE.Mesh(new THREE.ConeGeometry((far ? 150 : 100) + r() * 90, h, 9, 2), far ? hillFarMat : hillMat);
    const pos = hill.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) pos.setXYZ(k, pos.getX(k) + (r() - 0.5) * 22, pos.getY(k) + (r() - 0.5) * 6, pos.getZ(k) + (r() - 0.5) * 22);
    hill.geometry.computeVertexNormals();
    hill.position.set(Math.cos(a) * dist, h / 2 - 3, Math.sin(a) * dist);
    scene.add(hill); hills.push(hill);
  }
  return { hills, hillMat, hillFarMat };
}
