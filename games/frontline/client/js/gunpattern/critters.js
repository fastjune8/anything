// 장난스러운 무늬: 몽키 바나나
//   각 값은 skPaint 의 갈래 하나 (GLSL). 쓸 수 있는 것: col · glow · skMetal · p · uv · n · k · t · uSkA · uSkB 와 common.js 의 함수
export default {
  banana: /* glsl */`  // 몽키 바나나: 잘 익은 노란 껍질 — 길쭉한 능선, 갈색 설탕 점, 군데군데 익어 어두워진 얼룩, 그 위에 원숭이 얼굴 (보조 색 칸 = 털, 어두운 칸 = 주둥이)
      float aa = fwidth(uv.x) + fwidth(uv.y) + 1e-5;
      float ridge = skLine(abs(fract(uv.y * 15.0) - 0.5), 0.03 + aa * 8.0);
      col = mix(col, col * vec3(0.8, 0.72, 0.36), ridge * 0.55 * k);
      float rip = skNoise(p * 9.0 + 2.0) * 0.65 + skNoise(p * 24.0) * 0.35;
      col = mix(col, col * vec3(0.78, 0.6, 0.3), smoothstep(0.58, 0.88, rip) * 0.55 * k);
      float tip = smoothstep(0.7, 1.0, skNoise(p * 4.0 + 17.0));
      col = mix(col, vec3(0.42, 0.34, 0.1), tip * 0.5 * k);
      vec2 sp = uv * 75.0; vec3 sh = skHash3(vec3(floor(sp), 21.0));
      float spot = skLine(length(fract(sp) - 0.5 - (sh.xy - 0.5) * 0.45), 0.13 + 0.12 * sh.z) * step(0.87, sh.x);
      col = mix(col, vec3(0.3, 0.16, 0.06), spot * 0.85 * k);
      float cid = floor(uv.x / 0.105 + 0.5);
      vec2 m = 1.3 * vec2((fract(uv.x / 0.105 + 0.5) - 0.5) * 0.105, uv.y + 0.014);
      float show = step(0.2, skHash(vec3(cid, 3.0, 3.0))) * k;
      float a2 = aa * 0.9;
      float head = 1.0 - smoothstep(0.034 - a2, 0.034 + a2, length(m * vec2(1.0, 1.06)));
      vec2 ea = vec2(abs(m.x) - 0.033, m.y - 0.013);
      float ear = 1.0 - smoothstep(0.0115 - a2, 0.0115 + a2, length(ea));
      float earIn = 1.0 - smoothstep(0.0065 - a2, 0.0065 + a2, length(ea));
      float muz = 1.0 - smoothstep(0.02 - a2, 0.02 + a2, length((m - vec2(0.0, -0.011)) * vec2(1.0, 1.25)));
      vec2 ey = vec2(abs(m.x) - 0.0105, m.y - 0.01);
      float eye = 1.0 - smoothstep(0.0036 - a2, 0.0036 + a2, length(ey));
      float smile = skLine(abs(length(m - vec2(0.0, 0.001)) - 0.0165), 0.0012 + a2) * step(m.y, -0.011) * step(abs(m.x), 0.011);
      float fur = max(head, ear);
      col = mix(col, uSkA, fur * show);
      col = mix(col, uSkB, (earIn + muz * head) * show);
      col = mix(col, vec3(0.06, 0.035, 0.02), (eye + smile) * head * show);
      skMetal = 0.0;
      glow = vec3(1.0, 0.82, 0.25) * 0.05 * k;`,
};
