// 지면: 큰 평면 하나와 꼭짓점 색 (재질은 world.js 가 분위기에 맞춰 입힌다)
import * as THREE from 'three';

export function createGround(scene) {
  // ── 지면 ──
  // 64×64 칸으로 나눠 꼭짓점 색에 큰 규모의 밝기·색 변화를 싣는다 (같은 텍스처가 14m 마다 반복돼 보이는 것을 가린다) → paintGround
  const GSEG = 64;
  const groundGeo = new THREE.PlaneGeometry(600, 600, GSEG, GSEG);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((GSEG + 1) * (GSEG + 1) * 3).fill(1), 3));
  const ground = new THREE.Mesh(groundGeo);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 지면 꼭짓점 색: ① 아주 큰 얼룩(밝기·따뜻함이 수십 m 마다 조금씩 달라진다) ② 플레이 공간 바깥은 어둡고 채도를 뺀다 (싸우는 곳과 배경을 가른다)
  // half = 플레이 공간 반지름(외곽 벽 안쪽 면). 값은 1 주변이라 재질 색을 거의 안 바꾼다
  const _gc = new THREE.Color();
  function paintGround(half) {
    const pos = groundGeo.attributes.position, col = groundGeo.attributes.color;
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = -pos.getY(k);
      const n1 = 0.5 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.037 + 0.4) + 0.3 * Math.sin(x * 0.11 + z * 0.09 + 2) + 0.2 * Math.sin(z * 0.17 - x * 0.05);
      const n2 = Math.sin(x * 0.027 - 0.8) * Math.sin(z * 0.031 + 1.9);
      let rr = 1 + 0.07 * n1 + 0.04 * n2, gg = 1 + 0.07 * n1 - 0.01 * n2, bb = 1 + 0.07 * n1 - 0.05 * n2;
      const out = sm(0, 16, Math.max(Math.abs(x), Math.abs(z)) - half); // 0 = 안, 1 = 바깥
      const lum = (rr + gg + bb) / 3, desat = 0.45 * out, dark = 1 - 0.18 * out;
      rr = (rr + (lum - rr) * desat) * dark; gg = (gg + (lum - gg) * desat) * dark; bb = (bb + (lum - bb) * desat) * dark;
      _gc.setRGB(rr, gg, bb); col.setXYZ(k, _gc.r, _gc.g, _gc.b);
    }
    col.needsUpdate = true;
  }

  return { ground, paintGround };
}
