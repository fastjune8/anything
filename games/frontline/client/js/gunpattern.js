// 영웅·전설 스킨의 무늬 (content/shop.json 의 pattern). 총 모델에 무늬용 좌표(UV)가 없어 셰이더가 총 좌표에서 바로 그린다.
//   색 칸마다 진하기가 다르다 (주 색에 가장 진하게). 전설은 시간에 따라 흐른다. 판정·성능 수치와는 상관없다
//   무늬 종류를 늘리면: TYPES 에 번호를 더하고 셰이더에 갈래를 하나 더, shared/shop.js 의 PATTERNS 에도 이름을 더한다
import * as THREE from 'three';

const TYPES = { petals: 1, grid: 2, shards: 3, waves: 4, magma: 5, aurora: 6, royal: 7 };
const WEIGHT = { body: 1, body2: 0.75 };                     // 색 칸별 진하기 (없는 칸 = 무늬 없음. 어두운 부품은 비워 둬야 어수선하지 않다)
const WEIGHT_PLAIN = { metal: 1, dark: 0.7 };                // 주 색 칸이 없는 총(코드로 만든 쿠나이): 금속 날 + 어두운 손잡이
const WEIGHT_BY = { aurora: { body: 1, body2: 0.9, dark: 0.45 } }; // 무늬별로 다르게 칠할 때
const time = { value: 0 };
const tick = t => { time.value = (t / 1000) % 3600; requestAnimationFrame(tick); };
requestAnimationFrame(tick);

