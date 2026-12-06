// 시즌 1 배틀패스 전설 무늬: 황혼 · 뇌우
//   각 값은 skPaint 의 갈래 하나 (GLSL). 쓸 수 있는 것: col · glow · skMetal · p · uv · n · k · t · uSkA · uSkB 와 common.js 의 함수
export default {
  sunset: /* glsl */`  // 황혼: 수평선으로 지는 큰 해와 번지는 노을 — 금빛 수평선에서 주황·자홍·보라로, 해에는 가로 틈과 후광, 위쪽 보라 하늘엔 별, 금 줄장식
      float g = clamp(uv.y / 0.17 + 0.5, 0.0, 1.0) + (skNoise(vec3(p.z * 9.0, t * 0.06, 1.0)) - 0.5) * 0.1;
      vec3 deep = uSkB * 0.55;
      vec3 sky = g < 0.34 ? mix(vec3(1.0, 0.62, 0.2), uSkA, smoothstep(0.0, 0.34, g)) : mix(uSkA, deep, smoothstep(0.34, 0.9, g));
      float stripe = 0.8 + 0.2 * step(0.5, fract(uv.y * 40.0));
      col = mix(col, sky * stripe, k * 0.95);
      vec2 sq = vec2(fract(uv.x / 0.16 + 0.5) - 0.5, (uv.y + 0.04) / 0.16);
      float sd = length(sq * vec2(1.0, 1.0));
      float halo = exp(-sd * 5.5) * 0.65;
      float disc = 1.0 - smoothstep(0.23, 0.255, sd);
      disc *= sq.y > 0.0 ? 1.0 : step(0.32, fract(sq.y * 13.0 + 0.2) + sq.y * 1.4);
      vec3 sun = mix(vec3(0.95, 0.22, 0.2), vec3(1.0, 0.78, 0.32), smoothstep(-0.25, 0.25, sq.y));
      col = mix(col, uSkA * 0.9, halo * k * (1.0 - disc) * 0.8);
      col = mix(col, sun, disc * k);
      vec2 st = uv * 95.0; vec3 sh = skHash3(vec3(floor(st), 33.0));
      float star = skLine(length(fract(st) - 0.5), 0.2) * step(0.9, sh.z) * smoothstep(0.55, 0.8, g) * (0.55 + 0.45 * sin(t * 2.6 + sh.x * 30.0));
      col = mix(col, vec3(1.0, 0.95, 0.9), star * k);
      float cloud = smoothstep(0.6, 0.82, skNoise(vec3(uv.x * 28.0 - t * 0.3, uv.y * 110.0, 8.0))) * smoothstep(0.18, 0.5, g) * smoothstep(0.75, 0.5, g) * 0.55;
      col = mix(col, deep * 0.7, cloud * k);
      float gold = max(skLine(abs(fract(uv.y * 20.0) - 0.5), 0.028), skLine(abs(fract(uv.y * 20.0 + 0.09) - 0.5), 0.014)) * step(0.5, fract(floor(uv.y * 20.0) * 0.5));
      col = mix(col, vec3(1.0, 0.82, 0.4), gold * k);
      skMetal = gold;
      float sheen = pow(max(0.0, sin(p.z * 9.0 - p.y * 5.0 - t * 1.1)), 26.0);
      glow = ((sky * 0.1 + sun * disc * 0.45 + uSkA * halo * 0.25 + vec3(1.0) * star * 0.9) * (1.0 - gold) + vec3(1.0, 0.8, 0.4) * gold * (0.22 + sheen * 0.8)) * k;`,
  storm: /* glsl */`  // 뇌우: 보랏빛 먹구름이 소용돌이치다가 번개가 칠 때 총 전체가 같이 번쩍 — 두 번 깜빡이는 천둥 번개, 줄기·가지·후광, 빗줄기와 은빛 잔 전기
      vec3 q = p * 8.0 + vec3(t * 0.06, 0.0, -t * 0.09);
      vec3 w = vec3(skNoise(q * 1.4), skNoise(q * 1.4 + 5.0), skNoise(q * 1.4 + 9.0));
      float cl = skNoise(q + w * 2.0) * 0.6 + skNoise(q * 2.7 + w) * 0.4;
      float cyc = fract(t / 4.6), idx = floor(t / 4.6);
      float flash = max(pow(max(0.0, 1.0 - cyc * 6.0), 2.0), 0.75 * pow(max(0.0, 1.0 - abs(cyc - 0.11) * 16.0), 2.0));
      vec3 cloud = mix(uSkB * 0.04 + vec3(0.01, 0.0, 0.03), uSkA * 0.34 + vec3(0.04, 0.0, 0.08), smoothstep(0.3, 0.78, cl));
      cloud += (uSkB * 0.55) * smoothstep(0.56, 0.78, cl) * flash;
      col = mix(col * 0.4, cloud, k * 0.94);
      float cw = 0.09, cx = floor(uv.x / cw); vec3 h = skHash3(vec3(cx, idx, 51.0));
      float live = step(0.45, h.z);
      float x = uv.x - (cx + 0.5) * cw;
      float jag = (skNoise(vec3(uv.y * 48.0, cx + idx * 3.0, 6.0)) - 0.5) * 0.05 + (skNoise(vec3(uv.y * 210.0, cx, 7.0)) - 0.5) * 0.011;
      float vein = skLine(abs(x - jag), 0.0016) * 0.2 * step(0.35, skHash(vec3(cx, 4.0, 4.0)));
      float main = skLine(abs(x - jag), 0.0032 + 0.0042 * flash);
      float bj = (skNoise(vec3(uv.y * 85.0 + 3.0, cx, 9.0)) - 0.5) * 0.04 + (uv.y - h.x * 0.1) * 0.5 * (h.y - 0.5);
      float branch = skLine(abs(x - jag * 0.6 - bj), 0.0016) * step(0.3, h.y) * smoothstep(0.55, 0.0, abs(fract(uv.y * 9.0) - 0.5));
      float bolt = max(main, branch * 0.8) * flash * live + vein;
      float halo = exp(-abs(x - jag) * 70.0) * flash * live * 0.5;
      vec2 rn = vec2(uv.x * 160.0 + uv.y * 60.0, uv.y * 60.0 - t * 14.0);
      float rain = skLine(abs(fract(rn.x) - 0.5), 0.05) * step(0.82, skHash(vec3(floor(rn.x), floor(rn.y), 8.0))) * 0.16;
      float arc = pow(max(0.0, sin(uv.x * 85.0 + uv.y * 42.0 - t * 5.0 + skNoise(vec3(uv * 55.0, t * 0.7)) * 8.0)), 60.0) * step(0.72, skNoise(vec3(uv * 15.0, t * 0.25)));
      vec3 ice = vec3(0.78, 0.9, 1.0);
      col = mix(col, ice, clamp(bolt + arc * 0.6 + rain, 0.0, 1.0) * k);
      col = mix(col, uSkB, halo * k * 0.6);
      glow = (cloud * (0.1 + flash * 1.5) + ice * bolt * 2.2 + uSkB * halo * 1.4 + uSkA * arc + ice * rain * 0.6) * k;`,
};
