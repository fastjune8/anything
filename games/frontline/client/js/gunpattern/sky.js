// 하늘 무늬: 오로라 · 극광 · 은하
//   각 값은 skPaint 의 갈래 하나 (GLSL). 쓸 수 있는 것: col · glow · skMetal · p · uv · n · k · t · uSkA · uSkB 와 common.js 의 함수
export default {
  aurora: /* glsl */`   // 오로라: 천천히 흐르는 빛의 장막 + 별
      float s = p.z * 11.0 + skNoise(vec3(p.z * 9.0, p.y * 14.0, t * 0.18)) * 3.2;
      float band = pow(0.5 + 0.5 * sin(s * 2.2 - t * 0.7), 3.0), band2 = pow(0.5 + 0.5 * sin(s * 1.3 + p.y * 55.0 + t * 0.45), 4.0);
      vec3 sky = mix(uSkA, uSkB, 0.5 + 0.5 * sin(s + t * 0.3));
      col = mix(col, sky, clamp(band + band2 * 0.7, 0.0, 1.0) * k * 0.85);
      vec2 st = uv * 120.0; vec3 sh = skHash3(vec3(floor(st), 4.0));
      float star = skLine(length(fract(st) - (0.25 + 0.5 * sh.xy)), 0.13) * step(0.9, sh.z) * (0.5 + 0.5 * sin(t * 3.0 + sh.x * 40.0));
      col = mix(col, vec3(1.0), star * k);
      glow = (sky * (band * 0.55 + band2 * 0.35) + vec3(1.4) * star) * k;`,
  polar: /* glsl */`  // 극광: 물결치는 밑단에서 위로 솟는 빛줄기 + 별자리 + 은장식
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
      glow = ((sky * curtain * 0.85 + vec3(1.0) * stars * twinkle + uSkA * link * 0.35) * (1.0 - silver) + uSkA * silver * (sheen * 0.55 + 0.12)) * k;`,
  galaxy: /* glsl */`  // 은하: 두 가지 색 성운 + 어두운 먼지 띠 + 깊이가 다른 별, 가끔 흐르는 별똥별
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
      glow = (cloud * dens * dens * 0.5 * (1.0 - dust) + vec3(1.0) * (tiny * 0.45 + big * 1.0 + shoot * 0.8)) * k;`,
};
