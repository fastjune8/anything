// 스킬 연출의 부품: 노이즈로 깎이는 연기·불꽃·섬광, 날아가는 방향으로 늘어나는 불티, 튀는 파편, 바닥 자국, 찢어지는 광선.
//   텍스처 파일 없이 셰이더로 그리고, 모두 처음에 한 번 만들어 돌려쓴다. 색의 hex 는 화면에 보이는 값 그대로다.
import * as THREE from 'three';

export const rand = (a, b) => a + Math.random() * (b - a);
export const rgb = (c, hex) => c.setHex(hex, THREE.LinearSRGBColorSpace); // 직접 만든 셰이더는 색 변환 없이 그대로 낸다
// 색×알파를 더하고, 알파×덮는 정도만큼 뒤를 가린다: 덮는 정도 0 = 빛, 1 = 불투명한 연기
const PREMULTIPLIED = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const NOISE = `
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return v;}`;

// 고정 칸 + 인스턴스 속성: 살아 있는 것만 앞에서부터 채워 그린다
function instanced(scene, capacity, base, attributes, material, order) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index; geometry.setAttribute('position', base.attributes.position); geometry.setAttribute('uv', base.attributes.uv);
  const arrays = {};
  for (const [name, n] of Object.entries(attributes)) {
    arrays[name] = new Float32Array(capacity * n);
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(arrays[name], n).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = order; scene.add(mesh);
  return {
    arrays, mesh,
    commit(n) { geometry.instanceCount = n; mesh.visible = n > 0; if (n) for (const name in arrays) geometry.attributes[name].needsUpdate = true; },
    dispose() { scene.remove(mesh); geometry.dispose(); base.dispose(); material.dispose(); },
  };
}
const ring = (capacity, make) => { const slots = Array.from({ length: capacity }, make); let next = 0; return { slots, take() { const s = slots[next]; next = (next + 1) % capacity; return s; }, reset() { for (const s of slots) s.life = 0; next = 0; }, count: () => slots.reduce((n, s) => n + (s.life > 0), 0) }; };
const set3 = (a, i, x, y, z) => { a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; };

