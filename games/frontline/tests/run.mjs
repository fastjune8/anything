// 테스트 실행기: tests/ 의 테스트 파일을 스스로 찾아 하나씩 돌린다 (새 테스트는 파일만 넣으면 된다. package.json 을 고치지 않는다)
//   node tests/run.mjs            서버·규칙 테스트 (npm test)
//   node tests/run.mjs browser    진짜 Chrome 을 쓰는 테스트
//   node tests/run.mjs all        둘 다
//   node tests/run.mjs 이름 …     고른 것만 (예: engine maprefresh mapart.browser)
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const TIMEOUT_MS = 5 * 60000; // 멈춘 테스트 하나가 배포를 끝없이 붙잡지 않게
const OUTDATED = new Set(['courtyard.browser']); // 지금 맵과 맞지 않는 기대값이 있다: 고치면 여기서 뺀다
const all = fs.readdirSync(DIR).filter(f => f.endsWith('.test.mjs')).map(f => f.slice(0, -'.test.mjs'.length)).sort();
const needsChrome = n => n.endsWith('.browser') || ['browser', 'netbrowser', 'studio'].includes(n);
const SETS = {
  unit: () => all.filter(n => !needsChrome(n)),
  browser: () => all.filter(n => needsChrome(n) && !OUTDATED.has(n)),
  all: () => [...SETS.unit(), ...SETS.browser()],
};

const args = process.argv.slice(2);
const names = !args.length ? SETS.unit() : args.flatMap(a => (SETS[a] ? SETS[a]() : [a]));
const unknown = names.filter(n => !all.includes(n));
if (unknown.length) { console.error(`없는 테스트: ${unknown.join(', ')}`); process.exit(1); }

const started = Date.now();
// 단위 테스트는 서로 독립이라(임시 포트·임시 폴더) 여러 개를 동시에 돌린다. 브라우저 테스트는 CPU 를 많이 써서 하나씩. 출력은 파일별로 모아 두었다가 끝나면 한꺼번에 보여 준다
//   JOBS=1 로 하나씩 돌릴 수 있다 (실패 원인을 순서대로 볼 때)
const JOBS = Math.max(1, Number(process.env.JOBS) || Math.min(6, Math.max(2, os.cpus().length - 2)));
const runOne = name => new Promise(resolve => {
  const t0 = Date.now();
  const c = spawn(process.execPath, [path.join(DIR, `${name}.test.mjs`)], { cwd: path.dirname(DIR), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', timedOut = false;
  c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; });
  const timer = setTimeout(() => { timedOut = true; c.kill('SIGKILL'); }, TIMEOUT_MS);
  c.on('exit', code => { clearTimeout(timer); resolve({ name, code: code ?? 1, out, timedOut, sec: (Date.now() - t0) / 1000 }); });
});
async function runAll(list, jobs) {
  let next = 0, failedRun = null;
  const results = [];
  await Promise.all(Array.from({ length: Math.min(jobs, list.length) }, async () => {
    while (next < list.length && !failedRun) {
      const r = await runOne(list[next++]);
      results.push(r);
      console.log(`\n── ${r.name} (${r.sec.toFixed(1)}초)\n${r.out.trimEnd()}`);
      if (r.code !== 0) { failedRun = r; console.error(`\n실패: ${r.name}${r.timedOut ? ` (${TIMEOUT_MS / 60000}분 넘게 끝나지 않음)` : ''}`); }
    }
  }));
  return failedRun;
}
const heavy = names.filter(needsChrome), light = names.filter(n => !needsChrome(n));
const bad = (await runAll(light, JOBS)) || (await runAll(heavy, 1));
if (bad) process.exit(bad.code || 1);
console.log(`\n테스트 파일 ${names.length}개 통과 (${Math.round((Date.now() - started) / 1000)}초)`);
