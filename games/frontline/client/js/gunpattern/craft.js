// 공예 무늬: 네온 그리드 · 흑요석 · 왕관 · 회로 · 탐사 지도
//   각 값은 skPaint 의 갈래 하나 (GLSL). 쓸 수 있는 것: col · glow · skMetal · p · uv · n · k · t · uSkA · uSkB 와 common.js 의 함수
export default {
  grid: /* glsl */`   // 네온 그리드: 성긴 가는 격자 위로 빛줄기가 지나간다
      vec2 g = abs(fract(uv / 0.062 + 0.5) - 0.5);
      float line = skLine(min(g.x, g.y), 0.009);
      float sweep = pow(0.5 + 0.5 * sin((p.z * 3.0 + t * 0.9) * 3.14159), 14.0);
      col = mix(col, uSkA * 0.5, line * 0.55 * k);
      glow = uSkA * line * (0.12 + 1.1 * sweep) * k;`,
  shards: /* glsl */`   // 흑요석: 큼직하게 깨진 면 + 드물게 빛이 새는 틈
      vec3 c = skCells(p * 15.0);
      float edge = skLine(c.y, 0.013);
      float vein = smoothstep(0.55, 0.72, skNoise(p * 11.0 + 4.0));
      col *= 1.0 + (c.z - 0.5) * 0.65 * k;
      col = mix(col, uSkB, edge * 0.45 * k);
      col = mix(col, uSkA, edge * vein * k);
      glow = uSkA * edge * vein * (0.45 + 0.25 * sin(t * 1.2 + c.z * 20.0)) * k;`,
  royal: /* glsl */`   // 왕관(백금): 상아색 몸통 + 통째로 금인 손잡이 부품 + 길게 뻗은 금줄. 보석·반복 문양은 없다
      float second = step(k, 0.9);                              // 보조 색 칸(손잡이 등)은 통째로 금
      float line = skLine(abs(fract(uv.y / 0.075 + 0.5) - 0.5), 0.016) + skLine(abs(fract(uv.y / 0.075 + 0.57) - 0.5), 0.006);
      float gold = max(second, clamp(line, 0.0, 1.0));
      float sheen = pow(max(0.0, sin(p.z * 7.0 + p.y * 5.0 - t * 1.1)), 40.0);   // 가끔 훑고 지나가는 광택
      col = mix(col, uSkA, gold);
      skMetal = gold;
      glow = uSkA * gold * sheen * 0.3;`,
  circuit: /* glsl */`  // 회로: 곧게 가다 45도로 갈아타는 배선, 끊긴 끝의 접점, 검은 칩, 배선을 따라 흐르는 신호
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
      glow = (uSkA * metal * 0.08 + uSkB * (pulse * (1.0 - chip) * 1.3 + led * (0.6 + 0.4 * sin(t * 4.0 + ch.y * 30.0)))) * k;`,
  expedition: /* glsl */`  // 탐사 지도: 법랑 몸통의 황동 등고선 + 나침반 장미 + 빛나는 탐사로, 보조 색 칸은 바느질한 가죽, 어두운 칸은 황동 띠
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
      }`,
};
