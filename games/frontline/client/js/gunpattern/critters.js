// 헌정 무늬: 몽키 바나나
//   각 값은 skPaint 의 갈래 하나 (GLSL). 쓸 수 있는 것: col · glow · skMetal · p · uv · n · k · t · uSkA · uSkB 와 common.js 의 함수
//   색 칸(k): 주 색·보조 색(> 0.8) = 껍질 + 배지 · 어두운 칸 > 0.4 = 원숭이 털 · 금속 = 금빛 바나나 잎맥
//   (총 옆면에서 uv.y = 0 은 윗창 아래 선, 아래 몸통의 가운데는 약 -0.04, 높이 0.06m. col 은 선형 색이라 색 리터럴은 L() 로 바꿔 쓴다)
export default {
  banana: /* glsl */`  // 몽키 바나나: 잘 익은 노란 껍질(능선의 굴곡) 위에 둥근 배지가 번갈아 박힌다 — 크림 배지 속 원숭이 얼굴, 잎사귀 초록 배지 속 노란 바나나. 어두운 칸은 갈색 털, 금속은 금빛 잎맥
      #define L(c) pow(c, vec3(2.2))
      float aa = fwidth(uv.x) + fwidth(uv.y) + 1e-5;
      if (k > 0.7) {
        float lobe = 0.5 + 0.5 * cos(uv.y * 6.2832 * 12.0);                         // 능선: 볼록한 곳은 밝고 골은 어둡다
        float seam = skLine(abs(fract(uv.y * 12.0 + 0.5) - 0.5), 0.016 + aa * 5.0);
        float tone = skNoise(p * 7.0 + 2.0) * 0.6 + skNoise(p * 19.0) * 0.4;
        vec3 ripe = mix(L(vec3(1.0, 0.87, 0.32)), L(vec3(0.98, 0.76, 0.2)), tone);
        col = mix(col, ripe * (0.9 + 0.14 * lobe), k * 0.94);
        col = mix(col, col * vec3(0.55, 0.42, 0.16), seam * 0.6 * k);
        if (k > 0.8) {
          float step1 = 0.075;
          float cid = floor(uv.x / step1 + 0.5);
          vec2 m = 1.5 * vec2((fract(uv.x / step1 + 0.5) - 0.5) * step1, uv.y + 0.04);
          float a2 = aa * 0.9;
          float isM = 1.0 - mod(cid, 2.0);                                         // 짝수 칸 = 원숭이, 홀수 칸 = 바나나
          float rr = length(m);
          float badge = 1.0 - smoothstep(0.043 - a2, 0.043 + a2, rr);
          float ring = skLine(abs(rr - 0.0405), 0.0017 + a2);
          vec3 bgM = L(vec3(0.97, 0.91, 0.7)) * (0.93 + 0.07 * skNoise(vec3(m * 260.0, 1.0)));
          vec3 bgB = L(vec3(0.06, 0.38, 0.2)) * (0.9 + 0.2 * skNoise(vec3(m * 260.0, 6.0)));
          col = mix(col, mix(bgB, bgM, isM), badge * k);
          col = mix(col, L(vec3(1.0, 0.8, 0.28)), ring * badge * k);
          // 원숭이 얼굴
          float head = 1.0 - smoothstep(0.034 - a2, 0.034 + a2, length(m * vec2(1.0, 1.06)));
          vec2 ea = vec2(abs(m.x) - 0.033, m.y - 0.013);
          float ear = 1.0 - smoothstep(0.0115 - a2, 0.0115 + a2, length(ea));
          float earIn = 1.0 - smoothstep(0.0065 - a2, 0.0065 + a2, length(ea));
          vec2 pe = vec2(abs(m.x) - 0.0112, m.y - 0.005);
          float facePatch = max(1.0 - smoothstep(0.0125 - a2, 0.0125 + a2, length(pe)), 1.0 - smoothstep(0.0185 - a2, 0.0185 + a2, length((m - vec2(0.0, -0.011)) * vec2(1.0, 1.22))));
          vec2 ey = vec2(abs(m.x) - 0.0108, m.y - 0.0095);
          float sclera = 1.0 - smoothstep(0.0058 - a2, 0.0058 + a2, length(ey));
          float pupil = 1.0 - smoothstep(0.0034 - a2, 0.0034 + a2, length(ey - vec2(-sign(m.x) * 0.0006, -0.0004)));
          float glint = 1.0 - smoothstep(0.0012 - a2, 0.0012 + a2, length(ey - vec2(sign(m.x) * 0.0012, 0.0016)));
          float brow = skLine(abs(m.y - 0.0185 - abs(m.x) * 0.15), 0.0012 + a2) * step(abs(m.x), 0.017) * step(0.003, abs(m.x));
          float nose = 1.0 - smoothstep(0.0011 - a2, 0.0011 + a2, length(vec2(abs(m.x) - 0.0036, m.y + 0.0085)));
          float smile = skLine(abs(length(m - vec2(0.0, 0.0015)) - 0.0165), 0.0012 + a2) * step(m.y, -0.0125) * step(abs(m.x), 0.0115);
          float hair = smoothstep(0.012, 0.024, m.y) * head;
          float fn = skNoise(vec3(m * 520.0, 2.0));
          vec3 fur = uSkA * (0.82 + 0.3 * fn) * mix(1.0, 0.72, smoothstep(0.026, 0.034, length(m))) * mix(1.0, 0.7, hair);
          float on = isM * badge * k;
          col = mix(col, fur, max(head, ear) * on);
          col = mix(col, uSkB * (0.9 + 0.1 * fn), (earIn + facePatch * head) * on);
          col = mix(col, L(vec3(0.99, 0.97, 0.92)), sclera * head * on);
          col = mix(col, L(vec3(0.06, 0.035, 0.02)), (pupil + brow * 0.85 + nose + smile) * head * on);
          col = mix(col, vec3(1.0), glint * head * on);
          // 바나나: 초승달 모양의 노란 몸통, 갈색 윤곽, 양 끝 꼭지, 한 줄 하이라이트
          vec2 mr = vec2(m.x * 0.94 - m.y * 0.342, m.x * 0.342 + m.y * 0.94);       // 20도 기울인다
          vec2 q = vec2(mr.x * 2.3, (mr.y + 0.016) * 2.3 - 0.055);
          float dA = length(q) - 0.07;
          float dB = length(q - vec2(0.0, 0.03)) - 0.07;
          float sd = max(dA, -dB);
          float inside = 1.0 - smoothstep(-a2 * 2.3, a2 * 2.3, sd);
          float edge = skLine(abs(sd + 0.0028), 0.0028 + a2 * 2.3) * inside;
          float tipB = smoothstep(0.052, 0.062, abs(q.x)) * inside;
          float shineB = skLine(abs(length(q) - 0.056), 0.0035) * inside * step(abs(q.x), 0.04);
          vec3 yel = mix(L(vec3(1.0, 0.88, 0.28)), L(vec3(0.97, 0.72, 0.14)), smoothstep(-0.07, -0.045, q.y)) * (0.94 + 0.08 * skNoise(vec3(q * 200.0, 4.0)));
          float onB = (1.0 - isM) * badge * k;
          col = mix(col, yel, inside * onB);
          col = mix(col, L(vec3(1.0, 0.96, 0.7)), shineB * 0.8 * onB);
          col = mix(col, L(vec3(0.3, 0.17, 0.06)), max(edge, tipB) * onB);
        }
        float sheen = pow(max(0.0, sin(p.z * 8.0 - p.y * 4.0 - t * 0.8)), 30.0);
        glow = L(vec3(1.0, 0.82, 0.28)) * (0.02 + 0.035 * sheen) * k;
      } else if (k > 0.4) {                                                       // 원숭이 털
        float flow = skNoise(p * vec3(150.0, 330.0, 150.0)) * 0.55 + skNoise(p * vec3(380.0, 700.0, 380.0)) * 0.45;
        float clump = skNoise(p * 26.0 + 5.0);
        vec3 fur2 = uSkA * (0.55 + 0.8 * flow) * (0.8 + 0.4 * clump);
        fur2 = mix(fur2, uSkB * 0.85, smoothstep(0.72, 0.95, flow * clump * 1.6) * 0.5);
        col = mix(col, fur2, 0.92);
      } else {                                                                    // 금속: 금빛 바나나 잎맥
        float vein = skLine(abs(fract(p.z * 52.0 + abs(fract(uv.y * 26.0) - 0.5) * 1.1) - 0.5), 0.1);
        col = mix(col, L(vec3(1.0, 0.82, 0.34)), 0.85);
        col = mix(col, L(vec3(0.48, 0.3, 0.08)), vein * 0.55);
        skMetal = 1.0;
        glow = L(vec3(1.0, 0.78, 0.25)) * (0.03 + 0.08 * pow(0.5 + 0.5 * sin(p.z * 12.0 - t * 1.4), 24.0));
      }`,
};