// ───── 연기·먼지 / 불꽃 / 섬광: 화면을 보는 판에 노이즈로 모양을 내고, 나이가 들면 갉아먹듯 사라진다 ─────
export const PUFF = { smoke: 0, fire: 1, flare: 2 };
export function puffPool(scene, capacity) {
  const material = new THREE.ShaderMaterial({
    ...PREMULTIPLIED,
    vertexShader: `attribute vec3 iPos; attribute vec4 iInfo; attribute vec3 iColor; attribute vec2 iKind;
      varying vec2 vUv; varying vec4 vInfo; varying vec3 vColor; varying vec2 vKind;
      void main(){vUv=uv*2.-1.;vInfo=iInfo;vColor=iColor;vKind=iKind;float c=cos(iInfo.y),s=sin(iInfo.y);vec2 q=mat2(c,s,-s,c)*position.xy*iInfo.x;
      vec4 p=modelViewMatrix*vec4(iPos,1.);p.xy+=q;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec2 vUv; varying vec4 vInfo; varying vec3 vColor; varying vec2 vKind; ${NOISE}
      void main(){float age=vInfo.z,seed=vInfo.w,r=length(vUv),op=vKind.y;if(r>1.)discard;
      if(vKind.x<.5){ // 연기·먼지: 울퉁불퉁한 덩어리, 위가 밝고 아래가 어둡다
        float n=fbm(vUv*2.3+seed+vec2(0.,-age*.9)),d=(1.-r)*1.25+(n-.5)*1.5;float a=smoothstep(.05+age*.55,.32+age*.62,d)*op*(1.-age*age);
        if(a<.004)discard;vec3 col=vColor*(.74+.34*smoothstep(-.8,.8,vUv.y+(n-.5)*1.4));gl_FragColor=vec4(col*a,a);
      }else if(vKind.x<1.5){ // 불꽃: 속은 밝은 노랑, 겉은 어두운 붉은색 → 검게 식는다
        vec2 w=vUv*vec2(1.25,1.);float n=fbm(w*2.6+seed+vec2(0.,-age*3.2)),d=(1.-r)+(n-.52)*1.7;float a=smoothstep(.02+age*.5,.3+age*.52,d);
        if(a<.004)discard;float h=clamp(d*1.5-age*1.05,0.,1.);
        vec3 col=mix(vec3(.16,.04,.02),vColor,smoothstep(.0,.35,h));col=mix(col,vec3(1.,.74,.2),smoothstep(.34,.66,h));col=mix(col,vec3(1.,.97,.82),smoothstep(.66,.95,h));
        a*=op*(1.-smoothstep(.65,1.,age));gl_FragColor=vec4(col*a,a*mix(.92,.45,h));
      }else{ // 섬광: 길이가 제각각인 가시와 뜨거운 속
        float an=atan(vUv.y,vUv.x),spike=pow(noise(vec2(an*3.2+seed*9.,seed)),3.)*.95+.18;
        float core=smoothstep(.3,.02,r),body=smoothstep(spike,spike*.25,r);float a=clamp(core+body,0.,1.)*op*(1.-age);
        if(a<.004)discard;vec3 col=mix(vColor,vec3(1.,.98,.92),core);gl_FragColor=vec4(col*a,a*.55);
      }}`,
  });
  const g = instanced(scene, capacity, new THREE.PlaneGeometry(2, 2), { iPos: 3, iInfo: 4, iColor: 3, iKind: 2 }, material, 6);
  const pool = ring(capacity, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0, s1: 0, rot: 0, spin: 0, seed: 0, kind: 0, op: 1, drag: 0, rise: 0, delay: 0, color: new THREE.Color() }));
  // o = { kind, color, size, grow, life, drag, rise, opacity, spin, rot, delay }
  function emit(x, y, z, vx, vy, vz, o) {
    const p = pool.take();
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.kind = o.kind ?? PUFF.smoke; rgb(p.color, o.color); p.s0 = o.size; p.s1 = o.grow ?? o.size * 2; p.life = p.max = o.life * rand(.8, 1.2);
    p.drag = o.drag ?? 2; p.rise = o.rise ?? 0; p.op = o.opacity ?? 1; p.seed = rand(0, 40); p.rot = o.rot ?? (p.kind === PUFF.fire ? rand(-.5, .5) : rand(0, 6.3)); p.spin = o.spin ?? rand(-.8, .8); p.delay = o.delay || 0;
  }
  function update(dt) {
    const { iPos, iInfo, iColor, iKind } = g.arrays; let n = 0;
    for (const p of pool.slots) {
      if (p.life <= 0) continue;
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt; if (p.life <= 0) continue;
      const k = 1 - p.life / p.max, d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.rise * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      set3(iPos, n, p.x, p.y, p.z); set3(iColor, n, p.color.r, p.color.g, p.color.b);
      const size = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k) * (1 - k)); // 처음에 확 퍼지고 천천히
      iInfo[n * 4] = size; iInfo[n * 4 + 1] = p.rot; iInfo[n * 4 + 2] = k; iInfo[n * 4 + 3] = p.seed; iKind[n * 2] = p.kind; iKind[n * 2 + 1] = p.op; n++;
    }
    g.commit(n);
  }
  return { emit, update, clear() { pool.reset(); g.commit(0); }, dispose: g.dispose, count: pool.count };
}

