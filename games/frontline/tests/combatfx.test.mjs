// 실제 Three 객체로 재사용/만료/해제, Web Audio 대역으로 예약 취소와 노드 연결 해제를 확인.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWeaponVfx, createMuzzlePool } from '../client/js/weaponVfx.js';
import { createSkillVfx, SKILL_PROFILES, SKILL_COLORS } from '../client/js/skillVfx.js';
import { Sfx } from '../client/js/audio.js';
import { MECH_FILES } from '../client/js/audioAssets.js';
import skills from '../content/skills.json' with { type: 'json' };
const scene = new THREE.Scene(), a = new THREE.Vector3(), b = new THREE.Vector3(0, 1, -30), dir = b.clone().normalize();
const weapon = createWeaponVfx(scene, { capacity: 8 }), muzzle = createMuzzlePool(scene, { capacity: 4 }), skill = createSkillVfx(scene, { capacity: 5 });
for (let i = 0; i < 5; i++) skill.play('dash', a, dir);
const children = [...scene.children], geometries = scene.children.map(o => o.geometry), materials = scene.children.map(o => o.material);
const anchor = new THREE.Object3D();
for (let i = 0; i < 10000; i++) {
  weapon.tracer(a, b); weapon.impact(b, dir); muzzle.play(a, dir, 1, anchor);
  skill.play('dash', a, dir, i % 2 === 0);
  weapon.update(.001); muzzle.update(.001); skill.update(.001);
}
assert.ok(scene.children.every((o, i) => o === children[i] && o.geometry === geometries[i] && o.material === materials[i]));
assert.ok(weapon.stats().tracers <= 8 && weapon.stats().sparks.active <= 384 && skill.stats().active <= 5);
weapon.tracer(a, a); // 재사용 슬롯에 이전 긴 탄이 남지 않아야 한다.
weapon.update(1); muzzle.update(1); skill.update(1);
assert.equal(weapon.stats().tracers + weapon.stats().sparks.active + muzzle.stats().active + muzzle.stats().following + skill.stats().active, 0);
muzzle.play(a, dir); muzzle.update(.039); assert.equal(muzzle.stats().active, 1); muzzle.update(.022); assert.equal(muzzle.stats().active, 0);
assert.ok(scene.children.filter(o => o.isPointLight).every(o => o.intensity === 0));
for (const s of skills) assert.ok(SKILL_PROFILES[s.effect], s.id);
skill.play('launcher', a, dir, false); assert.ok(scene.children.some(o => o.material?.uniforms?.tint?.value.getHex() === SKILL_COLORS.enemy));
weapon.clear(); muzzle.clear(); skill.clear();
let disposed = 0; for (const o of scene.children) { o.geometry?.addEventListener('dispose', () => disposed++); o.material?.addEventListener('dispose', () => disposed++); }
weapon.dispose(); muzzle.dispose(); skill.dispose(); weapon.dispose(); assert.equal(scene.children.length, 0); assert.ok(disposed > 0);
console.log('✓ 10,000회 효과 재생: 고정 객체/용량, 만료, 피아 색, 참조·GPU 해제');

const param = () => ({ value: 0, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; } });
const nodes = [];
class Node {
  constructor() { this.connections = []; this.gain = param(); this.frequency = param(); this.Q = param(); this.pan = param(); this.playbackRate = param(); for (const a of ['X','Y','Z']) this[`position${a}`] = param(); nodes.push(this); }
  connect(n) { this.connections.push(n); return n; }
  disconnect() { this.connections.length = 0; }
  start(t) { this.started = t; }
  stop() { this.stopped = true; }
}
class Context {
  constructor() { this.state = 'suspended'; this.sampleRate = 1000; this.currentTime = 2; this.destination = new Node(); this.listener = {}; for (const k of ['position','forward','up']) for (const a of ['X','Y','Z']) this.listener[k+a] = param(); }
  createGain() { return new Node(); } createBufferSource() { return new Node(); } createPanner() { return new Node(); } createStereoPanner() { return new Node(); } createBiquadFilter() { return new Node(); } createOscillator() { return new Node(); }
  createDynamicsCompressor() { const n = new Node(); n.threshold = param(); n.ratio = param(); return n; }
  createBuffer(_c, len) { return { getChannelData: () => new Float32Array(len) }; }
  resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); } close() { this.state = 'closed'; return Promise.resolve(); }
  decodeAudioData() { return Promise.resolve({ duration: 1 }); }
}
const originalAC = globalThis.AudioContext, originalFetch = globalThis.fetch;
globalThis.AudioContext = Context;
let requests = 0;
globalThis.fetch = async () => { requests++; return { ok: false, status: 404 }; };
try {
  const audio = new Sfx(), input = new EventTarget(); audio.bindUnlock(input); input.dispatchEvent(new Event('keydown')); assert.equal(audio.ctx.state, 'running');
  const w = { snd: { file: 'sounds/missing.wav', f: 1000, vol: .7, thump: 120, dur: .15 } };
  for (let i = 0; i < 100; i++) audio.withVoice('remote', a, () => audio.shot(w));
  assert.ok(audio.voices.size <= 96); assert.ok(audio.stats().spatial > 0);
  assert.ok([...audio.voices].filter(v => v.source.buffer).every(v => v.source.playbackRate.value >= .95 && v.source.playbackRate.value <= 1.05));
  await audio.samples.get(w.snd.file).ready; assert.equal(requests, 1);
  audio.samples.set(w.snd.file, { buf: { duration: 1 } }); audio.shot(w);
  assert.ok([...audio.voices].some(v => v.source.buffer?.duration === 1));
  audio.stopAll(); assert.equal(audio.voices.size, 0);
  for (const k of Object.keys(MECH_FILES)) audio.withVoice('reload', null, () => audio.mech(k, 1, 0, 3));
  assert.ok(audio.voices.size > 0);
  const scheduled = [...audio.voices]; audio.stopGroup('reload');
  assert.equal(audio.voices.size, 0); assert.ok(scheduled.every(v => v.source.stopped && v.nodes.every(n => !n || !n.connections.length)));
  audio.hitmarker(true); audio.skill('dash');
  for (const v of [...audio.voices]) v.source.onended(); assert.equal(audio.voices.size, 0);
  audio.updateListener(a, dir, new THREE.Vector3(0, 1, 0)); assert.equal(audio.ctx.listener.forwardZ.value, dir.z);
  const ctx = audio.ctx; audio.dispose(); audio.dispose(); input.dispatchEvent(new Event('pointerdown'));
  assert.equal(ctx.state, 'closed'); assert.equal(audio.ctx, null); assert.equal(audio.samples.size, 0);
  assert.ok(nodes.every(n => n.connections.length === 0));
  console.log('✓ 음원 실패/버퍼 재생, 0.95~1.05 피치, 노드 상한·종료, 예약 장전 취소, 3D 청취자, dispose');
} finally { globalThis.AudioContext = originalAC; globalThis.fetch = originalFetch; }
