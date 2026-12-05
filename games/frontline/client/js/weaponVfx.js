// 자주 나는 전투 효과. 모든 THREE 객체·입자 슬롯은 초기화 때만 만든다.
import * as THREE from 'three';

export function createParticlePool(scene, capacity = 384) {
  const positions = new Float32Array(capacity * 3), colors = new Float32Array(capacity * 3), alpha = new Float32Array(capacity);
  const geometry = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', positions, 3], ['color', colors, 3], ['alpha', alpha, 1]]) geometry.setAttribute(name, new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
  const attributes = Object.values(geometry.attributes);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { pixels: { value: 500 } },
    vertexShader: `attribute vec3 color; attribute float alpha; varying vec3 vColor; varying float vAlpha; uniform float pixels;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(pixels*.045/max(.1,-p.z),1.,18.);vColor=color;vAlpha=alpha;}`,
    fragmentShader: `varying vec3 vColor; varying float vAlpha;
      void main(){float a=(1.-smoothstep(.1,.5,length(gl_PointCoord-.5)))*vAlpha;if(a<.005)discard;gl_FragColor=vec4(vColor,a);}`,
  });
  const points = new THREE.Points(geometry, material), viewport = new THREE.Vector2(), color = new THREE.Color();
  points.frustumCulled = false; points.visible = false; scene.add(points);
  points.onBeforeRender = (renderer, _scene, camera) => { renderer.getDrawingBufferSize(viewport); material.uniforms.pixels.value = viewport.y * camera.projectionMatrix.elements[5] * .5; };
  const slots = Array.from({ length: capacity }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, gravity: 0 }));
  let next = 0, disposed = false;
  function emit(pos, dir, tint = 0xffbb65, count = 8, speed = 5, life = .25, gravity = 9) {
    if (disposed) return;
    color.setHex(tint);
    for (let n = 0; n < count; n++) {
      const i = next; next = (next + 1) % capacity;
      const p = slots[i]; p.x = pos.x; p.y = pos.y; p.z = pos.z;
      p.vx = (Math.random() - .5 + dir.x * .6) * speed;
      p.vy = (Math.random() - .3 + dir.y * .6) * speed;
      p.vz = (Math.random() - .5 + dir.z * .6) * speed;
      p.life = p.max = life * (.8 + Math.random() * .4); p.gravity = gravity;
      colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
    }
  }
  function update(dt) {
    let active = 0;
    for (let i = 0; i < capacity; i++) {
      const p = slots[i]; p.life = Math.max(0, p.life - dt); alpha[i] = p.life / p.max;
      if (!p.life) continue;
      active++; p.vy -= p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      positions[i * 3] = p.x; positions[i * 3 + 1] = p.y; positions[i * 3 + 2] = p.z;
    }
    points.visible = active > 0;
    for (const a of attributes) a.needsUpdate = true;
  }
  function clear() { for (const p of slots) p.life = 0; alpha.fill(0); points.visible = false; next = 0; }
  function dispose() { if (disposed) return; clear(); scene.remove(points); geometry.dispose(); material.dispose(); disposed = true; }
  return { emit, update, clear, dispose, stats: () => ({ capacity, active: slots.reduce((n, p) => n + (p.life > 0), 0) }) };
}

export function createWeaponVfx(scene, { capacity = 64 } = {}) {
  const geometry = new THREE.BoxGeometry(1, 1, 1), target = new THREE.Vector3();
  const tracers = Array.from({ length: capacity }, () => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffdca0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    m.visible = false; m.frustumCulled = false; scene.add(m);
    return { m, a: new THREE.Vector3(), d: new THREE.Vector3(), len: 0, age: 0, life: 0 };
  });
  const sparks = createParticlePool(scene);
  let next = 0, disposed = false;
  function tracer(a, b) {
    if (disposed) return;
    const t = tracers[next]; next = (next + 1) % capacity;
    t.m.visible = false; t.life = 0; t.a.copy(a); t.d.copy(b).sub(a); t.len = t.d.length();
    if (t.len < .01) return;
    t.d.divideScalar(t.len); t.age = 0; t.life = Math.min(.22, t.len / 650 + .045);
    t.m.material.opacity = .85;
  }
  function update(dt) {
    if (disposed) return;
    for (const t of tracers) {
      if (!t.life) continue;
      t.age += dt;
      if (t.age >= t.life) { t.life = 0; t.m.visible = false; continue; }
      const head = Math.min(t.len, t.age * 650 + 1), tail = Math.max(0, head - 9), length = head - tail;
      t.m.position.copy(t.a).addScaledVector(t.d, tail + length / 2);
      t.m.lookAt(target.copy(t.m.position).add(t.d)); t.m.scale.set(.022, .022, length);
      t.m.material.opacity = .85 * (1 - t.age / t.life); t.m.visible = true;
    }
    sparks.update(dt);
  }
  function clear() { for (const t of tracers) { t.life = 0; t.m.visible = false; } sparks.clear(); next = 0; }
  function dispose() { if (disposed) return; clear(); for (const t of tracers) { scene.remove(t.m); t.m.material.dispose(); } geometry.dispose(); sparks.dispose(); disposed = true; }
  return { tracer, impact: sparks.emit, update, clear, dispose, stats: () => ({ tracers: tracers.filter(t => t.life > 0).length, capacity, sparks: sparks.stats() }) };
}

