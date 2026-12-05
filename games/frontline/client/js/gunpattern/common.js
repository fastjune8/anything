// 무늬 셰이더의 공통 부분: uniform · 잡음 · 세포 무늬 · 가는 선 · 꽃 · skPaint 의 머리
export default /* glsl */`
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
`;
