// 영웅·전설 스킨의 무늬 (content/shop.json 의 pattern). 총 모델에 무늬용 좌표(UV)가 없어 셰이더가 총 좌표에서 바로 그린다.
//   색 칸마다 진하기가 다르다 (주 색에 가장 진하게). 전설은 시간에 따라 흐른다. 판정·성능 수치와는 상관없다
//   무늬 종류를 늘리면: TYPES 에 번호를 더하고 셰이더에 갈래를 하나 더, shared/shop.js 의 PATTERNS 에도 이름을 더한다
import * as THREE from 'three';

const TYPES = { petals: 1, grid: 2, shards: 3, waves: 4, magma: 5, aurora: 6, royal: 7 };
const WEIGHT = { body: 1, body2: 0.9, dark: 0.45 };          // 색 칸별 진하기 (없는 칸 = 무늬 없음)
const WEIGHT_PLAIN = { metal: 1, dark: 0.45 };               // 주 색 칸이 없는 총(코드로 만든 쿠나이): 금속이 몸통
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
  // 벚꽃 한 송이: 칸마다 자리·크기·각도가 다른 다섯 잎. 반환 x = 꽃잎, y = 꽃술
  vec2 skFlower(vec2 uv, float size, float keep) {
    vec2 c = floor(uv / size), f = uv / size - c; vec3 h = skHash3(vec3(c, size * 91.0));
    if (h.z > keep) return vec2(0.0);
    vec2 q = f - (0.3 + 0.4 * h.xy); float r = length(q), a = atan(q.y, q.x) + h.x * 6.28;
    float petal = 0.30 * (0.62 + 0.38 * pow(abs(cos(a * 2.5)), 0.45)) * (0.65 + 0.35 * h.y);
    float aa = fwidth(r) + 1e-4;
    return vec2(1.0 - smoothstep(petal - aa, petal + aa, r), 1.0 - smoothstep(0.065, 0.065 + aa, r));
  }
  void skPaint(inout vec3 col, out vec3 glow) {
    glow = vec3(0.0);
    vec3 p = vSkPos, n = abs(normalize(cross(dFdx(p), dFdy(p))));
    vec2 uv = n.x > n.y && n.x > n.z ? p.zy : n.y > n.z ? p.zx : p.xy;   // 면이 향한 쪽에서 눌러 찍은 좌표 (m)
    float k = uSkK, t = uSkTime;
    if (uSkType == 1) {          // 벚꽃: 가지 + 큰 꽃 + 작은 꽃 + 흩날리는 잎
      float branch = skLine(abs(uv.y - 0.012 * sin(uv.x * 34.0) - 0.006 * sin(uv.x * 91.0) + 0.02), 0.0017)
                   + skLine(abs(uv.y + 0.4 * abs(fract(uv.x * 9.0) - 0.5) - 0.055), 0.0009) * step(0.5, skNoise(vec3(uv.x * 30.0, 2.0, 2.0)));
      col = mix(col, vec3(0.07, 0.025, 0.03), clamp(branch, 0.0, 1.0) * k);
      vec2 big = skFlower(uv, 0.074, 0.78), small = skFlower(uv + 0.031, 0.039, 0.4);
      vec3 l = skCells(vec3(uv.x * 80.0, uv.y * 135.0, 3.0));
      col = mix(col, uSkA, skLine(l.x, 0.19) * step(0.76, l.z) * k);
      col = mix(col, uSkA, max(big.x, small.x) * k);
      col = mix(col, uSkB, max(big.y, small.y) * k);
      glow = (uSkA * max(big.x, small.x) * 0.1 + uSkB * max(big.y, small.y) * 0.35) * k;
    } else if (uSkType == 2) {   // 네온 그리드: 빛나는 격자 + 지나가는 빛줄기
      vec2 g = abs(fract(uv / 0.036 + 0.5) - 0.5);
      float line = skLine(min(g.x, g.y), 0.018);
      float node = skLine(length(g), 0.075);
      float sweep = pow(0.5 + 0.5 * sin((p.z * 5.0 + t * 1.4) * 3.14159), 10.0);
      col = mix(col, uSkA * 0.55, max(line, node) * k);
      glow = (uSkA * line * (0.18 + 1.5 * sweep) + uSkB * node * (0.35 + 1.4 * sweep) + uSkA * 0.07 * sweep) * k;
    } else if (uSkType == 3) {   // 흑요석: 깨진 면마다 밝기가 다르고 몇몇 틈에서만 빛이 샌다
      vec3 c = skCells(p * 27.0);
      float edge = skLine(c.y, 0.022);
      float vein = smoothstep(0.48, 0.68, skNoise(p * 16.0 + 4.0));
      col *= 1.0 + (c.z - 0.5) * 1.1 * k;
      col = mix(col, uSkB, step(0.8, c.z) * 0.45 * k);
      col = mix(col, uSkA, edge * (0.18 + 0.82 * vein) * k);
      glow = uSkA * edge * vein * (0.55 + 0.45 * sin(t * 1.4 + c.z * 20.0)) * k;
    } else if (uSkType == 4) {   // 심해: 겹겹의 물결 + 떠오르는 거품
      float wob = skNoise(vec3(uv * 38.0, t * 0.25));
      float y = uv.y * 46.0 + sin(uv.x * 58.0 + t * 0.9) * 0.55 + wob * 1.3;
      float crest = skLine(abs(fract(y) - 0.5), 0.045), deep = smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(y * 3.14159 * 0.5));
      float shimmer = 0.35 + 0.65 * smoothstep(0.35, 0.7, skNoise(vec3(uv.x * 22.0 - t * 0.35, uv.y * 22.0, 9.0)));
      vec2 b = vec2(uv.x * 42.0, (uv.y - t * 0.012) * 42.0); vec3 bh = skHash3(vec3(floor(b), 8.0));
      float r = length(fract(b) - (0.3 + 0.4 * bh.xy)), ring = skLine(abs(r - 0.15 - 0.06 * bh.z), 0.025) * step(0.74, bh.z);
      col = mix(col, uSkA * 0.22, deep * 0.6 * k);
      col = mix(col, uSkA, (crest * shimmer * 0.85 + ring) * k);
      glow = (uSkA * crest * shimmer * 0.35 + uSkB * ring * 0.8) * k;
    } else if (uSkType == 5) {   // 용암: 식은 검은 껍질 사이의 가는 균열로 흐르는 쇳물
      vec3 q = p * 21.0 + vec3(skNoise(p * 48.0), skNoise(p * 48.0 + 7.0), t * 0.07) * 0.85;
      vec3 c = skCells(q);
      float crack = 1.0 - smoothstep(0.012, 0.085, c.y), halo = 1.0 - smoothstep(0.03, 0.3, c.y);
      float flow = skNoise(vec3(p.z * 20.0 + t * 0.8, p.y * 20.0, p.x * 20.0));
      vec3 hot = mix(uSkA, uSkB, smoothstep(0.45, 0.85, flow));
      col *= 1.0 - 0.5 * k * skNoise(p * 220.0);
      col = mix(col, uSkA * 0.3, halo * 0.55 * k);
      col = mix(col, hot * 0.6, crack * k);
      glow = (hot * crack * (0.25 + 1.5 * flow * flow) + uSkA * halo * 0.04) * k;
    } else if (uSkType == 6) {   // 오로라: 천천히 흐르는 빛의 장막 + 별
      float s = p.z * 11.0 + skNoise(vec3(p.z * 9.0, p.y * 14.0, t * 0.18)) * 3.2;
      float band = pow(0.5 + 0.5 * sin(s * 2.2 - t * 0.7), 3.0), band2 = pow(0.5 + 0.5 * sin(s * 1.3 + p.y * 55.0 + t * 0.45), 4.0);
      vec3 sky = mix(uSkA, uSkB, 0.5 + 0.5 * sin(s + t * 0.3));
      col = mix(col, sky, clamp(band + band2 * 0.7, 0.0, 1.0) * k * 0.85);
      vec2 st = uv * 120.0; vec3 sh = skHash3(vec3(floor(st), 4.0));
      float star = skLine(length(fract(st) - (0.25 + 0.5 * sh.xy)), 0.13) * step(0.9, sh.z) * (0.5 + 0.5 * sin(t * 3.0 + sh.x * 40.0));
      col = mix(col, vec3(1.0), star * k);
      glow = (sky * (band * 0.55 + band2 * 0.35) + vec3(1.4) * star) * k;
    } else if (uSkType == 7) {   // 왕관: 금실 마름모 + 교차점의 보석 + 금테 + 반짝임
      vec2 d = vec2(uv.x + uv.y, uv.x - uv.y) / 0.056;
      vec2 g = abs(fract(d) - 0.5);                       // 0.5 = 금실 위
      float wire = skLine(0.5 - max(g.x, g.y), 0.025);
      vec2 j = 0.5 - g;                                   // 교차점까지
      float gem = skLine(j.x + j.y, 0.13), core = skLine(j.x + j.y, 0.07);
      float crown = skLine(abs(length(g) - 0.15), 0.014) + skLine(length(g), 0.045);
      float glint = pow(max(0.0, sin((p.z + p.y) * 22.0 - t * 2.2)), 24.0);
      col = mix(col, uSkA, clamp(wire + crown * 0.8 + gem, 0.0, 1.0) * k);
      col = mix(col, uSkB, core * k);
      glow = (uSkA * (wire + crown) * (0.12 + 1.6 * glint) + uSkB * core * (0.9 + 0.4 * sin(t * 2.0))) * k;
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
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += skGlow;');
  };
  m.customProgramCacheKey = () => `${base}|skin-pattern-1`;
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
  const weights = meshes.some(o => [].concat(o.material).some(m => m.userData.slot === 'body')) ? WEIGHT : WEIGHT_PLAIN;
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
