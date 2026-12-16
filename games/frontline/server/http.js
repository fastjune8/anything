// HTTP: 정적 파일(client/, shared/, content/, three.js) 제공과 /status
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { protect } from './headers.js';
import { sendMovePage } from './move/page.js';
import { createRate } from './iplimit.js';
import { APP_ENV, PORT, MOVE_TO, HTTP_RATE, HTTP_BURST, IP_LIMIT_LOCAL, POSTHOG_HOST, POSTHOG_KEY, ROOT, CLIENT_DIR, CONTENT_DIR, QUARKS_CORE_DIR, QUARKS_DIR, STUDIO_DIR, SHARED_DIR, STARTED_AT, THREE_DIR, VERSION } from './config.js';
import { hubStats } from './lobby/hub.js';
import { customRooms } from './lobby/matchmaking.js';
import { DEV_TOOLS, handleDevApi } from './devtools.js';
import { clientIp, isLocalIp } from './clientip.js';
import { last as perfLast, history as perfHistory } from './perf.js';
import { diagReport, contentState } from './diag.js';
import { handleWebhook } from './payments/paddle.js';
import { earlyAssetUrls, preloadTags } from './preload.js';

const MIME = {
  '.xml': 'application/xml; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8',
};

// URL 앞부분 → 제공할 폴더. 위에서부터 먼저 맞는 것을 쓴다.
const MOUNTS = [
  { prefix: '/shared/', dir: SHARED_DIR, cache: 'no-cache' },
  // 효과음: 접속할 때마다 75개를 다시 확인하지 않게 라이브에서는 10분 동안 그대로 쓴다 (파일을 바꾸면 이름의 _v_ 번호를 올린다). 개발 서버는 늘 확인
  { prefix: '/content/sounds/', dir: path.join(CONTENT_DIR, 'sounds'), cache: APP_ENV === 'prod' ? 'max-age=600' : 'no-cache' },
  { prefix: '/content/', dir: CONTENT_DIR, cache: 'no-cache' },
  ...(DEV_TOOLS ? [{ prefix: '/studio/', dir: STUDIO_DIR, cache: 'no-cache' }] : []), // 스튜디오 (라이브에서는 없음)
  { prefix: '/vendor/three/', dir: THREE_DIR, cache: 'max-age=86400' },
  { prefix: '/vendor/three.quarks/', dir: QUARKS_DIR, cache: 'max-age=86400' },
  { prefix: '/vendor/quarks.core/', dir: QUARKS_CORE_DIR, cache: 'max-age=86400' },
  { prefix: '/', dir: CLIENT_DIR, cache: 'no-cache' },
];

const gzip = promisify(zlib.gzip);
const BINARY = new Set(['.glb', '.png', '.jpg', '.jpeg', '.webp']);
const COMPRESS = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.wav']); // wav 는 압축하지 않은 소리라 약 30% 줄어든다
const cache = new Map(); // 파일 경로 → { tag, data, gz } (있는 파일만 담는다)

// 파일을 메모리에 두고, 바뀌었으면 다시 읽는다. 글자 파일은 압축해 둔다 (전송량을 줄인다)
async function load(file) {
  const st = await fs.promises.stat(file);
  if (!st.isFile()) throw new Error('not a file');
  const tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const hit = cache.get(file);
  if (hit && hit.tag === tag) return hit;
  const data = await fs.promises.readFile(file);
  const gz = COMPRESS.has(path.extname(file)) && data.length > 1024 ? await gzip(data) : null;
  const entry = { tag, data, gz };
  cache.set(file, entry);
  return entry;
}

// 첫 화면(index.html)에는 모델 미리받기 목록을 넣는다 (server/preload.js). index.html 이나 content 가 바뀌면(tag·mtime) 다시 만든다
let preloaded = null;
async function withPreloads(f) {
  const stamp = [f.tag, ...['models.json', 'weapons.json', 'shop.json', 'parts/index.json'].map(n => { try { return fs.statSync(path.join(CONTENT_DIR, n)).mtimeMs; } catch { return 0; } })].join('|');
  if (preloaded && preloaded.stamp === stamp) return preloaded.entry;
  const tags = preloadTags(earlyAssetUrls({ clientDir: CLIENT_DIR, contentDir: CONTENT_DIR }));
  const data = Buffer.from(f.data.toString('utf8').replace('</head>', `${tags}\n</head>`), 'utf8');
  const entry = { tag: f.tag.slice(0, -1) + 'p"', data, gz: await gzip(data) };
  preloaded = { stamp, entry };
  return entry;
}

const json = (res, body) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

const requests = createRate({ rate: HTTP_RATE, burst: HTTP_BURST, countLocal: IP_LIMIT_LOCAL });

