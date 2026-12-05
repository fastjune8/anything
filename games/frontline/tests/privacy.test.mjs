// 개인정보 안내(client/privacy.html)가 코드와 어긋나지 않는지
import fs from 'node:fs';
import { startServer, check, failed } from './helpers.mjs';

const root = new URL('../client/', import.meta.url);
const page = fs.readFileSync(new URL('privacy.html', root), 'utf8');
const sources = fs.readdirSync(new URL('js/', root), { recursive: true }).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(new URL(`js/${f}`, root), 'utf8')).join('\n');
const keys = [...new Set(sources.match(/(?<=['"])fd_[a-z0-9_]+(?=['"])/g))];
const missing = keys.filter(k => !page.includes(`<code>${k}</code>`));
check(keys.length > 5 && !missing.length, '브라우저에 저장하는 값이 모두 안내에 있다', missing.join(', '));
check(fs.readFileSync(new URL('index.html', root), 'utf8').includes('href="/privacy.html"'), '게임 화면에서 안내로 갈 수 있다');

const srv = await startServer();
try {
  const r = await fetch(`http://localhost:${srv.port}/privacy.html`);
  check(r.ok && /text\/html/.test(r.headers.get('content-type')) && (await r.text()).includes('개인정보 안내'), '서버가 안내 페이지를 준다');
} finally { srv.stop(); }
process.exit(failed() ? 1 : 0);
