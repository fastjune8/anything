// 그림자 대상 줄이기: 그림자가 화면에 보일 수 없는 물체는 이번 프레임 그림자 맵에서 뺀다
import * as THREE from 'three';

// sunDir = 해 방향(world.js 가 고친다), mapGroup = 맵 메쉬 묶음, api = () => 월드 api (켜고 끄기·통계)
export function createShadowCull(sunDir, mapGroup, api) {
  // ── 그림자 대상 줄이기 ──
  // 그림자 맵은 카메라 뒤·옆에 있는 물체까지 매번 다시 그린다. 그런데 어떤 물체의 그림자가 화면에 보이려면
  // 그 물체를 해의 반대 방향으로 바닥까지 늘린 모양(그림자 기둥)이 카메라 시야에 걸려야 한다. 안 걸리면 이번 프레임
  // 그림자 맵에서 뺀다 (castShadow=false). 매 프레임 다시 계산하므로 캐릭터·카메라가 움직여도 그림자는 그대로 따라온다.
  // shadowMap.autoUpdate 나 그림자 카메라·해상도는 건드리지 않는다. api.shadowCull=false 로 끄면 예전과 같다.
  let shadowFloor = 0; // 그림자를 받을 수 있는 가장 낮은 면 (맵을 올릴 때 정한다)
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _bx = new THREE.Box3(), _bx2 = new THREE.Box3(), _sv = new THREE.Vector3();
  let cullOn = true;
  const SHADOW_MARGIN = 2; // m, 부드러운 그림자 가장자리와 부동소수 오차 여유
  function casts(box) {
    if (!cullOn) return true;
    const t = Math.max(0, box.max.y - shadowFloor) / Math.max(sunDir.y, 0.05); // 해 반대 방향으로 바닥에 닿기까지의 길이
    _bx.copy(box).expandByScalar(SHADOW_MARGIN);
    _bx2.copy(_bx).translate(_sv.copy(sunDir).multiplyScalar(-t));
    return _fr.intersectsBox(_bx.union(_bx2));
  }
  // 렌더 직전에 호출. bodies(casts) 는 움직이는 물체(캐릭터)가 자기 박스로 casts 를 불러 판정하는 콜백
  function beginShadowCull(cam, bodies) {
    cullOn = api().shadowCull;
    cam.updateMatrixWorld();
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    let on = 0, total = 0;
    for (const m of mapGroup.children) {
      if (!m.userData.cs) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const c = casts(m.geometry.boundingBox);
      if (m.castShadow !== c) m.castShadow = c;
      total++; if (c) on++;
    }
    api().shadowStats.staticTotal = total; api().shadowStats.staticOn = on;
    if (bodies) bodies(casts);
  }

  return { beginShadowCull, setFloor: y => { shadowFloor = y; } };
}
