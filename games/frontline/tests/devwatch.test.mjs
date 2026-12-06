// 개발 서버(npm run dev)의 자동 재시작 목록 점검: 서버·공용 코드가 읽는 content/*.json 은 모두 감시해야 한다.
// 빠지면 그 파일을 고쳐도 서버가 옛 값으로 계산하고 브라우저만 새 값을 받아 어긋난다 (난사 지속 시간 사건). 맵·모델 폴더의 목록은 스튜디오가 바로 반영하므로 제외.
import fs from 'node:fs';
import path from 'node:path';
import { check, failed, ROOT } from './helpers.mjs';

const dev = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.dev;
const watched = new Set([...dev.matchAll(/--watch-path=(\S+)/g)].map(m => m[1]));
const used = new Set();
for (const dir of ['server', 'shared']) {
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/content\/([a-z_]+\.json)/g)) used.add(`content/${m[1]}`); } };
  walk(path.join(ROOT, dir));
}
check(used.size >= 10, `서버·공용 코드가 읽는 설정 파일 ${used.size}개를 찾았다`);
const missing = [...used].filter(f => !watched.has(f) && !watched.has('content')).sort();
check(missing.length === 0, '읽는 설정 파일을 모두 개발 서버가 감시한다', `감시 안 함: ${missing.join(', ')} → package.json 의 dev 에 --watch-path 를 추가`);
process.exit(failed() ? 1 : 0);