// ───── 불티·탄: 지나온 쪽으로 꼬리가 남는 가는 줄. 중력으로 휘고 바닥에서 튄다 ─────
export function streakPool(scene, capacity) {
  const material = new THREE.ShaderMaterial({
    ...PREMULTIPLIED, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 iHead; attribute vec3 iTail; attribute vec3 iColor; attribute vec2 iShape; varying vec2 vUv; varying vec3 vColor; varying float vAlpha;
      void main(){vUv=uv;vColor=iColor;vAlpha=iShape.y;vec3 h=(modelViewMatrix*vec4(iHead,1.)).xyz,t=(modelViewMatrix*vec4(iTail,1.)).xyz;
      vec3 side=normalize(cross(h-t,h)+vec3(1e-5,0.,0.));float w=max(iShape.x,-h.z*.0022);vec3 p=mix(t,h,uv.x)+side*(uv.y-.5)*w*mix(.25,1.,uv.x);gl_Position=projectionMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 vUv; varying vec3 vColor; varying float vAlpha;
      void main(){float across=1.-abs(vUv.y*2.-1.),a=smoothstep(0.,.55,across)*pow(vUv.x,.8)*vAlpha;if(a<.004)discard;
      vec3 col=mix(vColor,vec3(1.,.97,.9),smoothstep(.55,1.,across)*smoothstep(.45,1.,vUv.x));gl_FragColor=vec4(col*a,a*.8);}`,
  });
  const g = instanced(scene, capacity, new THREE.PlaneGeometry(1, 1), { iHead: 3, iTail: 3, iColor: 3, iShape: 2 }, material, 7);
  const pool = ring(capacity, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: .02, tail: .03, grav: 0, drag: 0, floor: -1e9, flown: 0, color: new THREE.Color() }));
  // o = { color, width, tail(꼬리 = 몇 초 전 위치), life, grav, drag, floor }
  function emit(x, y, z, vx, vy, vz, o) {
    const p = pool.take();
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; rgb(p.color, o.color); p.w = o.width ?? .025; p.tail = o.tail ?? .035;
    p.life = p.max = o.life * rand(.7, 1.3); p.grav = o.grav ?? 14; p.drag = o.drag ?? 1.2; p.floor = o.floor ?? -1e9; p.flown = 0;
  }
  function update(dt) {
    const { iHead, iTail, iColor, iShape } = g.arrays; let n = 0;
    for (const p of pool.slots) {
      if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) continue;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.grav * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.flown += dt;
      if (p.y < p.floor && p.vy < 0) { p.y = p.floor; p.vy *= -.35; p.vx *= .6; p.vz *= .6; }
      const back = Math.min(p.tail, p.flown);
      set3(iHead, n, p.x, p.y, p.z); set3(iTail, n, p.x - p.vx * back, p.y - p.vy * back, p.z - p.vz * back); set3(iColor, n, p.color.r, p.color.g, p.color.b);
      iShape[n * 2] = p.w; iShape[n * 2 + 1] = Math.min(1, p.life / p.max * 2.2); n++;
    }
    g.commit(n);
  }
  return { emit, update, clear() { pool.reset(); g.commit(0); }, dispose: g.dispose, count: pool.count };
}

// ───── 파편: 빛을 받는 각진 조각이 돌며 날아가 바닥에서 튄다 (돌 부스러기·탄피) ─────
export function chipPool(scene, capacity) {
  const geometry = new THREE.TetrahedronGeometry(1, 0), material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; scene.add(mesh);
  const pool = ring(capacity, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(), angle: 0, spin: 0, size: new THREE.Vector3(), floor: -1e9, color: new THREE.Color() }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
  mesh.setColorAt(0, c);
  // o = { color, size, long(길쭉한 정도), life, floor }
  function emit(x, y, z, vx, vy, vz, o) {
    const p = pool.take();
    p.p.set(x, y, z); p.v.set(vx, vy, vz); p.axis.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); p.angle = rand(0, 6.3); p.spin = rand(8, 22);
    const k = o.size * rand(.6, 1.35); p.size.set(k, k * rand(.5, .9), k * (o.long ?? rand(.8, 1.5))); p.floor = o.floor ?? -1e9; p.life = o.life * rand(.8, 1.2); p.color.setHex(o.color);
  }
  function update(dt) {
    let n = 0;
    for (const p of pool.slots) {
      if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) continue;
      p.v.y -= 16 * dt; p.p.addScaledVector(p.v, dt); p.angle += p.spin * dt;
      if (p.p.y < p.floor && p.v.y < 0) { p.p.y = p.floor; p.v.y *= -.32; p.v.x *= .55; p.v.z *= .55; p.spin *= .45; }
      mesh.setMatrixAt(n, m.compose(p.p, q.setFromAxisAngle(p.axis, p.angle), s.copy(p.size).multiplyScalar(Math.min(1, p.life * 4)))); mesh.setColorAt(n, p.color); n++;
    }
    mesh.count = n; mesh.visible = n > 0;
    if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
  }
  return { emit, update, clear() { pool.reset(); mesh.count = 0; mesh.visible = false; }, dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose(); }, count: pool.count };
}

// ───── 바닥·벽 자국: 그을음(가장자리가 불씨로 빛나다 식는다) · 갈라진 금 ─────
export const DECAL = { scorch: 0, crack: 1 };
export function decalPool(scene, capacity) {
  const geometry = new THREE.PlaneGeometry(2, 2), forward = new THREE.Vector3(0, 0, 1), n = new THREE.Vector3(), turn = new THREE.Quaternion();
  const make = () => {
    const material = new THREE.ShaderMaterial({
      ...PREMULTIPLIED, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: { age: { value: 0 }, secs: { value: 0 }, seed: { value: 0 }, kind: { value: 0 }, ember: { value: new THREE.Color() } },
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float age,secs,seed,kind; uniform vec3 ember; varying vec2 vUv; ${NOISE}
        void main(){float r=length(vUv);if(r>1.)discard;float an=atan(vUv.y,vUv.x),fade=1.-smoothstep(.6,1.,age);
        if(kind<.5){float nz=fbm(vUv*3.4+seed),d=(1.-r)+(nz-.5)*.95;float a=smoothstep(.04,.42,d)*.78*fade;
          float glow=smoothstep(.06,.14,d)*(1.-smoothstep(.14,.3,d))*smoothstep(.52,.75,noise(vUv*9.+seed))*max(0.,1.-secs*1.1);
          if(a+glow<.004)discard;gl_FragColor=vec4(vec3(.05,.04,.035)*a+ember*glow,a);
        }else{float bend=(fbm(vec2(r*5.,seed))-.5)*1.5,arms=abs(fract((an+bend)/6.2832*7.+seed)-.5);
          float len=.45+.55*hash(vec2(floor((an+bend)/6.2832*7.+seed),seed)),line=(1.-smoothstep(.0,.05*(1.-r/len)+.004,arms*r))*step(r,len);
          float hub=smoothstep(.16,.03,r+(noise(vUv*14.+seed)-.5)*.14);float a=clamp(line+hub,0.,1.)*.75*fade;if(a<.004)discard;gl_FragColor=vec4(vec3(.07,.06,.055)*a,a);}}`,
    });
    const mesh = new THREE.Mesh(geometry, material); mesh.visible = false; mesh.renderOrder = 2; scene.add(mesh);
    return { mesh, life: 0, age: 0 };
  };
  const pool = ring(capacity, make);
  // o = { kind, size, life, ember }
  function stamp(p, normal, o) {
    const s = pool.take(), u = s.mesh.material.uniforms;
    s.life = o.life ?? 6; s.age = 0; u.age.value = u.secs.value = 0; u.seed.value = rand(0, 40); u.kind.value = o.kind ?? DECAL.scorch; rgb(u.ember.value, o.ember ?? 0xff7a1a);
    n.copy(normal).normalize(); s.mesh.position.copy(p).addScaledVector(n, .015);
    s.mesh.quaternion.setFromUnitVectors(forward, n).multiply(turn.setFromAxisAngle(forward, rand(0, 6.3))); s.mesh.scale.setScalar(o.size); s.mesh.visible = true;
  }
  function update(dt) {
    for (const s of pool.slots) {
      if (s.life <= 0) continue;
      s.age += dt; if (s.age >= s.life) { s.life = 0; s.mesh.visible = false; continue; }
      s.mesh.material.uniforms.age.value = s.age / s.life; s.mesh.material.uniforms.secs.value = s.age;
    }
  }
  return { stamp, update, clear() { pool.reset(); for (const s of pool.slots) s.mesh.visible = false; }, dispose() { for (const s of pool.slots) { scene.remove(s.mesh); s.mesh.material.dispose(); } geometry.dispose(); }, count: pool.count };
}