// 총구 불꽃: 텍스처 없이 방사형 별 셰이더. 40~60ms 뒤 빛·참조도 함께 반환한다.
export function createMuzzlePool(scene, { capacity = 24, onTop = false, lights = 4 } = {}) {
  const geometry = new THREE.PlaneGeometry(1, 1), target = new THREE.Vector3();
  const lightPool = Array.from({ length: lights }, () => { const light = new THREE.PointLight(0xffb060, 0, 9, 2); scene.add(light); return { light, life: 0, max: 1 }; });
  let lightNext = 0;
  const pool = Array.from({ length: capacity }, () => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: !onTop, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { fade: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vUv; uniform float fade; void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float ray=pow(abs(cos(atan(p.y,p.x)*3.)),14.);float a=(1.-smoothstep(.06,.24+ray*.72,r))*fade;if(a<.005)discard;gl_FragColor=vec4(1.,.65+.35*(1.-r),.2+.8*(1.-r),a);}`,
    });
    const mesh = new THREE.Mesh(geometry, material); mesh.visible = false; mesh.renderOrder = 9; mesh.frustumCulled = false; scene.add(mesh);
    return { mesh, life: 0, max: 1, follow: null, angle: 0 };
  });
  let next = 0, disposed = false;
  function place(p) {
    if (p.follow) { p.follow.getWorldPosition(p.mesh.position); p.follow.getWorldQuaternion(p.mesh.quaternion); p.mesh.rotateZ(p.angle); }

  }
  function play(pos, dir, scale = 1, follow = null) {
    if (disposed) return false;
    const p = pool[next]; next = (next + 1) % capacity;
    p.follow = follow; p.life = p.max = .04 + Math.random() * .02; p.angle = (Math.random() - .5) * .8;
    p.mesh.scale.setScalar(.5 * scale * (.9 + Math.random() * .2));
    if (!follow) { p.mesh.position.copy(pos); p.mesh.lookAt(target.copy(pos).add(dir)); p.mesh.rotateZ(p.angle); }
    place(p); p.mesh.visible = true; p.mesh.material.uniforms.fade.value = 1;
    if (lightPool.length) { const l = lightPool[lightNext]; lightNext = (lightNext + 1) % lightPool.length; l.life = l.max = p.max; l.light.position.copy(p.mesh.position); l.light.intensity = 35; }
    return true;
  }
  function update(dt) {
    for (const l of lightPool) { l.life = Math.max(0, l.life - dt); l.light.intensity = 35 * l.life / l.max; }
    for (const p of pool) {
      if (!p.life) continue;
      p.life = Math.max(0, p.life - dt);
      if (!p.life) { p.mesh.visible = false; p.follow = null; continue; }
      place(p); p.mesh.material.uniforms.fade.value = p.life / p.max;

    }
  }
  function clear() { for (const p of pool) { p.life = 0; p.follow = null; p.mesh.visible = false; } for (const l of lightPool) { l.life = 0; l.light.intensity = 0; } next = 0; }
  function dispose() { if (disposed) return; clear(); for (const p of pool) { scene.remove(p.mesh); p.mesh.material.dispose(); } for (const l of lightPool) { scene.remove(l.light); l.light.dispose(); } geometry.dispose(); disposed = true; }
  return { play, update, clear, dispose, stats: () => ({ capacity, active: pool.filter(p => p.life > 0).length, following: pool.filter(p => p.follow).length }) };
}
