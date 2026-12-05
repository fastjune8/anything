// Web Audio 효과음: 대부분 합성, 총소리는 snd.file 이 있으면 녹음 파일(content/sounds) 재생
// 기계음 파일 (tools/synth_weapons.py V.2: 짧은 공진 딸깍·둔한 턱·마찰. 펌프는 산탄총 녹음에서 떼어 낸 것)
//   무기별 장전 순서는 weapons.json snd.reload (진행도 t 에 소리 k). 아래 이름이 k 로 쓸 수 있는 소리다
// V.3: 사용자가 준 녹음에서 떼어 낸 것 (임시, tools/cut_recorded_sounds.py). 녹음에 없는 산탄 넣기만 합성 V.2
// V.4: 먹먹하던 소리를 선명하게 보정한 것 (tools/brighten_mech.py). 나머지는 V.3 그대로
const BRIGHT = new Set(['magout', 'magin', 'bolt', 'boltback', 'boltfwd', 'cylload', 'beltin', 'shell']);
const M = k => `sounds/mech_${k}_v_${BRIGHT.has(k) ? 4 : 3}.wav`;
export const MECH_FILES = {
  magout: M('magout'), magin: M('magin'), bolt: M('bolt'), boltback: M('boltback'), boltfwd: M('boltfwd'), slide: M('slide'),
  cylopen: M('cylopen'), eject: M('eject'), cylload: M('cylload'), cylclose: M('cylclose'), hammer: M('hammer'),
  coveropen: M('coveropen'), coverclose: M('coverclose'), beltin: M('beltin'),
  shell: M('shell'), pump: 'sounds/sg_pump_v_1.wav', dry: M('dry'), draw: M('draw'),
};
// 장전 소리 순서가 없는 무기의 기본값
export const RELOAD_SOUNDS = [{ t: 0.15, k: 'magout' }, { t: 0.62, k: 'magin' }, { t: 0.88, k: 'bolt' }];

export class Sfx {
  constructor() { this.ctx = null; this.volume = 0.6; this.samples = new Map(); }

