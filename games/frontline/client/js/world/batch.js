// 구조물 합치기: 그리기 호출을 줄이려고 (재질 × 그림자 설정 × 공간 칸) 별로 지오메트리를 합쳐 한 메쉬로 만든다
//   충돌·총알은 layout.colliders 만 쓰므로 여기(눈에 보이는 모양)와 무관하다. 칸 단위로 합쳐서 칸 단위 프러스텀 컬링이 유지된다
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// MERGE_CELL 보다 긴 물체(외곽 벽 등)는 합치면 컬링 범위만 넓어지므로 따로 둔다
export const MERGE_CELL = 40;

// mapGroup 에 메쉬를 채운다. emit 으로 모양을 모으고 flush 로 합친다. stats = world.js 의 mapStats
export function createBatch(mapGroup, mapStats) {
  const groups = new Map(); // key → { mat, cast, recv, geoms }
  // 모양(위치까지 구워 넣은 지오메트리)을 내놓는다. big 이면 합치지 않고 바로 메쉬로
  const emit = (geo, mat, x, z, cast, recv, big) => {
    mapStats.sources++;
    if (big) {
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = cast; mesh.receiveShadow = recv; mesh.userData.cs = cast;
      mapGroup.add(mesh); mapStats.meshes++; mapStats.unmerged++;
      return mesh;
    }
    const key = Math.floor(x / MERGE_CELL) + ',' + Math.floor(z / MERGE_CELL) + '|' + mat.uuid + '|' + cast + recv;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { mat, cast, recv, geoms: [] });
    g.geoms.push(geo);
  };
  function flush() {
    for (const g of groups.values()) {
      let merged = g.geoms[0];
      if (g.geoms.length > 1) {
        const mixed = g.geoms.some(x => x.index) && g.geoms.some(x => !x.index); // 인덱스 유무가 섞이면 합칠 수 없다
        const list = mixed ? g.geoms.map(x => x.index ? x.toNonIndexed() : x) : g.geoms;
        merged = mergeGeometries(list, false);
        if (merged) { for (const x of g.geoms) x.dispose(); if (mixed) for (const x of list) x.dispose(); }
      }
      if (merged) {
        const mesh = new THREE.Mesh(merged, g.mat); mesh.castShadow = g.cast; mesh.receiveShadow = g.recv; mesh.userData.cs = g.cast;
        mapGroup.add(mesh); mapStats.meshes++; mapStats.merged += g.geoms.length;
      } else { // 속성이 맞지 않아 합치지 못하면 하나씩 (일어나지 않아야 한다)
        for (const x of g.geoms) { const mesh = new THREE.Mesh(x, g.mat); mesh.castShadow = g.cast; mesh.receiveShadow = g.recv; mesh.userData.cs = g.cast; mapGroup.add(mesh); mapStats.meshes++; mapStats.unmerged++; }
      }
    }
  }
  return { emit, flush };
}
