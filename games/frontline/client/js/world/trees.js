// 나무: 줄기와 잎 덩어리 다섯 개. 모양은 emit 으로 넘겨 다른 구조물과 함께 합친다
import * as THREE from 'three';

// r = 맵 하나에서 쓰는 난수 (world.js 가 만든다)
export function addTrees(trees, emit, r, trunkMat, leafMats) {
  for (const t of trees) {
    const s = t.s;
    const trunk = new THREE.CylinderGeometry(0.16 * s, 0.26 * s, 5 * s, 7);
    trunk.translate(t.x, 2.5 * s, t.z);
    emit(trunk, trunkMat, t.x, t.z, true, false, false);
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.IcosahedronGeometry((1.3 + r() * 0.9) * s, 1);
      const pos = leaf.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const j = 1 + (Math.sin(pos.getX(k) * 12.9 + pos.getY(k) * 78.2 + pos.getZ(k) * 37.7) * 0.5) * 0.3;
        pos.setXYZ(k, pos.getX(k) * j, pos.getY(k) * j * 0.85, pos.getZ(k) * j);
      }
      leaf.computeVertexNormals();
      leaf.translate(t.x + (r() - 0.5) * 2.2 * s, (4.2 + r() * 2.4) * s, t.z + (r() - 0.5) * 2.2 * s);
      emit(leaf, leafMats[i % leafMats.length], t.x, t.z, true, false, false);
    }
  }
}
