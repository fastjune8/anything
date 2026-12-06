// 스킬 연출만 담당. 판정·쿨타임은 shared/sim에 남긴다. 피아 색은 호출자가 정한다.
import * as THREE from 'three';
import { createParticlePool } from './weaponVfx.js';

export const SKILL_COLORS = { ally: 0x45d9ff, enemy: 0xff583d };
export const SKILL_PROFILES = {
  dash: 'trail', slash: 'slash', backstep: 'trail', sprint: 'trail', kickback: 'trail', momentum: 'trail',
  adrenaline: 'aura', overheat: 'aura', stealth: 'aura', fastreload: 'aura', phase: 'aura', brace: 'aura',
  launcher: 'burst', shove: 'burst', bleed: 'burst', fanning: 'burst', bang: 'burst', barrage: 'burst', binary: 'burst', burst: 'burst', roulette: 'burst', incendiary: 'burst', hookknife: 'burst',
  charge: 'beam', grapple: 'beam', kunai: 'beam', slug: 'beam', railgun: 'beam',
};
export function createSkillVfx(scene, { capacity = 32 } = {}) {
  const ring = new THREE.RingGeometry(.78, 1, 48), arc = new THREE.RingGeometry(.78, 1, 36, 1, 0, Math.PI * 1.25);
  const beam = new THREE.CylinderGeometry(.035, .09, 1, 6, 1, true);
  const aura = new THREE.CylinderGeometry(.82, 1, 1.9, 24, 1, true), up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  const particles = createParticlePool(scene, 256);
  const slots = Array.from({ length: capacity }, () => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { tint: { value: new THREE.Color() }, progress: { value: 0 }, mode: { value: 0 }, seed: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vLocal; void main(){vUv=uv;vLocal=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 tint; uniform float progress; uniform float mode; uniform float seed; varying vec2 vUv; varying vec3 vLocal;
        float hash(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
        void main(){float a;
          if(mode<.5){float an=atan(vLocal.y,vLocal.x),r=length(vLocal.xy);float broken=noise(vec2(an*4.+seed,seed))*.65+noise(vec2(an*13.,r*9.+seed))*.35;
            float edge=smoothstep(.78,.97,r)*(1.-smoothstep(.97,1.,r));a=edge*smoothstep(.34+progress*.5,.62+progress*.4,broken);}
          else if(mode<1.5){float column=noise(vec2(vUv.x*46.+seed,seed)),flow=noise(vec2(vUv.x*46.,vUv.y*3.-progress*7.+seed));
            a=smoothstep(.62,.86,column)*smoothstep(.35,.8,flow)*sin(vUv.y*3.14159)*.8;}
          else{float n=noise(vec2(vUv.y*17.+seed,vUv.x*5.));a=smoothstep(progress*.9-.1,progress*.9+.25,n)*(1.-vUv.y*.35);}
          a*=1.-progress;if(a<.01)discard;gl_FragColor=vec4(mix(tint,vec3(1.),a*.35),a*.7);}`,
    });
    const mesh = new THREE.Mesh(ring, material); mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
    return { mesh, age: 0, life: 0, scale: 1, shape: '', length: 1 };
  });
  let next = 0, disposed = false;
  function play(effect, pos, dir, ally = true, scale = 1, length = 3) {
    if (disposed || !SKILL_PROFILES[effect]) return false;
    const s = slots[next]; next = (next + 1) % capacity;
    s.shape = SKILL_PROFILES[effect]; s.scale = scale; s.length = length; s.age = 0; s.life = effect === 'stealth' ? .2 : .4;
    const m = s.mesh, tint = ally ? SKILL_COLORS.ally : SKILL_COLORS.enemy;
    m.material.uniforms.tint.value.setHex(tint); m.material.uniforms.progress.value = 0; m.material.uniforms.seed.value = Math.random() * 30;
    m.material.uniforms.mode.value = s.shape === 'aura' ? 1 : s.shape === 'beam' || s.shape === 'trail' ? 2 : 0;
    m.position.copy(pos); m.rotation.set(0, 0, 0);
    direction.copy(dir); if (direction.lengthSq() < .0001) direction.set(0, 0, -1); direction.normalize();
    if (s.shape === 'beam' || s.shape === 'trail') {
      m.geometry = beam; m.quaternion.setFromUnitVectors(up, direction);
      if (s.shape === 'trail') m.position.addScaledVector(direction, -length / 2);
      else m.position.addScaledVector(direction, length / 2);
      m.scale.set(scale, length, scale);
    } else if (s.shape === 'aura') { m.geometry = aura; m.scale.set(.55 * scale, .85 * scale, .55 * scale); }
    else { m.geometry = s.shape === 'slash' ? arc : ring; m.rotation.x = -Math.PI / 2; m.scale.setScalar(.4 * scale); }
    m.visible = true;
    particles.emit(pos, direction, tint, effect === 'stealth' ? 4 : 14, 4 * scale, .32, 0);
    return true;
  }
  function update(dt) {
    if (disposed) return;
    for (const s of slots) {
      if (!s.life) continue;
      s.age += dt; const k = Math.min(1, s.age / s.life);
      if (k === 1) { s.life = 0; s.mesh.visible = false; continue; }
      s.mesh.material.uniforms.progress.value = k;
      if (s.shape === 'burst' || s.shape === 'slash') s.mesh.scale.setScalar(s.scale * (.4 + k * 2));
      if (s.shape === 'slash') s.mesh.rotation.z += dt * 6;
    }
    particles.update(dt);
  }
  function clear() { for (const s of slots) { s.life = 0; s.mesh.visible = false; } particles.clear(); next = 0; }
  function dispose() { if (disposed) return; clear(); for (const s of slots) { scene.remove(s.mesh); s.mesh.material.dispose(); } for (const g of [ring, arc, beam, aura]) g.dispose(); particles.dispose(); disposed = true; }
  return { play, update, clear, dispose, trail: particles.emit, stats: () => ({ capacity, active: slots.filter(s => s.life > 0).length, particles: particles.stats() }) };
}
