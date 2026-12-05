// 자연 무늬: 벚꽃 · 심해 · 용암 · 서리 · 잔불 · 밤벚꽃 · 먹그림
//   각 값은 skPaint 의 갈래 하나 (GLSL). 쓸 수 있는 것: col · glow · skMetal · p · uv · n · k · t · uSkA · uSkB 와 common.js 의 함수
export default {
  petals: /* glsl */`          // 벚꽃: 옅은 가지에 드문드문 핀 흰 꽃 + 떨어지는 꽃잎 몇 장 (빛나지 않는다)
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
      col = mix(col, uSkB * 0.7, w.z * w.x * k);`,
  waves: /* glsl */`   // 심해: 아래로 깊어지는 색 + 느리게 흐르는 가는 물결 몇 줄
      float wob = skNoise(vec3(uv * 17.0, t * 0.18));
      float y = uv.y * 27.0 + sin(uv.x * 27.0 + t * 0.6) * 0.45 + wob * 0.8;
      float crest = skLine(abs(fract(y) - 0.5), 0.022);
      float shimmer = smoothstep(0.3, 0.75, skNoise(vec3(uv.x * 12.0 - t * 0.25, uv.y * 12.0, 9.0)));
      col = mix(col, uSkA * 0.3, smoothstep(0.35, 0.9, skNoise(vec3(uv * 12.0, 2.0))) * 0.35 * k);
      col = mix(col, uSkA * 0.75, crest * (0.25 + 0.6 * shimmer) * k);
      glow = mix(uSkA, uSkB, shimmer) * crest * shimmer * 0.3 * k;`,
  magma: /* glsl */`   // 용암: 식은 검은 껍질, 몇 군데 갈라진 틈에만 쇳물
      vec3 q = p * 13.0 + vec3(skNoise(p * 30.0), skNoise(p * 30.0 + 7.0), t * 0.04) * 0.7;
      vec3 c = skCells(q);
      float area = smoothstep(0.42, 0.66, skNoise(p * 12.0 + 2.0));
      float crack = (1.0 - smoothstep(0.008, 0.055, c.y)) * area, halo = (1.0 - smoothstep(0.02, 0.2, c.y)) * area;
      float flow = skNoise(vec3(p.z * 14.0 + t * 0.55, p.y * 14.0, p.x * 14.0));
      vec3 hot = mix(uSkA, uSkB, smoothstep(0.5, 0.85, flow));
      col *= 1.0 - 0.35 * k * skNoise(p * 130.0);
      col = mix(col, uSkA * 0.22, halo * 0.45 * k);
      col = mix(col, hot * 0.6, crack * k);
      glow = hot * crack * (0.3 + 0.9 * flow * flow) * k;`,
  frost: /* glsl */`   // 서리: 아래에서 번져 오르는 성에 + 여섯 갈래 눈 결정 + 반짝임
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
      glow = (uSkA * flake * 0.22 + vec3(0.9) * glint) * k;`,
  embers: /* glsl */`   // 잔불: 타 들어가는 재의 가장자리(구불구불한 불선) + 위로 날리는 불티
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
      glow = (mix(uSkA, uSkB, rim) * (rim * 1.05 + halo * halo * 0.4) * breathe + uSkB * spark * 0.9) * k;`,
  nightbloom: /* glsl */`  // 밤벚꽃: 초승달이 뜬 밤하늘에 빛나는 꽃송이, 흩날려 떨어지는 꽃잎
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
      glow = (uSkA * (w.x * (0.16 + 0.22 * w.y) + petal * 0.35) + vec3(1.0, 0.88, 0.55) * (moon * 0.75 + ring * 0.07)) * k;`,
  ink: /* glsl */`  // 먹그림: 한지 위에 겹겹의 산 능선, 붉은 해, 먹 튄 자국 (빛나지 않는다)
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
      col = mix(col, uSkA, drop * 0.9 * k);`,
};