const GLSL = /* glsl */`
  uniform int uSkType; uniform float uSkK; uniform vec3 uSkA; uniform vec3 uSkB; uniform float uSkTime;
  varying vec3 vSkPos;
  float skHash(vec3 p) { p = fract(p * 0.3183099 + 0.17); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  vec3 skHash3(vec3 p) { return vec3(skHash(p), skHash(p + 11.3), skHash(p + 27.9)); }
  float skNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(skHash(i), skHash(i + vec3(1,0,0)), f.x), mix(skHash(i + vec3(0,1,0)), skHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(skHash(i + vec3(0,0,1)), skHash(i + vec3(1,0,1)), f.x), mix(skHash(i + vec3(0,1,1)), skHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // 세포 무늬: x = 가장 가까운 점과의 거리, y = 두 번째와의 차 (0 = 경계), z = 세포 번호
  vec3 skCells(vec3 p) {
    vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0, id = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 o = vec3(x, y, z); float d = length(o + skHash3(i + o) - f);
      if (d < a) { b = a; a = d; id = skHash(i + o + 5.1); } else if (d < b) b = d;
    }
    return vec3(a, b - a, id);
  }
  float skLine(float d, float w) { float aa = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - aa, w + aa, d); }
  // 벚꽃 한 송이: 끝이 살짝 파인 다섯 잎. 칸마다 자리·크기·각도가 다르다. 반환 x = 꽃잎, y = 가운데로 갈수록 1, z = 꽃술
  vec3 skFlower(vec2 uv, float size, float keep) {
    vec2 c = floor(uv / size), f = uv / size - c; vec3 h = skHash3(vec3(c, size * 91.0));
    if (h.z > keep) return vec3(0.0);
    vec2 q = f - (0.36 + 0.28 * h.xy); float r = length(q), a = atan(q.y, q.x) + h.x * 6.28;
    float s = mod(a, 1.25664) - 0.62832;                       // 꽃잎 한 장 안의 각도
    float R = 0.33 * (0.7 + 0.3 * h.y);
    float edge = R * (0.3 + 0.7 * pow(max(0.0, cos(s * 2.45)), 0.3)) - R * 0.2 * (1.0 - smoothstep(0.0, 0.2, abs(s)));
    float aa = fwidth(r) + 1e-4;
    return vec3(1.0 - smoothstep(edge - aa, edge + aa, r), 1.0 - smoothstep(0.05 * R, 0.75 * R, r), 1.0 - smoothstep(0.045, 0.045 + aa, r));
  }
  float skMetal = 0.0;   // 1 이면 그 자리는 금속으로 빛을 받는다
  void skPaint(inout vec3 col, out vec3 glow) {
    glow = vec3(0.0);
    vec3 p = vSkPos, n = abs(normalize(cross(dFdx(p), dFdy(p))));
    vec2 uv = n.x > n.y && n.x > n.z ? p.zy : n.y > n.z ? p.zx : p.xy;   // 면이 향한 쪽에서 눌러 찍은 좌표 (m)
    float k = uSkK, t = uSkTime;
    if (uSkType == 1) {          // 벚꽃: 옅은 가지에 드문드문 핀 흰 꽃 + 떨어지는 꽃잎 몇 장 (빛나지 않는다)
      float branch = skLine(abs(uv.y - 0.014 * sin(uv.x * 23.0) - 0.004 * sin(uv.x * 67.0) + 0.012), 0.0011);
      col = mix(col, vec3(0.17, 0.085, 0.075), branch * 0.65 * k);
      vec2 pq = uv / 0.034; vec3 ph = skHash3(vec3(floor(pq), 6.0));
      vec2 d = fract(pq) - (0.3 + 0.4 * ph.xy); float ang = ph.z * 20.0;
      d = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d;
      col = mix(col, uSkA, skLine(length(d * vec2(1.0, 1.9)), 0.15) * step(0.86, ph.z) * 0.85 * k);
      vec3 big = skFlower(uv, 0.068, 0.55), small = skFlower(uv + 0.029, 0.043, 0.22);
      vec3 w = big.x > 0.0 ? big : small;
      vec3 petal = mix(uSkA, mix(uSkA, uSkB, 0.6), w.y);       // 바깥은 희고 안쪽은 분홍
      col = mix(col, petal, w.x * k);
      col = mix(col, uSkB * 0.7, w.z * w.x * k);
    } else if (uSkType == 2) {   // 네온 그리드: 성긴 가는 격자 위로 빛줄기가 지나간다
      vec2 g = abs(fract(uv / 0.062 + 0.5) - 0.5);
      float line = skLine(min(g.x, g.y), 0.009);
      float sweep = pow(0.5 + 0.5 * sin((p.z * 3.0 + t * 0.9) * 3.14159), 14.0);
      col = mix(col, uSkA * 0.5, line * 0.55 * k);
      glow = uSkA * line * (0.12 + 1.1 * sweep) * k;
    } else if (uSkType == 3) {   // 흑요석: 큼직하게 깨진 면 + 드물게 빛이 새는 틈
      vec3 c = skCells(p * 15.0);
      float edge = skLine(c.y, 0.013);
      float vein = smoothstep(0.55, 0.72, skNoise(p * 11.0 + 4.0));
      col *= 1.0 + (c.z - 0.5) * 0.65 * k;
      col = mix(col, uSkB, edge * 0.45 * k);
      col = mix(col, uSkA, edge * vein * k);
      glow = uSkA * edge * vein * (0.45 + 0.25 * sin(t * 1.2 + c.z * 20.0)) * k;
    } else if (uSkType == 4) {   // 심해: 아래로 깊어지는 색 + 느리게 흐르는 가는 물결 몇 줄
      float wob = skNoise(vec3(uv * 17.0, t * 0.18));
      float y = uv.y * 27.0 + sin(uv.x * 27.0 + t * 0.6) * 0.45 + wob * 0.8;
      float crest = skLine(abs(fract(y) - 0.5), 0.022);
      float shimmer = smoothstep(0.3, 0.75, skNoise(vec3(uv.x * 12.0 - t * 0.25, uv.y * 12.0, 9.0)));
      col = mix(col, uSkA * 0.3, smoothstep(0.35, 0.9, skNoise(vec3(uv * 12.0, 2.0))) * 0.35 * k);
      col = mix(col, uSkA * 0.75, crest * (0.25 + 0.6 * shimmer) * k);
      glow = mix(uSkA, uSkB, shimmer) * crest * shimmer * 0.3 * k;
    } else if (uSkType == 5) {   // 용암: 식은 검은 껍질, 몇 군데 갈라진 틈에만 쇳물
      vec3 q = p * 13.0 + vec3(skNoise(p * 30.0), skNoise(p * 30.0 + 7.0), t * 0.04) * 0.7;
      vec3 c = skCells(q);
      float area = smoothstep(0.42, 0.66, skNoise(p * 12.0 + 2.0));
      float crack = (1.0 - smoothstep(0.008, 0.055, c.y)) * area, halo = (1.0 - smoothstep(0.02, 0.2, c.y)) * area;
      float flow = skNoise(vec3(p.z * 14.0 + t * 0.55, p.y * 14.0, p.x * 14.0));
      vec3 hot = mix(uSkA, uSkB, smoothstep(0.5, 0.85, flow));
      col *= 1.0 - 0.35 * k * skNoise(p * 130.0);
      col = mix(col, uSkA * 0.22, halo * 0.45 * k);
      col = mix(col, hot * 0.6, crack * k);
      glow = hot * crack * (0.3 + 0.9 * flow * flow) * k;
    } else if (uSkType == 6) {   // 오로라: 천천히 흐르는 빛의 장막 + 별
      float s = p.z * 11.0 + skNoise(vec3(p.z * 9.0, p.y * 14.0, t * 0.18)) * 3.2;
      float band = pow(0.5 + 0.5 * sin(s * 2.2 - t * 0.7), 3.0), band2 = pow(0.5 + 0.5 * sin(s * 1.3 + p.y * 55.0 + t * 0.45), 4.0);
      vec3 sky = mix(uSkA, uSkB, 0.5 + 0.5 * sin(s + t * 0.3));
      col = mix(col, sky, clamp(band + band2 * 0.7, 0.0, 1.0) * k * 0.85);
      vec2 st = uv * 120.0; vec3 sh = skHash3(vec3(floor(st), 4.0));
      float star = skLine(length(fract(st) - (0.25 + 0.5 * sh.xy)), 0.13) * step(0.9, sh.z) * (0.5 + 0.5 * sin(t * 3.0 + sh.x * 40.0));
      col = mix(col, vec3(1.0), star * k);
      glow = (sky * (band * 0.55 + band2 * 0.35) + vec3(1.4) * star) * k;
    } else if (uSkType == 7) {   // 왕관(백금): 상아색 몸통 + 통째로 금인 손잡이 부품 + 길게 뻗은 금줄. 보석·반복 문양은 없다
      float second = step(k, 0.9);                              // 보조 색 칸(손잡이 등)은 통째로 금
      float line = skLine(abs(fract(uv.y / 0.075 + 0.5) - 0.5), 0.016) + skLine(abs(fract(uv.y / 0.075 + 0.57) - 0.5), 0.006);
      float gold = max(second, clamp(line, 0.0, 1.0));
      float sheen = pow(max(0.0, sin(p.z * 7.0 + p.y * 5.0 - t * 1.1)), 40.0);   // 가끔 훑고 지나가는 광택
      col = mix(col, uSkA, gold);
      skMetal = gold;
      glow = uSkA * gold * sheen * 0.3;
    }
  }`;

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
  m.customProgramCacheKey = () => `${base}|skin-pattern-3`;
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