async function handle(req, res) {
  protect(res, false);
  if (!requests.take(clientIp(req))) { res.writeHead(429, { 'Retry-After': '2' }).end('Too many requests'); return; }
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (url.includes('\0')) { res.writeHead(400).end(); return; }

  if (DEV_TOOLS && (url === '/studio' || url.startsWith('/editor'))) { res.writeHead(302, { Location: '/studio/' }).end(); return; } // 예전 에디터 주소도 스튜디오로
  // 개발 서버: 주소 이전 시험. http://127.0.0.1:포트 로 놀다가 /move-preview 를 열면 http://localhost:포트 (브라우저에게는 다른 주소)로 옮겨 간다
  if (DEV_TOOLS && url === '/move-preview') { sendMovePage(req, res, MOVE_TO || `http://localhost:${PORT}`); return; }
  if (handleDevApi(req, res, url)) return; // 개발 서버: 에디터 저장 API
  // 결제 알림 (Paddle). 서명은 받은 그대로의 본문으로 확인하므로 문자열로만 모은다 (JSON 으로 바꿨다 쓰면 서명이 깨진다)
  if (url === '/payments/paddle' && req.method === 'POST') {
    const chunks = []; let size = 0, dead = false;
    req.on('data', c => { size += c.length; if (size > 64 * 1024) { dead = true; res.writeHead(413).end(); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (dead) return;
      let r;
      try { r = handleWebhook(Buffer.concat(chunks).toString('utf8'), req.headers['paddle-signature']); }
      catch (e) { console.error('[결제] 알림 처리 실패', e); r = { status: 500, body: 'error' }; } // 500 이면 Paddle 이 다시 보낸다
      res.writeHead(r.status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end(r.body);
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { // 저장 API 는 라이브에 '없는 것'(404), 그 밖은 읽기만 된다(405)
    if (url.startsWith('/api/')) res.writeHead(404).end('Not found'); else res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  // 라이브에서 성능 수치는 서버 컴퓨터 안에서만 본다
  const inside = APP_ENV !== 'prod' || isLocalIp(clientIp(req));

  // 상태 확인 (배포 전에 접속 중인 유저가 있는지 보는 용도)
  if (url === '/status') { json(res, { env: APP_ENV, version: VERSION, editor: DEV_TOOLS, uptime: Math.round((Date.now() - STARTED_AT) / 1000), contentStale: contentState().stale, ...hubStats(), ...(inside ? { perf: perfLast } : {}) }); return; }
  // 서버 진단: 지금 서버가 쓰는 설정·규칙 지문, 서버를 켠 뒤 바뀐 설정 파일, 최근 경고·오류 (라이브는 서버 컴퓨터 안에서만). 증상별 확인 순서는 docs/DEBUGGING.md
  if (url === '/diag') { if (inside) json(res, { ...diagReport(), ...hubStats(), perf: perfLast }); else res.writeHead(404).end('Not found'); return; }
  // 서버 성능 (최근 2분, 1초 단위) — 계측용
  if (url === '/perf') { if (inside) json(res, { last: perfLast, history: perfHistory }); else res.writeHead(404).end('Not found'); return; }
  // 이용 통계 설정 (client/js/analytics.js). 꺼져 있으면 빈 값
  if (url === '/analytics.json') { json(res, POSTHOG_KEY ? { key: POSTHOG_KEY, host: POSTHOG_HOST } : {}); return; }
  // 공개 친선전 방 목록 (로비)
  if (url === '/rooms') { json(res, { rooms: customRooms() }); return; }

  // 검색엔진이 요청하는 루트 경로 두 개만 public/에 연결한다.
  const mount = url === '/robots.txt' || url === '/sitemap.xml'
    ? { prefix: '/', dir: path.join(ROOT, 'public'), cache: 'no-cache' }
    : MOUNTS.find(m => url.startsWith(m.prefix));
  let rel = url === '/' ? '/index.html' : url.slice(mount.prefix.length - 1);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(mount.dir, rel);
  if (file !== mount.dir && !file.startsWith(mount.dir + path.sep)) { res.writeHead(403).end(); return; } // 폴더 밖 접근 차단
  let f;
  try { f = await load(file); } catch { res.writeHead(404).end('Not found'); return; }
  if (file === path.join(CLIENT_DIR, 'index.html')) f = await withPreloads(f);
  if (mount.dir === CLIENT_DIR && path.extname(file) === '.html') protect(res, true); // 게임 화면에만 콘텐츠 보안 정책 (개발용 스튜디오 제외)
  // 라이브에서 무거운 그림·모델(glb·png·jpg·webp)은 10분 동안 다시 묻지 않는다 (재방문 때 요청 수백 개의 확인 왕복이 사라진다). 설정(json)·코드는 그대로 매번 확인
  const cacheControl = APP_ENV === 'prod' && mount.dir === CONTENT_DIR && BINARY.has(path.extname(file)) ? 'max-age=600' : mount.cache;
  const headers = { 'Cache-Control': cacheControl, ETag: f.tag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, headers).end(); return; } // 브라우저에 있는 것이 그대로
  const packed = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body = packed ? f.gz : f.data;
  res.writeHead(200, { ...headers, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length, ...(packed ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(req.method === 'HEAD' ? undefined : body);
}

export function createHttpServer() {
  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => { console.error('[HTTP 오류]', e); if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  server.headersTimeout = 10000; server.requestTimeout = 30000; // 요청을 아주 느리게 보내며 자리를 차지하는 것 차단
  server.maxConnections = 1000;
  return server;
}
