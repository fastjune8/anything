// Web Audio 효과음: 총성·총기별 단계음은 arsenal_v3, 파일이 없으면 즉시 합성.
// 제작: tools/synth_weapon_bank.py. 단계 타이밍: weapons.json snd.reload / GLB reloadSounds.
import { AudioManager } from './audioManager.js';
import { MECH_FILES, WEAPON_MECH_FILES, FEEDBACK_FILES, SKILL_FILES, HIT_FILES } from './audioAssets.js';
const OWN_SOUND = new Set(['adrenaline', 'dash', 'backstep', 'slash', 'shove', 'stealth', 'fanning', 'grapple', 'sprint', 'fastreload', 'kunai']); // power() 에 전용 합성음이 있는 스킬
export { MECH_FILES, RELOAD_SOUNDS } from './audioAssets.js';

export class Sfx extends AudioManager {
  // 녹음 소리 한 번 재생. file 에 {n} 이 있으면 1..vars 중 하나를 고른다. 반환: 재생했는가 (아직 못 불러왔으면 false → 합성 소리)
  //   rate: 높낮이 (1 ± 흔들림), lp: 먹먹하게 할 차단 주파수 (멀거나 소음기)
  play(file, vol, pan = 0, { when = 0, vars = 1, rate = 1, jitter = 0.05, lp = 0, cut = 0 } = {}) {
    if (this.ctx?.state !== 'running' || !file || vol <= 0.001) return false;
    const buf = this.sample(file.includes('{n}') ? file.replace('{n}', 1 + Math.floor(Math.random() * vars)) : file);
    if (!buf) return false;
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = rate * (1 - jitter + Math.random() * 2 * jitter);
    const g = ctx.createGain(); g.gain.value = vol;
    let node = src; const nodes = [src, g];
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node = node.connect(f); nodes.push(f); }
    node.connect(g); nodes.push(this._out(g, pan)); this._track(src, nodes);
    const t0 = ctx.currentTime + when;
    src.start(t0);
    if (cut) { g.gain.setValueAtTime(vol, t0 + cut * 0.6); g.gain.linearRampToValueAtTime(0, t0 + cut); src.stop(t0 + cut + 0.02); } // 긴 꼬리는 잘라서 연사 때 뭉치지 않게
    return true;
  }
  _burst({ dur, type = 'lowpass', f, f2, q = 0.8, vol, pan = 0, when = 0, rate = 1 }) {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || vol <= 0.001) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.nbuf; src.loop = true; src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(f, t);
    if (f2) flt.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(flt).connect(g); const out = this._out(g, pan); this._track(src, [src, flt, g, out]);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  _tone({ f, f2, dur, vol, type = 'sine', pan = 0, when = 0 }) {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || vol <= 0.001) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); const out = this._out(g, pan); this._track(o, [o, g, out]);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // dist: 음원까지 거리(m). 멀수록 작고 먹먹하게
  shot(w, dist = 0, pan = 0, vol = 1) {
    if (!this.ctx) return;
    const s = w.snd, att = 1 / (1 + dist / 22), muffle = 1 / (1 + dist / 45);
    const v = s.vol * (this.route?.pos ? 1 : att) * vol, rate = .95 + Math.random() * .1;
    // 녹음 소리 (content/sounds): 쏠 때마다 변형·높낮이를 조금씩, 멀수록 작고 먹먹하게. 소음기는 낮고 먹먹하게
    const lp = Math.max(600, 16000 * muffle * muffle) * (w.quiet ? 0.14 : 1);
    if (this.play(s.file, v * 1.1, pan, { vars: s.vars || 1, lp, rate, jitter: 0 })) return;
    this._burst({ dur: 0.045, type: 'bandpass', f: s.f * 1.6 * muffle, q: 0.6, vol: v * 0.9, pan, rate });
    this._burst({ dur: s.dur, f: s.f * 2.2 * muffle, f2: 260, vol: v, pan, rate });
    this._tone({ f: s.thump * 1.6 * rate, f2: s.thump * 0.45 * rate, dur: 0.11, vol: v * 0.9, pan, rate });
    this._burst({ dur: s.dur * 4.5, f: 1100 * muffle, f2: 180, vol: v * 0.22, pan, rate, when: 0.03 });
  }

  mech(kind, vol = 1, pan = 0, when = 0, weaponId = null) {
    if (!this.ctx) return;
    const file = WEAPON_MECH_FILES[weaponId]?.[kind] || MECH_FILES[kind];
    if (this.play(file, vol * (kind === 'pump' ? 0.55 : 0.95), pan, { when, jitter: 0.04 })) return;
    const b = (f, d, v, w = 0, type = 'bandpass') => this._burst({ dur: d, type, f, q: 2.5, vol: v * vol, pan, when: when + w });
    switch (kind) {
      case 'cylopen': case 'coveropen': case 'eject': case 'magout': b(1400, 0.05, 0.35); b(700, 0.08, 0.25, 0.04); break;
      case 'cylload': case 'beltin': case 'cylclose': case 'coverclose': case 'magin': b(900, 0.06, 0.4); b(2600, 0.03, 0.3, 0.05); break;
      case 'boltback': case 'boltfwd': case 'slide': case 'hammer': case 'bolt': b(2200, 0.035, 0.4); b(1500, 0.05, 0.4, 0.09); break;
      case 'shell': b(1100, 0.05, 0.35); b(2400, 0.025, 0.2, 0.04); break;
      case 'pump': b(1300, 0.06, 0.45); b(1700, 0.06, 0.45, 0.16); break;
      case 'dry': b(3000, 0.02, 0.3); break;
      case 'draw': b(600, 0.09, 0.18, 0, 'lowpass'); b(2000, 0.03, 0.12, 0.08); break;
      default: b(1800, .05, .3); break;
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
  // 내가 맞혔을 때: 녹음된 피격음 + 묵직한 저음 '퍽' (처치면 더 깊게, 머리는 금속성 + 높은 '띵')
  hitmarker(head, kill = false) {
    const rate = 0.94 + Math.random() * 0.12;
    const file = head ? FEEDBACK_FILES.headshot : HIT_FILES[Math.floor(Math.random() * HIT_FILES.length)];
    const rec = this.play(file, head ? 0.8 : 0.9, 0, { rate, jitter: 0, cut: head ? 0.32 : 0.22, lp: head ? 3600 : 2800 }); // 높은 지글거림을 깎고 짧게 끊어 '퍽/탁'으로
    this._tone({ f: kill ? 150 : 190, f2: 55, dur: kill ? 0.16 : 0.1, vol: kill ? 0.5 : 0.32 });
    this._burst({ dur: 0.04, type: 'bandpass', f: 1800, q: 1.2, vol: 0.22 });
    if (head) { this._tone({ f: 2500, dur: 0.07, vol: 0.2, type: 'triangle' }); this._tone({ f: 3300, dur: 0.12, vol: 0.16, type: 'triangle', when: 0.04 }); }
    else if (!rec) this._tone({ f: 1700, dur: 0.07, vol: 0.22, type: 'triangle' });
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
  // 큰 스킬의 합성음 (녹음 파일이 생기면 SKILL_FILES 에 넣으면 그쪽을 쓴다)
  power(kind, pan = 0, vol = 1) {
    if (this.play(SKILL_FILES[kind], .6 * vol, pan)) return;
    const t = (f, f2, dur, v, type = 'sine', when = 0) => this._tone({ f, f2, dur, vol: v * vol, type, pan, when });
    const n = (f, f2, dur, v, type = 'bandpass', q = 1, when = 0) => this._burst({ f, f2, dur, vol: v * vol, type, q, pan, when });
    switch (kind) {
      case 'rail': t(2600, 90, .6, .3, 'sawtooth'); t(120, 32, .7, .8); n(7000, 900, .35, .5, 'highpass'); n(1800, 120, .9, .45, 'lowpass'); t(3400, 3000, .45, .1, 'square', .04); break;
      case 'slug': t(110, 34, .35, .85); n(1500, 90, .4, .75, 'lowpass'); n(4200, 1500, .08, .4); break;
      case 'flame': n(500, 2600, .22, .65, 'bandpass', .7); n(1700, 240, .85, .6, 'lowpass', .7, .08); t(90, 45, .5, .45); for (let i = 0; i < 6; i++) n(3200 + i * 240, 1500, .04, .2, 'bandpass', 4, .2 + i * .09); break;
      case 'burn': n(1300, 400, .45, .35, 'bandpass', .8); for (let i = 0; i < 4; i++) n(3000, 1700, .03, .22, 'bandpass', 5, .08 + i * .11); break;
      case 'lucky': t(140, 40, .3, .7); t(1800, 900, .25, .2, 'triangle'); t(2700, 2700, .35, .12, 'sine', .03); break;
      case 'spin': for (let i = 0; i < 12; i++) n(2600, 2000, .02, .3, 'bandpass', 6, i * i * .0062); break;
      case 'launch': t(180, 55, .18, .65); n(900, 150, .2, .55, 'lowpass'); n(2800, 900, .09, .25); break;
      case 'arm': t(300, 1300, .22, .2, 'sawtooth'); t(900, 1900, .16, .14, 'triangle', .14); break;
      case 'on': t(620, 620, .07, .2, 'square'); t(990, 990, .1, .2, 'square', .07); break;
      case 'off': t(880, 880, .07, .16, 'square'); t(520, 520, .1, .16, 'square', .07); break;
      case 'phase': t(220, 1500, .45, .25, 'triangle'); t(330, 2250, .45, .14, 'sine', .03); n(600, 6000, .5, .35, 'bandpass', 2); break;
      case 'knife': n(1200, 5200, .16, .45, 'bandpass', 2); t(2900, 2300, .18, .12, 'triangle'); for (let i = 0; i < 5; i++) n(3800, 3000, .02, .16, 'bandpass', 9, .06 + i * .05); break;
      case 'hooked': t(1500, 600, .12, .35, 'square'); t(90, 45, .28, .7, 'sine', .02); for (let i = 0; i < 7; i++) n(3300 - i * 220, 2000, .025, .3, 'bandpass', 9, .08 + i * .035); break;
      case 'knifemiss': t(2200, 1700, .09, .2, 'triangle'); n(4200, 2000, .08, .25, 'bandpass', 5); break;
      case 'brace': t(80, 40, .35, .7); n(700, 130, .25, .55, 'lowpass'); t(400, 800, .25, .12, 'sawtooth', .08); break;
      case 'unbrace': t(800, 300, .2, .12, 'sawtooth'); n(1100, 300, .14, .35, 'lowpass'); break;
      case 'barrage': t(180, 900, .35, .3, 'sawtooth'); n(900, 5000, .4, .35, 'bandpass', 2); break;
      // 스킬마다 다른 시전음 (시각 시그니처와 짝: sigfx.js). 모두 합성이라 녹음 파일이 SKILL_FILES 에 생기면 그쪽이 먼저다
      case 'adrenaline': t(70, 42, .14, .75); t(62, 38, .16, .65, 'sine', .17); t(260, 980, .45, .14, 'sawtooth', .06); n(900, 3800, .4, .2, 'bandpass', 2, .06); break; // 두근두근 + 치솟는 소리
      case 'dash': n(700, 5200, .14, .45, 'bandpass', 2); n(3200, 600, .22, .25, 'bandpass', 1.5, .05); t(150, 55, .12, .35); break; // 확 터지는 바람
      case 'backstep': n(4200, 700, .18, .4, 'bandpass', 2); t(520, 190, .14, .18, 'triangle'); t(110, 48, .1, .32, 'sine', .13); n(1200, 300, .08, .25, 'lowpass', 1, .13); break; // 뒤로 빠지고 착지
      case 'slash': n(1400, 6800, .11, .5, 'bandpass', 3); t(3300, 2500, .22, .12, 'triangle', .05); n(5200, 1800, .1, .3, 'highpass', 1, .12); t(180, 70, .08, .3); break; // 칼바람 + 쇳소리
      case 'shove': t(95, 34, .3, .85); n(750, 110, .26, .65, 'lowpass'); n(2600, 600, .07, .45); t(240, 90, .12, .25, 'square'); break; // 묵직한 충격
      case 'stealth': t(950, 190, .55, .17, 'sine'); n(5200, 700, .55, .22, 'bandpass', 4); t(1900, 420, .4, .08, 'triangle', .1); break; // 모습이 흐려진다
      case 'fanning': for (let i = 0; i < 6; i++) { n(2500, 1700, .025, .3, 'bandpass', 6, i * .07); t(190, 90, .05, .2, 'square', i * .07); } break; // 약실을 쓸어 넘기는 딸깍
      case 'grapple': t(1300, 380, .1, .3, 'square'); n(2600, 1100, .16, .35, 'bandpass', 2); t(105, 48, .12, .4, 'sine', .1); n(3400, 1400, .05, .3, 'bandpass', 6, .1); break; // 발사 + 박히는 소리
      case 'sprint': t(320, 760, .2, .14, 'triangle'); n(1500, 4200, .2, .25, 'bandpass', 2); for (let i = 0; i < 3; i++) n(4200, 2600, .015, .22, 'bandpass', 9, .05 + i * .05); break; // 지직 하는 가속
      case 'fastreload': n(4600, 2400, .04, .32, 'bandpass', 8); t(2300, 3300, .06, .14, 'square'); t(140, 70, .05, .2, 'sine', .03); break; // 철컥 하고 끼워 넣는 소리
      case 'kunai': n(1600, 4600, .1, .3, 'bandpass', 2); t(1900, 950, .08, .15, 'triangle'); break;
      default: t(850, 1500, .14, .14, 'triangle');
    }
  }
  skill(effect, pan = 0, vol = 1) {
    const big = { phase: 'phase', barrage: 'barrage', roulette: 'spin', slug: 'arm', incendiary: 'arm', railgun: 'arm', launcher: 'arm', brace: 'brace', burst: 'on', binary: 'on' }[effect]
      || (OWN_SOUND.has(effect) ? effect : null);
    if (big) { this.power(big, pan, vol); return; }
    if (effect === 'hookknife') return; // 던지는 소리는 단검 사건이 낸다
    if (this.play(SKILL_FILES[effect] || FEEDBACK_FILES.skill, .5 * vol, pan)) return;
    const f = effect === 'stealth' ? 420 : 850;
    this._tone({ f, f2: f * 1.8, dur: .14, vol: .14 * vol, type: 'triangle', pan });
    this.whoosh(pan, vol);
  }
  whoosh(pan, vol = 1) { this._burst({ dur: 0.12, type: 'bandpass', f: 3500, f2: 900, q: 3, vol: 0.2 * vol, pan }); }
}