  // 녹음 파일을 한 번만 불러온다 (불러오는 중·실패면 null → 합성 소리)
  sample(file) {
    if (!this.ctx || !file) return null;
    let s = this.samples.get(file);
    if (!s) {
      s = { buf: null }; this.samples.set(file, s);
      fetch(`/content/${file}`).then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b)).then(buf => { s.buf = buf; }).catch(() => console.warn(`[소리] ${file} 을 불러오지 못해 합성 소리를 씁니다`));
    }
    return s.buf;
  }

  // 녹음 소리 한 번 재생. file 에 {n} 이 있으면 1..vars 중 하나를 고른다. 반환: 재생했는가 (아직 못 불러왔으면 false → 합성 소리)
  //   rate: 높낮이 (1 ± 흔들림), lp: 먹먹하게 할 차단 주파수 (멀거나 소음기)
  play(file, vol, pan = 0, { when = 0, vars = 1, rate = 1, jitter = 0.05, lp = 0 } = {}) {
    if (!this.ctx || !file || vol <= 0.001) return false;
    const buf = this.sample(file.includes('{n}') ? file.replace('{n}', 1 + Math.floor(Math.random() * vars)) : file);
    if (!buf) return false;
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = rate * (1 - jitter + Math.random() * 2 * jitter);
    const g = ctx.createGain(); g.gain.value = vol;
    let node = src;
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node = node.connect(f); }
    node.connect(g); this._out(g, pan);
    src.start(ctx.currentTime + when);
    return true;
  }
  // 미리 불러 두기 ({n} 변형까지)
  preload(file, vars = 1) {
    if (!file) return;
    if (!file.includes('{n}')) { this.sample(file); return; }
    for (let i = 1; i <= vars; i++) this.sample(file.replace('{n}', i));
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.nbuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.nbuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  _out(node, pan) {
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p).connect(this.master);
    } else node.connect(this.master);
  }

  _burst({ dur, type = 'lowpass', f, f2, q = 0.8, vol, pan = 0, when = 0 }) {
    const ctx = this.ctx; if (!ctx || vol <= 0.001) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.nbuf; src.loop = true;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(f, t);
    if (f2) flt.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(flt).connect(g); this._out(g, pan);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  _tone({ f, f2, dur, vol, type = 'sine', pan = 0, when = 0 }) {
    const ctx = this.ctx; if (!ctx || vol <= 0.001) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); this._out(g, pan);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // dist: 음원까지 거리(m). 멀수록 작고 먹먹하게
  shot(w, dist = 0, pan = 0, vol = 1) {
    if (!this.ctx) return;
    const s = w.snd, att = 1 / (1 + dist / 22), muffle = 1 / (1 + dist / 45);
    const v = s.vol * att * vol;
    // 녹음 소리 (content/sounds): 쏠 때마다 변형·높낮이를 조금씩, 멀수록 작고 먹먹하게. 소음기는 낮고 먹먹하게
    const lp = Math.max(600, 16000 * muffle * muffle) * (w.quiet ? 0.14 : 1);
    if (this.play(s.file, v * 1.1, pan, { vars: s.vars || 1, lp, rate: w.quiet ? 1.08 : 1 })) return;
    this._burst({ dur: 0.045, type: 'bandpass', f: s.f * 1.6 * muffle, q: 0.6, vol: v * 0.9, pan });
    this._burst({ dur: s.dur, f: s.f * 2.2 * muffle, f2: 260, vol: v, pan });
    this._tone({ f: s.thump * 1.6, f2: s.thump * 0.45, dur: 0.11, vol: v * 0.9, pan });
    this._burst({ dur: s.dur * 4.5, f: 1100 * muffle, f2: 180, vol: v * 0.22, pan, when: 0.03 });
  }

  mech(kind, vol = 1, pan = 0, when = 0) {
    if (!this.ctx) return;
    if (this.play(MECH_FILES[kind], vol * (kind === 'pump' ? 0.55 : 0.95), pan, { when, jitter: 0.04 })) return; // 녹음(합성 제작) 기계음, 없으면 아래 합성
    const b = (f, d, v, w = 0, type = 'bandpass') => this._burst({ dur: d, type, f, q: 2.5, vol: v * vol, pan, when: when + w });
    switch (kind) {
      case 'magout': b(1400, 0.05, 0.35); b(700, 0.08, 0.25, 0.04); break;
      case 'magin': b(900, 0.06, 0.4); b(2600, 0.03, 0.3, 0.05); break;
      case 'bolt': b(2200, 0.035, 0.4); b(1500, 0.05, 0.4, 0.09); break;
      case 'shell': b(1100, 0.05, 0.35); b(2400, 0.025, 0.2, 0.04); break;
      case 'pump': b(1300, 0.06, 0.45); b(1700, 0.06, 0.45, 0.16); break;
      case 'dry': b(3000, 0.02, 0.3); break;
      case 'draw': b(600, 0.09, 0.18, 0, 'lowpass'); b(2000, 0.03, 0.12, 0.08); break;
    }
  }

  step(vol = 1, pan = 0) {
    this._burst({ dur: 0.07, f: 420 + Math.random() * 160, f2: 120, vol: 0.22 * vol, pan });
    this._burst({ dur: 0.03, type: 'highpass', f: 2500, vol: 0.03 * vol, pan });
  }
  land(vol = 1, pan = 0) { this._burst({ dur: 0.12, f: 380, f2: 90, vol: 0.4 * vol, pan }); }

  impact(dist, pan, vol = 1) {
    this._burst({ dur: 0.05, type: 'bandpass', f: 2600 + Math.random() * 1500, q: 1.5, vol: 0.25 * vol / (1 + dist / 10), pan });
  }
  powerFault(dist=0,pan=0) {
    const vol=.18/(1+dist/8);
    for(const when of [0,.07,.16])this._burst({dur:.09,type:'highpass',f:1700,f2:500,q:1.2,vol,pan,when});
    this._tone({f:240,f2:45,dur:.35,vol:vol*.4,type:'sawtooth',pan});
  }
  glassBreak(dist=0,pan=0) {
    const v=.38/(1+dist/12);
    // Initial crack, brittle high-frequency spray, then falling fragment tinkles.
    this._burst({dur:.065,type:'highpass',f:2800,vol:v,pan});
    this._burst({dur:.28,type:'bandpass',f:5600,f2:1900,q:.55,vol:v*.65,pan,when:.025});
    for(let i=0;i<7;i++) {
      const f=2400+i*610;
      this._tone({f,f2:f*.72,dur:.07+i*.014,vol:v*(.16-i*.013),type:'triangle',pan,when:.05+i*.055});
    }
    this._burst({dur:.22,type:'highpass',f:3700,vol:v*.16,pan,when:.27});
  }
  hitmarker(head) {
    this._tone({ f: head ? 2500 : 1700, dur: 0.07, vol: 0.22, type: 'triangle' });
    if (head) this._tone({ f: 3300, dur: 0.12, vol: 0.16, type: 'triangle', when: 0.04 });
  }
  kill() {
    this._tone({ f: 880, dur: 0.12, vol: 0.2, type: 'triangle' });
    this._tone({ f: 1320, dur: 0.22, vol: 0.2, type: 'triangle', when: 0.1 });
  }
  hurt() {
    this._tone({ f: 110, f2: 55, dur: 0.18, vol: 0.55 });
    this._burst({ dur: 0.09, f: 700, f2: 200, vol: 0.3 });
  }
  boom(dist = 0, pan = 0) { // 유탄 폭발
    const k = 1 / (1 + dist / 18);
    this._burst({ dur: 0.9, f: 900, f2: 60, vol: 0.9 * k, pan });
    this._tone({ f: 70, f2: 30, dur: 0.6, vol: 0.7 * k, pan });
  }
  whoosh(pan, vol = 1) { this._burst({ dur: 0.12, type: 'bandpass', f: 3500, f2: 900, q: 3, vol: 0.2 * vol, pan }); }
}
