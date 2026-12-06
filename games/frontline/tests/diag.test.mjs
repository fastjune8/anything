// 진단 시험: 이번에 원인 찾기가 오래 걸렸던 경우들을 잡아내는가
//   ① 서버를 켠 뒤 설정 파일이 바뀌었는데 재시작이 안 됨  ② 서버와 화면의 규칙 값이 다름  ③ 음원 불러오기 실패가 조용히 묻힘
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, failed, startServer } from './helpers.mjs';
import { createContentWatch } from '../server/diag.js';
import { simFingerprint, fingerprintDiff, fnv } from '../shared/fingerprint.js';
import { checkSim, report, issueList, diagReport } from '../client/js/diagnostics.js';
import { AudioManager } from '../client/js/audioManager.js';
import { SKILLS } from '../shared/skills.js';
import { WEAPONS } from '../shared/weapons.js';
import { MODES } from '../shared/modes.js';

console.log('[설정 파일이 서버를 켠 뒤 바뀜]');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-'));
  fs.writeFileSync(path.join(dir, 'skills.json'), '[{"id":"a","dur":1.2}]'); fs.writeFileSync(path.join(dir, 'weapons.json'), '[]');
  let t = 0; const w = createContentWatch(dir, { ttlMs: 0, now: () => t++ });
  check(w.state().stale.length === 0, '켠 직후에는 바뀐 파일이 없다');
  fs.writeFileSync(path.join(dir, 'skills.json'), '[{"id":"a","dur":6.2}]');
  check(w.state().stale.join() === 'skills.json', '파일이 바뀌면 stale 로 이름이 나온다', JSON.stringify(w.state().stale));
  fs.writeFileSync(path.join(dir, 'extra.json'), '{}');
  check(w.state().stale.join() === 'extra.json,skills.json', '새로 생긴 파일도 잡는다', JSON.stringify(w.state().stale));
  fs.writeFileSync(path.join(dir, 'skills.json'), '[{"id":"a","dur":1.2}]'); fs.rmSync(path.join(dir, 'extra.json'));
  check(w.state().stale.length === 0, '원래대로 돌리면 다시 깨끗하다');
  fs.rmSync(dir, { recursive: true });
}

console.log('[서버와 화면의 규칙 값 지문]');
{
  const mine = simFingerprint();
  check(fingerprintDiff(mine, simFingerprint()).length === 0 && checkSim(mine).length === 0, '같은 값이면 같다');
  const stale = simFingerprint({ skills: SKILLS.map(s => (s.id === 'barrage' ? { ...s, dur: 6.2 } : s)), weapons: WEAPONS, modes: MODES });
  const server = { ...mine, skills: stale.skills };
  check(fingerprintDiff(mine, server).join() === 'skills', '난사 지속 시간만 다르면 skills 가 다르다고 나온다');
  check(checkSim(server).join() === 'skills' && issueList().some(i => i.kind === 'sim-mismatch'), '화면이 어긋남을 문제로 기록한다');
  check(diagReport().sim.differs.join() === 'skills', '진단 보고서에 다른 부분이 나온다');
  check(checkSim(mine).length === 0 && !issueList().some(i => i.kind === 'sim-mismatch'), '다시 맞으면 문제가 지워진다');
  check(fnv('a') !== fnv('b') && fnv('a') === fnv('a'), '지문은 값마다 다르고 같은 값은 같다');
}

console.log('[음원 불러오기 실패가 기록된다]');
{
  const realFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('HTTP 503'); };
  const m = new AudioManager(); m.ctx = { decodeAudioData: async () => ({}) }; m.loads = new Set();
  const realNow = performance.now.bind(performance); let skew = 0; performance.now = () => realNow() + skew;
  for (let i = 0; i < 8; i++) { m.sample('x/missing.wav'); await new Promise(r => setTimeout(r, 10)); skew += 5000; }
  performance.now = realNow; globalThis.fetch = realFetch;
  const st = m.stats();
  check(issueList().some(i => i.kind === 'audio-load-failed' && i.detail.includes('missing.wav')), '끝내 못 불러온 음원이 진단에 기록된다', JSON.stringify(issueList()));
  check(st.failed.length === 1 && st.failed[0].includes('missing.wav') && st.fallbacks > 0 && st.loaded === 0, '소리 상태에 실패 목록과 합성음 대체 횟수가 나온다', JSON.stringify(st));
  check(calls === 4, `포기하기 전까지 4번 시도 (${calls})`);
  report('probe', 'x'); report('probe', 'x');
  check(issueList().find(i => i.kind === 'probe').n === 2, '같은 문제는 한 줄로 세어진다');
}

console.log('[진짜 서버: /diag · hi 의 지문]');
{
  const srv = await startServer(); // 임시 서버 (APP_ENV 가 prod 가 아니므로 /diag 가 열린다)
  try {
    const d = await (await fetch(`http://127.0.0.1:${srv.port}/diag`)).json();
    check(d.sim && d.sim.all === simFingerprint().all, '/diag 의 규칙 지문 = 이 코드의 지문');
    check(Array.isArray(d.content.stale) && d.content.stale.length === 0 && Object.keys(d.content.files).includes('skills.json'), '/diag 에 설정 파일 지문과 stale 목록이 있다');
    check(Array.isArray(d.logs) && typeof d.startedAt === 'string', '/diag 에 시작 시각과 최근 로그가 있다');
    const s = await (await fetch(`http://127.0.0.1:${srv.port}/status`)).json();
    check(Array.isArray(s.contentStale), '/status 에 contentStale 이 있다');
  } finally { srv.stop ? await srv.stop() : srv.proc?.kill(); }
}
process.exit(failed() ? 1 : 0);
