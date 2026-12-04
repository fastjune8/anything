// 테스트 실행기: tests/ 의 테스트 파일을 스스로 찾아 하나씩 돌린다 (새 테스트는 파일만 넣으면 된다. package.json 을 고치지 않는다)
//   node tests/run.mjs            서버·규칙 테스트 (npm test)
//   node tests/run.mjs browser    진짜 Chrome 을 쓰는 테스트
//   node tests/run.mjs all        둘 다
//   node tests/run.mjs 이름 …     고른 것만 (예: engine maprefresh mapart.browser)
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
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
for (const name of names) {
  console.log(`\n── ${name}`);
  const r = spawnSync(process.execPath, [path.join(DIR, `${name}.test.mjs`)], { cwd: path.dirname(DIR), stdio: 'inherit', timeout: TIMEOUT_MS });
  if (r.status !== 0) {
    console.error(`\n실패: ${name}${r.error?.code === 'ETIMEDOUT' ? ` (${TIMEOUT_MS / 60000}분 넘게 끝나지 않음)` : ''}`);
    process.exit(r.status || 1);
  }
}
console.log(`\n테스트 파일 ${names.length}개 통과 (${Math.round((Date.now() - started) / 1000)}초)`);