// ───── 광선: 화면을 보는 띠. 꺾이고(jitter), 시간이 지나면 토막토막 끊기며(erode) 흩어진다 ─────
export function beamPool(scene, capacity) {
  const geometry = new THREE.PlaneGeometry(1, 1, 96, 1);
  const make = () => {
    const material = new THREE.ShaderMaterial({
      ...PREMULTIPLIED, side: THREE.DoubleSide,
      uniforms: { from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, tint: { value: new THREE.Color() }, width: { value: .1 }, jitter: { value: 0 }, erode: { value: 0 }, age: { value: 0 }, seed: { value: 0 }, white: { value: 1 }, cover: { value: .5 }, opacity: { value: 1 } },
      vertexShader: `uniform vec3 from,to; uniform float width,jitter,age,seed; varying vec2 vUv; varying float vLen; ${NOISE}
        void main(){vUv=uv;float s=uv.x;vec3 a=(viewMatrix*vec4(from,1.)).xyz,b=(viewMatrix*vec4(to,1.)).xyz,axis=b-a;float len=length(axis);vLen=s*len;
        vec3 p=a+axis*s,side=normalize(cross(axis,p)+vec3(1e-5,0.,0.));float pin=smoothstep(0.,.05,s)*(1.-smoothstep(.95,1.,s));
        float j=(noise(vec2(vLen*1.7+seed,seed))-.5)+.45*(noise(vec2(vLen*6.5,seed+3.))-.5);
        float w=max(width,-p.z*.0018);p+=side*(j*jitter*pin+(uv.y-.5)*w*(.45+.55*pin));gl_Position=projectionMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform vec3 tint; uniform float erode,age,seed,white,cover,opacity; varying vec2 vUv; varying float vLen; ${NOISE}
        void main(){float across=1.-abs(vUv.y*2.-1.),n=fbm(vec2(vLen*1.9-age*3.+seed,vUv.y*2.4+seed));
        float gone=age*erode,body=smoothstep(0.,.6,across+(n-.5)*erode*1.4)*smoothstep(gone-.18,gone+.08,n+.12*(1.-erode));
        float a=body*opacity*(1.-age*age);if(a<.004)discard;vec3 col=mix(tint,vec3(1.),smoothstep(.55,.95,across)*white*(1.-age));gl_FragColor=vec4(col*a,a*cover);}`,
    });
    const mesh = new THREE.Mesh(geometry, material); mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh);
    return { mesh, life: 0, age: 0, width: .1, taper: 0, spread: 0 };
  };
  const pool = ring(capacity, make);
  // o = { color, width, life, jitter, spread(시간에 따라 더 꺾임), erode, white, cover, opacity, taper(+ 가늘어짐 / - 퍼짐) }
  function emit(from, to, o) {
    const s = pool.take(), u = s.mesh.material.uniforms;
    s.life = o.life; s.age = 0; s.width = o.width; s.taper = o.taper ?? .6; s.jitter = o.jitter ?? 0; s.spread = o.spread ?? 0;
    u.from.value.copy(from); u.to.value.copy(to); rgb(u.tint.value, o.color); u.width.value = o.width; u.jitter.value = s.jitter; u.erode.value = o.erode ?? 0; u.age.value = 0;
    u.seed.value = rand(0, 60); u.white.value = o.white ?? 1; u.cover.value = o.cover ?? .6; u.opacity.value = o.opacity ?? 1; s.mesh.visible = true;
  }
  function update(dt) {
    for (const s of pool.slots) {
      if (s.life <= 0) continue;
      s.age += dt; const k = s.age / s.life, u = s.mesh.material.uniforms;
      if (k >= 1) { s.life = 0; s.mesh.visible = false; continue; }
      u.age.value = k; u.width.value = s.width * (1 - s.taper * k); u.jitter.value = s.jitter * (1 + s.spread * k);
    }
  }
  return { emit, update, clear() { pool.reset(); for (const s of pool.slots) s.mesh.visible = false; }, dispose() { for (const s of pool.slots) { scene.remove(s.mesh); s.mesh.material.dispose(); } geometry.dispose(); }, count: pool.count };
}

