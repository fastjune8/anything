// 음원 불러오기 재시도 시험: 한 번 실패해도 영구히 합성음에 머물지 않는다
import { check, failed } from './helpers.mjs';
import { AudioManager } from '../client/js/audioManager.js';

let calls = 0, ok = false;
globalThis.fetch = async () => { calls++; if (!ok) throw new Error('timeout'); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
const m = new AudioManager();
m.ctx = { decodeAudioData: async () => ({ fake: 1 }) }; m.loads = new Set();
const wait = ms => new Promise(r => setTimeout(r, ms));
const realNow = performance.now.bind(performance); let skew = 0; performance.now = () => realNow() + skew;

check(m.sample('a.wav') === null, '처음엔 아직 없다 (합성음)');
await wait(20);
check(m.sample('a.wav') === null && calls === 1, '실패 직후에는 바로 다시 요청하지 않는다', String(calls));
ok = true; skew += 5000;
m.sample('a.wav'); await wait(20);
check(calls === 2 && m.sample('a.wav')?.fake === 1, '시간이 지나 다시 시도하면 녹음 소리를 얻는다', String(calls));
ok = false; const n = new AudioManager(); n.ctx = m.ctx; n.loads = new Set();
for (let i = 0; i < 10; i++) { n.sample('b.wav'); await wait(10); skew += 5000; }
check(calls - 2 === 4, '계속 실패하면 4번에서 포기한다', String(calls - 2));
process.exit(failed() ? 1 : 0);
