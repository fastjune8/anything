// 영웅·전설 스킨의 무늬 (content/shop.json 의 pattern). 총 모델에 무늬용 좌표(UV)가 없어 셰이더가 총 좌표에서 바로 그린다.
//   색 칸마다 진하기가 다르다 (주 색에 가장 진하게). 전설은 시간에 따라 흐른다. 판정·성능 수치와는 상관없다
//   무늬 종류를 늘리면: TYPES 에 번호를 더하고 셰이더에 갈래를 하나 더, shared/shop.js 의 PATTERNS 에도 이름을 더한다
import * as THREE from 'three';

const TYPES = { petals: 1, grid: 2, shards: 3, waves: 4, magma: 5, aurora: 6, royal: 7, frost: 8, embers: 9, nightbloom: 10, polar: 11, circuit: 12, ink: 13, galaxy: 14, expedition: 15 };
const WEIGHT = { body: 1, body2: 0.75 };                     // 색 칸별 진하기 (없는 칸 = 무늬 없음. 어두운 부품은 비워 둬야 어수선하지 않다)
const WEIGHT_PLAIN = { metal: 1, dark: 0.7 };                // 주 색 칸이 없는 총(코드로 만든 쿠나이): 금속 날 + 어두운 손잡이
const WEIGHT_BY = { aurora: { body: 1, body2: 0.9, dark: 0.45 }, galaxy: { body: 1, body2: 0.9, dark: 0.45 }, polar: { body: 1, body2: 0.95 }, expedition: { body: 1, body2: 0.72, dark: 0.5, metal: 0.3 } }; // 무늬별로 다르게 칠할 때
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
    } else if (uSkType == 8) {   // 서리: 아래에서 번져 오르는 성에 + 여섯 갈래 눈 결정 + 반짝임
      float grain = skNoise(p * 160.0);
      float rime = smoothstep(0.48, 0.74, skNoise(p * 17.0 + 3.0) * 0.75 + grain * 0.25);
      vec3 c = skCells(p * 38.0);
      col = mix(col, uSkB, rime * 0.55 * k);
      col = mix(col, uSkA, skLine(c.y, 0.035) * rime * 0.8 * k);
      vec2 cell = floor(uv / 0.052), f = fract(uv / 0.052); vec3 h = skHash3(vec3(cell, 8.0));
      vec2 q = f - (0.38 + 0.24 * h.xy); float r = length(q), a = atan(q.y, q.x) + h.z * 6.28;
      float s = abs(mod(a, 1.0472) - 0.5236);
      vec2 arm = r * vec2(cos(s), sin(s));                      // 한 갈래를 여섯 번 접어 그린다
      float R = 0.22 + 0.16 * h.y;
      float flake = skLine(arm.y, 0.022) * step(arm.x, R);
      for (int i = 1; i <= 2; i++) { float at = R * 0.34 * float(i); float tw = arm.x - at; flake = max(flake, skLine(abs(arm.y - tw * 1.1), 0.017) * step(0.0, tw) * step(tw, R * 0.26)); }
      flake *= step(0.35, h.z);
      col = mix(col, vec3(1.0), flake * k);
      col = mix(col, uSkA, flake * 0.35 * k);
      vec3 sh = skHash3(floor(p * 210.0));
      float glint = step(0.975, sh.x) * pow(0.5 + 0.5 * sin(t * 2.4 + sh.y * 40.0), 8.0);
      glow = (uSkA * flake * 0.22 + vec3(0.9) * glint) * k;
    } else if (uSkType == 9) {   // 잔불: 타 들어가는 재의 가장자리(구불구불한 불선) + 위로 날리는 불티
      float field = skNoise(p * 19.0 + vec3(0.0, -t * 0.05, 0.0)) * 0.72 + skNoise(p * 55.0) * 0.28;
      float d = field - 0.56;
      float ash = smoothstep(0.0, 0.1, d);
      float rim = skLine(abs(d), 0.012), halo = 1.0 - smoothstep(0.0, 0.075, abs(d));
      float breathe = 0.65 + 0.35 * sin(t * 1.7 + skNoise(p * 24.0) * 14.0);
      col = mix(col, vec3(0.2, 0.17, 0.16) * (0.35 + 1.0 * skNoise(p * 140.0)), ash * 0.55 * k);
      col = mix(col, uSkA * 0.55, halo * 0.8 * k);
      col = mix(col, uSkB, rim * k);
      vec2 sq = vec2(uv.x * 74.0 + sin(uv.y * 60.0 + t) * 0.35, uv.y * 74.0 - t * 1.4); vec3 sh = skHash3(vec3(floor(sq), 9.0));
      float spark = skLine(length((fract(sq) - (0.3 + 0.4 * sh.xy)) * vec2(1.4, 0.75)), 0.13) * step(0.8, sh.z);
      col = mix(col, uSkB, spark * k);
      glow = (mix(uSkA, uSkB, rim) * (rim * 1.05 + halo * halo * 0.4) * breathe + uSkB * spark * 0.9) * k;
    } else if (uSkType == 10) {  // 밤벚꽃: 초승달이 뜬 밤하늘에 빛나는 꽃송이, 흩날려 떨어지는 꽃잎
      float mist = skNoise(vec3(uv * 14.0, 5.0));
      col = mix(col, uSkB * 0.22, smoothstep(0.35, 0.85, mist) * 0.6 * k);
      vec2 mc = vec2(mod(uv.x + 0.06, 0.27) - 0.135, uv.y - 0.012);
      float moon = skLine(length(mc), 0.025) * (1.0 - skLine(length(mc - vec2(0.012, 0.008)), 0.023));
      float ring = 1.0 - smoothstep(0.02, 0.05, length(mc));
      float branch = skLine(abs(uv.y + 0.012 - 0.017 * sin(uv.x * 19.0 + 1.0) - 0.006 * sin(uv.x * 57.0)), 0.0016);
      col = mix(col, vec3(0.02, 0.012, 0.025), branch * 0.9 * k);
      vec3 big = skFlower(uv + 0.011, 0.056, 0.5), small = skFlower(uv + 0.043, 0.034, 0.28);
      vec3 w = big.x > 0.0 ? big : small;
      col = mix(col, mix(uSkA, uSkB, w.y), w.x * k);
      col = mix(col, vec3(1.0, 0.9, 0.55), w.z * w.x * k);
      vec2 pq = vec2(uv.x * 40.0 + t * 0.45, uv.y * 40.0 + t * 0.8); vec3 ph = skHash3(vec3(floor(pq), 10.0));
      vec2 d = fract(pq) - (0.3 + 0.4 * ph.xy); float ang = ph.z * 30.0 + t * (ph.x - 0.5) * 3.0;
      d = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d;
      float petal = skLine(length(d * vec2(1.0, 1.9)), 0.15) * step(0.8, ph.z);
      col = mix(col, uSkA, petal * k);
      col = mix(col, vec3(1.0, 0.95, 0.75), moon * k);
      glow = (uSkA * (w.x * (0.16 + 0.22 * w.y) + petal * 0.35) + vec3(1.0, 0.88, 0.55) * (moon * 0.75 + ring * 0.07)) * k;
    } else if (uSkType == 11) {  // 극광: 물결치는 밑단에서 위로 솟는 빛줄기 + 별자리 + 은장식
      float hem = -0.034 + 0.017 * sin(p.z * 23.0 + t * 0.55) + 0.014 * (skNoise(vec3(p.z * 18.0, t * 0.22, 2.0)) - 0.5);
      float up = mod(uv.y - hem, 0.07);
      float ray = 0.3 + 0.7 * pow(skNoise(vec3(p.z * 105.0 + sin(t * 0.4) * 2.0, t * 0.35, 4.0)), 2.2) * 1.9;
      float curtain = exp(-up * 34.0) * smoothstep(0.0, 0.004, up) * ray;
      vec3 sky = mix(uSkA, uSkB, smoothstep(0.012, 0.062, up));
      col = mix(col, sky * 0.8, clamp(curtain, 0.0, 1.0) * k);
      vec2 g = uv / 0.043, gi = floor(g), gf = fract(g); vec3 h = skHash3(vec3(gi, 11.0)); vec2 star = 0.25 + 0.5 * h.xy;
      vec2 nxt = vec2(1.25, 0.25) + 0.5 * skHash3(vec3(gi + vec2(1.0, 0.0), 11.0)).xy;   // 오른쪽 칸의 별
      vec2 ab = nxt - star, ap = gf - star; float along = clamp(dot(ap, ab) / dot(ab, ab), 0.0, 1.0);
      float link = skLine(length(ap - ab * along), 0.009) * step(0.45, h.z);
      float dotS = skLine(length(ap), 0.055 + 0.035 * h.z), cross4 = max(skLine(abs(ap.x), 0.011) * step(abs(ap.y), 0.19), skLine(abs(ap.y), 0.011) * step(abs(ap.x), 0.19)) * step(0.72, h.z);
      float twinkle = 0.65 + 0.35 * sin(t * 2.2 + h.x * 40.0);
      float stars = max(dotS, cross4);
      col = mix(col, vec3(0.85, 0.95, 1.0), max(stars, link * 0.55) * k);
      float silver = max(skLine(abs(fract(uv.y / 0.082 + 0.31) - 0.5), 0.016), skLine(abs(fract(uv.y / 0.082 + 0.385) - 0.5), 0.006));
      col = mix(col, vec3(0.78, 0.86, 0.95), silver);
      skMetal = silver;
      float sheen = pow(max(0.0, sin(p.z * 8.0 + p.y * 6.0 - t * 1.3)), 36.0);
      glow = ((sky * curtain * 0.85 + vec3(1.0) * stars * twinkle + uSkA * link * 0.35) * (1.0 - silver) + uSkA * silver * (sheen * 0.55 + 0.12)) * k;
    } else if (uSkType == 12) {  // 회로: 곧게 가다 45도로 갈아타는 배선, 끊긴 끝의 접점, 검은 칩, 배선을 따라 흐르는 신호
      float lane = uv.y / 0.0105, seg = uv.x / 0.042;
      float trace = 0.0, pad = 0.0, pulse = 0.0;
      for (int j = -1; j <= 1; j++) {
        float row = floor(lane) + float(j), i = floor(seg), f = fract(seg);
        vec3 h = skHash3(vec3(i, row, 12.0)), hp = skHash3(vec3(i - 1.0, row, 12.0)), hn = skHash3(vec3(i + 1.0, row, 12.0));
        float from = hp.x > 0.62 ? 1.0 : 0.0, to = h.x > 0.62 ? 1.0 : 0.0;
        float y = row + 0.5 + mix(from, to, clamp((f - 0.25) / 0.25, 0.0, 1.0));
        float on = step(0.3, h.y), d = abs(lane - y);
        float line = skLine(d * mix(1.0, 0.72, step(0.001, abs(to - from)) * step(0.25, f) * step(f, 0.5)), 0.12) * on;
        trace = max(trace, line);
        float endA = on * (1.0 - step(0.3, hp.y)), endB = on * (1.0 - step(0.3, hn.y));
        float ra = length(vec2((f - 0.04) * 4.0, lane - (row + 0.5 + from))), rb = length(vec2((f - 0.96) * 4.0, lane - (row + 0.5 + to)));
        pad = max(pad, max(endA * skLine(abs(ra - 0.27), 0.09), endB * skLine(abs(rb - 0.27), 0.09)));
        pulse = max(pulse, line * pow(0.5 + 0.5 * sin(uv.x * 55.0 - t * 3.4 + skHash(vec3(row, 4.0, 1.0)) * 40.0), 14.0));
      }
      vec2 cg = uv / vec2(0.105, 0.052), cf = (fract(cg) - 0.5) * vec2(0.105, 0.052); vec3 ch = skHash3(vec3(floor(cg), 21.0));
      float has = step(0.62, ch.x);
      float chip = has * step(abs(cf.x), 0.017) * step(abs(cf.y), 0.011);
      float pins = has * step(abs(cf.x), 0.015) * step(abs(abs(cf.y) - 0.0135), 0.0022) * step(0.45, fract(cf.x / 0.006));
      float metal = max(max(trace, pad) * (1.0 - chip), pins);
      col = mix(col, uSkA * 0.8, metal * k);
      col = mix(col, vec3(0.012, 0.016, 0.018), chip * k);
      float led = has * skLine(length(cf - vec2(-0.01, 0.004)), 0.0021);
      col = mix(col, uSkB, led * k);
      skMetal = metal * 0.65 * k;
      glow = (uSkA * metal * 0.08 + uSkB * (pulse * (1.0 - chip) * 1.3 + led * (0.6 + 0.4 * sin(t * 4.0 + ch.y * 30.0)))) * k;
    } else if (uSkType == 13) {  // 먹그림: 한지 위에 겹겹의 산 능선, 붉은 해, 먹 튄 자국 (빛나지 않는다)
      col *= 1.0 - 0.1 * k * skNoise(p * 230.0);
      vec2 sun = vec2(mod(uv.x + 0.065, 0.24) - 0.12, uv.y - 0.006);
      col = mix(col, uSkB, skLine(length(sun), 0.018) * k);
      for (int i = 0; i < 3; i++) {                              // 뒤(옅고 높다) → 앞(진하고 낮다)
        float fi = float(i);
        float x = uv.x * (21.0 + fi * 8.0) + fi * 7.3;
        float peak = 1.0 - abs(skNoise(vec3(x, fi, 0.5)) * 2.0 - 1.0);
        float ridge = -0.008 - fi * 0.025 + 0.04 * (peak - 0.55) + 0.01 * (skNoise(vec3(x * 3.7, fi, 2.5)) - 0.5);
        float below = ridge - uv.y;
        float mount = smoothstep(-0.0005, 0.0005, below);
        float shade = mix(1.0, 0.18, smoothstep(0.002, 0.03, below)) * (0.8 + 0.4 * skNoise(p * 95.0 + fi * 5.0));
        col = mix(col, mix(vec3(0.83, 0.8, 0.71), uSkA, clamp(shade * (0.5 + 0.25 * fi), 0.0, 1.0)), mount * k);
        col = mix(col, uSkA, skLine(abs(below - 0.0009), 0.0007) * (0.45 + 0.25 * fi) * k);
      }
      vec3 c = skCells(p * 44.0);
      float drop = skLine(c.x, 0.17 + 0.16 * skNoise(p * 190.0)) * step(0.86, c.z) * smoothstep(0.5, 0.7, skNoise(p * 12.0 + 8.0));
      col = mix(col, uSkA, drop * 0.9 * k);
    } else if (uSkType == 14) {  // 은하: 두 가지 색 성운 + 어두운 먼지 띠 + 깊이가 다른 별, 가끔 흐르는 별똥별
      vec3 q = p * 11.0 + vec3(t * 0.025, 0.0, -t * 0.04);
      vec3 warp = vec3(skNoise(q * 1.7), skNoise(q * 1.7 + 4.0), skNoise(q * 1.7 + 9.0));
      float neb = skNoise(q + warp * 2.1) * 0.65 + skNoise(q * 3.3 + warp) * 0.35;
      float mixer = smoothstep(0.32, 0.68, skNoise(q * 0.75 + 2.0));
      vec3 cloud = mix(uSkA, uSkB, mixer);
      float dens = smoothstep(0.4, 0.78, neb);
      float dust = smoothstep(0.5, 0.72, skNoise(q * 2.4 + warp * 1.6 + 21.0));
      col = mix(col, cloud * 0.85, dens * k);
      col *= 1.0 - dust * 0.6 * k;
      vec3 s1 = skHash3(vec3(floor(uv * 260.0), 15.0)), s2 = skHash3(vec3(floor(uv * 85.0), 16.0));
      float tiny = skLine(length(fract(uv * 260.0) - 0.5), 0.22) * step(0.93, s1.z);
      vec2 b = fract(uv * 85.0) - (0.3 + 0.4 * s2.xy);
      float big = (skLine(length(b), 0.09) + (1.0 - smoothstep(0.0, 0.34, length(b))) * 0.35) * step(0.91, s2.z) * (0.6 + 0.4 * sin(t * 2.0 + s2.x * 50.0));
      vec2 m = vec2(uv.x * 7.0 + uv.y * 4.0 - t * 0.9, (uv.y * 7.0 - uv.x * 4.0) * 6.0); vec3 mh = skHash3(vec3(floor(m), 17.0));
      float shoot = skLine(abs(fract(m.y) - 0.5), 0.07) * smoothstep(0.45, 0.95, fract(m.x)) * step(0.95, mh.z);
      col = mix(col, vec3(1.0), clamp(tiny * 0.8 + big + shoot, 0.0, 1.0) * k);
      glow = (cloud * dens * dens * 0.5 * (1.0 - dust) + vec3(1.0) * (tiny * 0.45 + big * 1.0 + shoot * 0.8)) * k;
    } else if (uSkType == 15) {  // 탐사 지도: 법랑 몸통의 황동 등고선 + 나침반 장미 + 빛나는 탐사로, 보조 색 칸은 바느질한 가죽, 어두운 칸은 황동 띠
      if (k > 0.9) {
        float hgt = skNoise(p * 10.0 + 3.0) * 0.9 + skNoise(p * 27.0) * 0.1;
        col *= 0.8 + 0.42 * skNoise(p * 8.0 + 11.0);                         // 법랑의 깊고 옅은 얼룩
        float lv = hgt * 13.0, off = abs(fract(lv + 0.5) - 0.5);
        float major = step(mod(floor(lv + 0.5), 4.0), 0.5);                   // 넷째 줄마다 굵은 선
        float contour = (1.0 - smoothstep(0.0, fwidth(lv) * mix(0.8, 1.6, major), off)) * (1.0 - smoothstep(0.16, 0.34, fwidth(lv)));  // 비스듬한 면은 선이 뭉치므로 지운다
        float ping = pow(0.5 + 0.5 * sin(hgt * 7.0 - t * 1.5), 60.0);          // 높이를 따라 번져 가는 탐지 파동
        vec2 cc = vec2(mod(uv.x + 0.02, 0.25) - 0.125, uv.y - 0.001) / 0.9;
        float r = length(cc), a = atan(cc.y, cc.x);
        float dial = 1.0 - smoothstep(0.031, 0.034, r);                       // 나침반이 놓인 자리
        float s4 = abs(mod(a + 0.7854, 1.5708) - 0.7854), s8 = abs(mod(a, 1.5708) - 0.7854);
        float long4 = 1.0 - smoothstep(-0.0004, 0.0004, r * (cos(s4) + sin(s4) * 3.6) - 0.029);
        float short4 = 1.0 - smoothstep(-0.0004, 0.0004, r * (cos(s8) + sin(s8) * 3.2) - 0.018);
        float rings = max(skLine(abs(r - 0.0322), 0.0009), skLine(abs(r - 0.0262), 0.00035));
        float ticks = step(abs(r - 0.0292), 0.0018) * skLine(abs(fract(a * 5.0930) - 0.5), 0.13);
        float star = max(long4, short4 * 0.8), facet = step(0.0, sin(a * 4.0)); // 별의 반쪽은 어둡게 (입체감)
        float hub = skLine(r, 0.0036), needle = max(rings, max(ticks, star));
        float ty = uv.y + 0.001 - 0.019 * sin(uv.x * 24.0 + 0.7) - 0.007 * sin(uv.x * 61.0);
        float dash = step(0.38, fract(uv.x * 58.0 - t * 0.55));
        float route = skLine(abs(ty), 0.0013) * dash * (1.0 - dial);
        float wx = (fract(uv.x * 9.0 + 0.31) - 0.5) / 9.0, wr = length(vec2(wx, ty));    // 탐사로의 거점 표시
        float way = max(skLine(wr, 0.0028), skLine(abs(wr - 0.0062 - 0.0015 * sin(t * 2.6 + floor(uv.x * 9.0 + 0.31) * 2.0)), 0.0007)) * (1.0 - dial);
        float brass = contour * mix(0.66, 1.0, major) * smoothstep(0.034, 0.041, r);
        col = mix(col, uSkA, clamp(brass, 0.0, 1.0));
        col = mix(col, vec3(0.012, 0.03, 0.032), dial * 0.9);
        col = mix(col, uSkA * mix(0.42, 1.15, facet), star);
        col = mix(col, uSkA, max(rings, ticks));
        col = mix(col, uSkB, max(hub, max(route, way)));
        skMetal = max(brass * 0.85, needle);
        float sheen = pow(max(0.0, sin(p.z * 6.5 + p.y * 7.0 - t * 1.2)), 48.0);
        glow = uSkB * (route * 0.8 + way * 1.1 + hub * 1.4 + contour * ping * (1.0 - dial) * 0.35) + uSkA * (skMetal * sheen * 0.55 + needle * 0.13);
      } else if (k > 0.6) {                                                    // 가죽: 결 + 두 줄 바느질 + 가로지른 황동 못 띠
        float grain = skNoise(p * 330.0), blot = skNoise(p * 21.0 + 5.0);
        col *= 0.72 + 0.36 * blot + 0.24 * grain;
        float row = abs(fract(uv.y / 0.062 + 0.5) - 0.5) * 0.062;
        float groove = skLine(abs(row - 0.0052), 0.0016);
        float stitch = skLine(abs(row - 0.0052), 0.00075) * step(0.42, fract(uv.x * 150.0));
        col *= 1.0 - groove * 0.35;
        col = mix(col, vec3(0.74, 0.57, 0.34), stitch * 0.85);
        float sx = (fract(uv.x / 0.14 + 0.2) - 0.5) * 0.14;
        float strap = step(abs(sx), 0.0075);
        float stud = skLine(length(vec2(sx, (fract(uv.y / 0.018) - 0.5) * 0.018)), 0.0028);
        col = mix(col, uSkA * (0.72 + 0.22 * grain), strap);
        col = mix(col, uSkA * 1.2, stud * strap);
        skMetal = strap;
      } else if (k > 0.4) {                                                    // 어두운 부품: 드문 황동 띠와 눈금
        float bx = (fract(p.z / 0.115 + 0.4) - 0.5) * 0.115;
        float band = max(step(abs(bx), 0.0032), step(abs(bx - 0.0072), 0.0008));
        float mark = step(abs(bx + 0.016), 0.006) * skLine(abs(fract(uv.y * 190.0) - 0.5), 0.12);
        col = mix(col, uSkA * 0.8, max(band, mark * 0.6));
        skMetal = band;
      } else {                                                                 // 금속(칼날·총열): 새겨 넣은 등고선
        float lv = (skNoise(p * 13.0 + 8.0) * 0.9 + skNoise(p * 35.0) * 0.1) * 12.0, off = abs(fract(lv + 0.5) - 0.5);
        float cut = 1.0 - smoothstep(0.0, fwidth(lv) * 1.2, off);
        col = mix(col, col * 0.4, cut * 0.8);
        glow = uSkB * cut * pow(0.5 + 0.5 * sin(p.z * 14.0 - t * 1.8), 30.0) * 0.7;
      }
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
  m.customProgramCacheKey = () => `${base}|skin-pattern-5`;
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
