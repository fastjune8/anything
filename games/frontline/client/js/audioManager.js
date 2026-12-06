import { report } from './diagnostics.js';
// Web Audio 공통 수명: AudioBuffer 캐시, one-shot 노드 정리, 취소 그룹, 실제 3D 공간 음향.
// AudioBufferSourceNode는 API상 재사용 불가. 버퍼는 공유하고 노드는 종료 때 즉시 disconnect한다.
const LOAD_MS = 20000, RETRY_MS = 4000, RETRY_MAX = 4; // 음원 한 번 불러오는 제한 시간 · 실패 뒤 다시 시도까지 · 최대 시도 횟수
export class AudioManager {
  constructor() {
    this.ctx = null; this.volume = .6; this.samples = new Map(); this.voices = new Set();
    this.route = null; this.maxVoices = 96; this.disposed = false; this.unbind = null;
  }
  init() {
    if (this.disposed) return;
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC(); this.loads = new Set();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 6;
    this.master.connect(this.comp).connect(ctx.destination);
    this.nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.nbuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  bindUnlock(target) {
    this.unbind?.();
    const unlock = () => { if (!this.ctx || this.ctx.state !== 'running') this.init(); };
    target.addEventListener('pointerdown', unlock, true); target.addEventListener('keydown', unlock, true);
    this.unbind = () => { target.removeEventListener('pointerdown', unlock, true); target.removeEventListener('keydown', unlock, true); };
  }
  // 녹음 소리를 돌려준다 (아직 못 불러왔으면 null → 합성 폴백). 불러오기에 실패해도(시간 초과·일시적 오류) 영구히 합성음에 머물지 않게
  // RETRY_MS 뒤 다음 재생 때 다시 시도한다 (최대 RETRY_MAX 번). 첫 입력에 음원 수십 개를 한꺼번에 요청하므로 느린 접속에서는 일부가 시간 초과된다
  sample(file, playing = true) {
    if (!this.ctx || !file || this.disposed) return null;
    let entry = this.samples.get(file);
    if (entry && !entry.buf && entry.failedAt && entry.tries < RETRY_MAX && performance.now() - entry.failedAt > RETRY_MS) { entry.failedAt = 0; entry.ready = this._load(file, entry); }
    if (!entry) {
      entry = { buf: null, ready: null, failedAt: 0, tries: 0 }; this.samples.set(file, entry);
      entry.ready = this._load(file, entry);
    }
    if (playing && !entry.buf) this.fallbacks = (this.fallbacks || 0) + 1; // 재생하려 했는데 아직 없다 → 호출한 쪽이 합성음으로 대체한다 (진단에서 센다. 미리 받기는 세지 않는다)
    return entry.buf;
  }
  _load(file, entry) {
    const ctx = this.ctx; entry.tries++;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), LOAD_MS);
    const request = { controller, timer }; this.loads.add(request);
    return fetch(`/content/${file}`, { signal: controller.signal }).then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    }).then(b => ctx.decodeAudioData(b)).then(buf => { if (!this.disposed && this.ctx === ctx) entry.buf = buf; })
      .catch(e => { entry.failedAt = performance.now(); entry.error = e?.name === 'AbortError' ? '시간 초과' : String(e?.message || e); if (entry.tries >= RETRY_MAX) report('audio-load-failed', `${file} (${entry.error})`); }) // 없는/깨진 음원은 합성 폴백. 몇 번 더 시도하고 그래도 안 되면 포기(+진단에 기록)
      .finally(() => { clearTimeout(timer); this.loads.delete(request); });
  }
  preload(file, vars = 1) {
    if (!file) return;
    for (let i = 1; i <= Math.max(1, vars); i++) { this.sample(file.replace('{n}', i), false); if (!file.includes('{n}')) break; }
  }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = this.volume; }
  withVoice(group, pos, play) {
    const previous = this.route; this.route = { group, pos };
    try { return play(); } finally { this.route = previous; }
  }
  _out(node, pan) {
    const pos = this.route?.pos;
    if (pos) {
      const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
      p.refDistance = 8; p.maxDistance = 120; p.rolloffFactor = 1;
      p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
      node.connect(p).connect(this.master); return p;
    }
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p).connect(this.master); return p;
    }
    node.connect(this.master); return null;
  }
  _track(source, nodes) {
    if (this.voices.size >= this.maxVoices) this._stop(this.voices.values().next().value);
    const voice = { source, nodes, group: this.route?.group };
    source.onended = () => this._release(voice); this.voices.add(voice);
  }
  _release(v) {
    if (!this.voices.delete(v)) return;
    v.source.onended = null;
    for (const n of v.nodes) n?.disconnect();
  }
  _stop(v) { try { v.source.stop(); } catch { /* 이미 종료 */ } this._release(v); }
  stopGroup(group) { for (const v of this.voices) if (v.group === group) this._stop(v); }
  stopAll() { for (const v of this.voices) this._stop(v); }
  updateListener(pos, forward, up) {
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) {
      for (const [axis, k] of [['X', 'x'], ['Y', 'y'], ['Z', 'z']]) {
        l[`position${axis}`].setValueAtTime(pos[k], t); l[`forward${axis}`].setValueAtTime(forward[k], t); l[`up${axis}`].setValueAtTime(up[k], t);
      }
    } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z); }
  }
  suspend() { this.stopAll(); if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {}); }
  dispose() {
    if (this.disposed) return;
    this.disposed = true; this.unbind?.(); this.unbind = null; if (this.loads) { for (const r of this.loads) { clearTimeout(r.timer); r.controller.abort(); } this.loads.clear(); }
    this.stopAll(); this.samples.clear();
    this.master?.disconnect(); this.comp?.disconnect(); this.nbuf = null;
    const ctx = this.ctx; this.ctx = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
  }
  stats() {
    const all = [...this.samples], loaded = all.filter(([, e]) => e.buf).length;
    const failed = all.filter(([, e]) => !e.buf && e.failedAt && e.tries >= RETRY_MAX).map(([f, e]) => `${f} (${e.error})`);
    return { state: this.ctx?.state || '없음', voices: this.voices.size, spatial: [...this.voices].filter(v => v.nodes.some(n => n?.panningModel)).length, samples: this.samples.size, loaded, pending: all.filter(([, e]) => !e.buf && !(e.failedAt && e.tries >= RETRY_MAX)).length, failed, fallbacks: this.fallbacks || 0 };
  }
}
