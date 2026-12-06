// 영웅·전설 스킨의 무늬 (content/shop.json 의 pattern). 총 모델에 무늬용 좌표(UV)가 없어 셰이더가 총 좌표에서 바로 그린다.
//   색 칸마다 진하기가 다르다 (주 색에 가장 진하게). 전설은 시간에 따라 흐른다. 판정·성능 수치와는 상관없다
//   무늬 모양(셰이더)은 gunpattern/ 에 있다. 여기는 총의 재질에 끼워 넣고 색 칸별 진하기를 정한다
import * as THREE from 'three';
import { TYPES, GLSL } from './gunpattern/shader.js';

const WEIGHT = { body: 1, body2: 0.75 };                     // 색 칸별 진하기 (없는 칸 = 무늬 없음. 어두운 부품은 비워 둬야 어수선하지 않다)
const WEIGHT_PLAIN = { metal: 1, dark: 0.7 };                // 주 색 칸이 없는 총(코드로 만든 쿠나이): 금속 날 + 어두운 손잡이
const WEIGHT_BY = { aurora: { body: 1, body2: 0.9, dark: 0.45 }, galaxy: { body: 1, body2: 0.9, dark: 0.45 }, polar: { body: 1, body2: 0.95 }, expedition: { body: 1, body2: 0.72, dark: 0.5, metal: 0.3 }, banana: { body: 1, body2: 0.85, dark: 0.55, metal: 0.3 } }; // 무늬별로 다르게 칠할 때
const time = { value: 0 };
const tick = t => { time.value = (t / 1000) % 3600; requestAnimationFrame(tick); };
requestAnimationFrame(tick);

const applied = new WeakMap(); // 재질 → 무늬 값(uniform)

function install(m) {
  const u = { uSkType: { value: 0 }, uSkK: { value: 0 }, uSkA: { value: new THREE.Color() }, uSkB: { value: new THREE.Color() }, uSkTime: time };
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), base = Object.hasOwn(m, 'customProgramCacheKey') ? key() : '';
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSkinPos; varying vec3 vSkPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkPos = aSkinPos;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 skGlow; skPaint(diffuseColor.rgb, skGlow);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.92, skMetal); roughnessFactor = mix(roughnessFactor, 0.3, skMetal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += skGlow;');
  };
  m.customProgramCacheKey = () => `${base}|skin-pattern-6`;
  m.needsUpdate = true;
  applied.set(m, u);
  return u;
}

// 무늬 좌표: 총(userData.gunRoot) 기준의 자리를 정점 속성으로 담는다 — 부품이 움직여도 무늬가 따라간다
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
function bake(mesh) {
  const g = mesh.geometry;
  if (g.attributes.aSkinPos) return;
  let root = mesh; while (root.parent && !root.userData.gunRoot) root = root.parent;
  root.updateWorldMatrix(true, false); mesh.updateWorldMatrix(true, false);
  _m.multiplyMatrices(_inv.copy(root.matrixWorld).invert(), mesh.matrixWorld);
  const pos = g.attributes.position, out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) _v.fromBufferAttribute(pos, i).applyMatrix4(_m).toArray(out, i * 3);
  g.setAttribute('aSkinPos', new THREE.BufferAttribute(out, 3));
}

// root 아래의 총에 무늬를 입힌다 (pattern 이 없으면 지운다). 색 칸 이름은 applySkin 이 적어 둔 userData.slot
export function applyPattern(root, pattern) {
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const weights = meshes.some(o => [].concat(o.material).some(m => m.userData.slot === 'body')) ? WEIGHT_BY[pattern?.type] || WEIGHT : WEIGHT_PLAIN;
  for (const mesh of meshes) {
    for (const m of [].concat(mesh.material)) {
      const k = pattern && m.isMeshStandardMaterial ? weights[m.userData.slot] || 0 : 0;
      let u = applied.get(m);
      if (!k) { if (u) u.uSkType.value = 0; continue; }
      bake(mesh);
      u = u || install(m);
      u.uSkType.value = TYPES[pattern.type]; u.uSkK.value = k;
      u.uSkA.value.set(pattern.color); u.uSkB.value.set(pattern.color2);
    }
  }
}