// ───── 문양: 노이즈로 깎이는 평면 기호 (충격파 고리·화살표·초승달 칼날·앵커 마름모·육각 홀로그램·별 섬광·실린더·회오리·갈라짐·할퀸 자국) ─────
//   발로란트 스킬처럼 "한눈에 읽히는 모양"을 만드는 부품. 카메라를 보거나(face 없음), 바닥(UP)·벽·조준 방향(normal)에 붙는다.
//   cover 를 주면 뒤를 덮고(밝은 하늘에서도 읽히게), 아니면 빛이다. 모두 나이가 들면 노이즈로 갉아먹히며 사라진다.
export const GLYPH = { ring: 0, chevron: 1, crescent: 2, diamond: 3, hex: 4, star: 5, cylinder: 6, spiral: 7, fracture: 8, claw: 10 };
export function glyphPool(scene, capacity) {
  const material = new THREE.ShaderMaterial({
    ...PREMULTIPLIED, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 iPos; attribute vec3 iU; attribute vec3 iV; attribute vec4 iInfo; attribute vec3 iColor; attribute float iCover;
      varying vec2 vP; varying vec4 vInfo; varying vec3 vColor; varying float vCover;
      void main(){vP=position.xy;vInfo=iInfo;vColor=iColor;vCover=iCover;vec3 w=iPos+iU*position.x+iV*position.y;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `varying vec2 vP; varying vec4 vInfo; varying vec3 vColor; varying float vCover; ${NOISE}
      float seg(vec2 p,vec2 a,vec2 b,out float h){vec2 pa=p-a,ba=b-a;h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h);}
      float stroke(float d,float w){return 1.-smoothstep(w*.3,w,d);}
      void main(){vec2 p=vP;float shape=vInfo.x,age=vInfo.y,seed=vInfo.z,op=vInfo.w,r=length(p),an=atan(p.y,p.x),a=0.,hot=0.,cover=vCover,h;
        if(r>1.02)discard;
        if(shape<.5){ // 충격파: 앞 가장자리가 날카롭고 안쪽은 흐린 아지랑이, 각도마다 끊긴다
          float br=noise(vec2(an*2.5+seed,seed))*.6+noise(vec2(an*9.+seed*2.,r*4.))*.4;
          a=smoothstep(.62,.97,r)*(1.-smoothstep(.97,1.,r))*smoothstep(.22+age*.55,.5+age*.42,br)+smoothstep(.25,1.,r)*(1.-smoothstep(.92,1.,r))*.16*(1.-age);
          hot=smoothstep(.86,.97,r)*(1.-age);
        }else if(shape<1.5){ // 화살표(^): +y 쪽을 가리킨다
          float d=seg(vec2(abs(p.x),p.y),vec2(0.,.55),vec2(.78,-.28),h);a=stroke(d,.17)+exp(-d*7.)*.3;hot=stroke(d,.07);
        }else if(shape<2.5){ // 초승달 칼날: +y 쪽으로 불룩하고, 왼쪽에서 오른쪽으로 휘둘러진다
          float body=(1.-smoothstep(.95,1.,r))*smoothstep(.86,.92,length(p-vec2(0.,-.2)))*step(-.55,p.y);
          float sweep=(p.x+1.)*.5,head=min(1.25,age*4.2);a=body*(1.-smoothstep(head-.06,head+.04,sweep))*(.3+.7*smoothstep(head-.75,head,sweep));
          hot=body*smoothstep(.9,.985,r);
        }else if(shape<3.5){ // 앵커 마름모: 테두리 + 속 + 바깥 점선
          float m=abs(p.x)+abs(p.y),d=abs(m-.78);a=stroke(d,.07)+exp(-d*10.)*.25+(1.-smoothstep(.17,.21,m))*.9;
          a+=step(.5,fract(an/6.2832*16.+age*1.5))*stroke(abs(r-.97),.025)*.8;hot=stroke(d,.025)+(1.-smoothstep(.1,.16,m));
        }else if(shape<4.5){ // 육각 홀로그램: 끊기는 테두리, 속의 가로줄
          float hx=max(abs(p.x)*.866+abs(p.y)*.5,abs(p.y)),d=abs(hx-.84);
          a=(stroke(d,.055)+exp(-d*12.)*.3)*smoothstep(.15,.42,noise(vec2(an*3.+seed,age*5.)))+(1.-smoothstep(.8,.84,hx))*.12*step(.75,fract(p.y*9.+age*4.));
          hot=stroke(d,.02);
        }else if(shape<5.5){ // 별 섬광: 긴 십자 가시 넷 + 짧은 대각선 넷
          float s4=pow(abs(cos(an*2.)),70.),s8=pow(abs(sin(an*2.)),70.),len=max(.16+.84*s4,.16+.38*s8);
          a=1.-smoothstep(len*.15,len,r);hot=1.-smoothstep(0.,.22,r)+s4*(1.-smoothstep(.1,.7,r))*.6;
        }else if(shape<6.5){ // 리볼버 실린더: 바깥 고리 + 여섯 약실
          a=stroke(abs(r-.95),.035)+(1.-smoothstep(.1,.13,r));
          for(int i=0;i<6;i++){float t=float(i)*1.0472;a+=stroke(abs(length(p-vec2(cos(t),sin(t))*.58)-.2),.05);}
          hot=stroke(abs(r-.95),.012);
        }else if(shape<7.5){ // 회오리: 안으로 감기는 바람 팔 셋
          float s=fract(an/6.2832*3.+r*1.5-age*1.6);a=smoothstep(.0,.12,s)*(1.-smoothstep(.12,.42,s))*smoothstep(.12,.4,r)*(1.-smoothstep(.75,1.,r));hot=a*.35;
        }else if(shape<8.5){ // 갈라짐: 가운데서 바깥으로 뻗는 빛나는 금 (처음 0.2 동안 자란다)
          float bend=(fbm(vec2(r*4.,seed))-.5)*1.3,t=(an+bend)/6.2832*9.+seed,arm=abs(fract(t)-.5)*r*.7,len=.45+.55*hash(vec2(floor(t),seed));
          a=stroke(arm,.045*(1.-r/len)+.008)*step(r,min(len,age*5.))+(1.-smoothstep(.1,.25,r+(noise(p*12.+seed)-.5)*.15))*.8;hot=a*(1.-age*1.4);
        }else{ // 할퀸 자국: 비스듬한 세 줄, 가운데가 굵다
          vec2 q=mat2(.88,.47,-.47,.88)*p;
          for(int i=-1;i<2;i++){float x=float(i)*.36,d=seg(q,vec2(x-.12,.85-abs(float(i))*.2),vec2(x+.12,-.85+abs(float(i))*.2),h);a+=stroke(d,.11*(1.-pow(h*2.-1.,2.))+.006);hot+=stroke(d,.025*(1.-pow(h*2.-1.,2.)));}
        }
        a*=smoothstep(age*1.2-.22,age*1.2,fbm(p*2.6+seed)+.22)*op;a=min(a,1.4);if(a<.004)discard;
        vec3 col=mix(vColor,vec3(1.),clamp(hot,0.,1.)*.8);
        gl_FragColor=vec4(col*a,min(1.,a)*cover);}`,
  });
  const g = instanced(scene, capacity, new THREE.PlaneGeometry(2, 2), { iPos: 3, iU: 3, iV: 3, iInfo: 4, iColor: 3, iCover: 1 }, material, 6);
  const pool = ring(capacity, () => ({ life: 0, max: 1, delay: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), off: new THREE.Vector3(), n: new THREE.Vector3(), up: new THREE.Vector3(), face: false, camUp: false, s0: 1, s1: 1, sx: 1, sy: 1, rot: 0, spin: 0, drag: 0, shape: 0, seed: 0, op: 1, cover: 0, follow: null, color: new THREE.Color() }));
  const U = new THREE.Vector3(), Vv = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), camN = new THREE.Vector3(), camU = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  // o = { shape, color, size, grow, life, normal(없으면 카메라를 본다), up(모양의 +y 가 향할 방향), stretch:[x,y], rot, spin, vel, drag, opacity, cover, delay, follow(out → 위치 | null) }
  function emit(p, o) {
    const s = pool.take();
    s.p.copy(p); s.off.set(0, 0, 0); s.v.copy(o.vel || T.set(0, 0, 0)); s.drag = o.drag ?? 0; s.face = !o.normal; if (o.normal) s.n.copy(o.normal).normalize();
    s.camUp = !o.normal && !o.up; s.up.copy(o.up || Y); s.shape = o.shape; rgb(s.color, o.color); s.s0 = o.size; s.s1 = o.grow ?? o.size; s.sx = o.stretch ? o.stretch[0] : 1; s.sy = o.stretch ? o.stretch[1] : 1;
    s.rot = o.rot ?? 0; s.spin = o.spin ?? 0; s.op = o.opacity ?? 1; s.cover = o.cover ?? 0; s.delay = o.delay || 0; s.seed = rand(0, 40);
    s.life = s.max = o.life; s.follow = o.follow || null; if (s.follow) s.off.copy(o.offset || T.set(0, 0, 0));
  }
  function update(dt, camera) {
    const { iPos, iU, iV, iInfo, iColor, iCover } = g.arrays; let n = 0;
    if (camera) { camN.set(0, 0, 1).applyQuaternion(camera.quaternion); camU.set(0, 1, 0).applyQuaternion(camera.quaternion); }
    for (const s of pool.slots) {
      if (s.life <= 0) continue;
      if (s.delay > 0) { s.delay -= dt; continue; }
      s.life -= dt; if (s.life <= 0) continue;
      if (s.follow) { if (!s.follow(s.p)) { s.life = 0; continue; } s.p.add(s.off); }
      else { const d = Math.exp(-s.drag * dt); s.v.multiplyScalar(d); s.p.addScaledVector(s.v, dt); }
      const k = 1 - s.life / s.max, size = s.s0 + (s.s1 - s.s0) * (1 - (1 - k) * (1 - k) * (1 - k));
      s.rot += s.spin * dt;
      N.copy(s.face ? camN : s.n); T.copy(s.camUp ? camU : s.up); T.addScaledVector(N, -T.dot(N));
      if (T.lengthSq() < 1e-6) { T.copy(Math.abs(N.y) > .9 ? U.set(0, 0, -1) : Y); T.addScaledVector(N, -T.dot(N)); }
      Vv.copy(T).normalize(); U.crossVectors(Vv, N).normalize();
      const c = Math.cos(s.rot), sn = Math.sin(s.rot), ux = U.x * c + Vv.x * sn, uy = U.y * c + Vv.y * sn, uz = U.z * c + Vv.z * sn, vx = Vv.x * c - U.x * sn, vy = Vv.y * c - U.y * sn, vz = Vv.z * c - U.z * sn;
      set3(iPos, n, s.p.x, s.p.y, s.p.z); set3(iU, n, ux * size * s.sx, uy * size * s.sx, uz * size * s.sx); set3(iV, n, vx * size * s.sy, vy * size * s.sy, vz * size * s.sy);
      iInfo[n * 4] = s.shape; iInfo[n * 4 + 1] = k; iInfo[n * 4 + 2] = s.seed; iInfo[n * 4 + 3] = s.op; set3(iColor, n, s.color.r, s.color.g, s.color.b); iCover[n] = s.cover; n++;
    }
    g.commit(n);
  }
  return { emit, update, clear() { pool.reset(); g.commit(0); }, dispose: g.dispose, count: pool.count };
}
