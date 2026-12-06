// 서버 진단: "지금 서버가 어떤 값으로 돌고 있나"를 한곳에서 보여 준다 (GET /diag, /status). 원인 찾기용이라 게임 규칙은 건드리지 않는다.
//   ① 설정 파일(content/*.json) 지문: 서버를 켠 뒤 파일이 바뀌었는데 재시작이 안 됐으면 stale 로 알린다 (개발 서버의 자동 재시작이 놓쳤을 때)
//   ② sim: 서버 메모리의 스킬·무기·모드 값 지문 — 접속한 브라우저가 같은 값을 쓰는지 비교한다 (hi 메시지)
//   ③ 최근 경고·오류 로그 60개 (console.warn / console.error 를 가로채 모은다. 화면에는 그대로 나간다)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CONTENT_DIR, STARTED_AT, VERSION, APP_ENV, PADDLE } from './config.js';
import { PRODUCTS } from '../shared/store.js';
import { simFingerprint } from '../shared/fingerprint.js';

// ───── 최근 로그 ─────
const recent = [], MAX_LOGS = 60;
const show = x => (x instanceof Error ? x.stack || x.message : typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })());
for (const level of ['warn', 'error']) {
  const orig = console[level].bind(console);
  console[level] = (...args) => {
    try { recent.push({ at: Date.now(), level, text: args.map(show).join(' ').slice(0, 400) }); if (recent.length > MAX_LOGS) recent.shift(); } catch { /* 기록 실패가 로그를 막지 않게 */ }
    orig(...args);
  };
}
export const recentLogs = () => [...recent];

// ───── 설정 파일 지문 ─────
const short = buf => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
const readHashes = dir => {
  const out = {};
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.json')).sort()) { try { out[f] = short(fs.readFileSync(path.join(dir, f))); } catch { /* 지금 쓰는 중 */ } }
  return out;
};
// dir 의 *.json (바로 아래 파일만: 맵·모델 폴더는 제외) 을 지금 읽어 두고, 나중에 바뀌었는지 본다. 시험에서는 임시 폴더를 넣는다
export function createContentWatch(dir = CONTENT_DIR, { ttlMs = 5000, now = Date.now } = {}) {
  const loaded = readHashes(dir);
  let cache = null, at = -Infinity;
  const state = () => {
    if (cache && now() - at < ttlMs) return cache;
    const cur = readHashes(dir);
    const stale = [...new Set([...Object.keys(loaded), ...Object.keys(cur)])].filter(f => loaded[f] !== cur[f]).sort();
    at = now();
    return cache = { hash: short(Object.values(loaded).join(',')), files: loaded, stale };
  };
  return { state };
}
const watch = createContentWatch();
export const contentState = () => watch.state();

// 서버를 켠 뒤 설정 파일이 바뀌었는데 서버가 다시 켜지지 않았다 → 한 번 크게 알린다 (원인 찾기에 가장 오래 걸렸던 경우)
let warned = '';
setInterval(() => {
  const { stale } = contentState();
  const key = stale.join(',');
  if (key && key !== warned) console.warn(`[진단] 서버를 켠 뒤 바뀐 설정 파일: ${key} — 서버를 다시 시작하기 전까지 서버는 옛 값으로 계산합니다 (브라우저는 새 값을 받아 서로 어긋날 수 있습니다)`);
  warned = key;
}, 15000).unref();

// ───── 게임 규칙 값 지문 (hi 메시지로 브라우저에 보내 비교한다) ─────
export const SIM = simFingerprint();

// GET /diag 에 보여 줄 내용 (rooms 등 실행 중인 상태는 부르는 쪽이 붙인다)
export function diagReport() {
  const c = contentState();
  return {
    env: APP_ENV, version: VERSION, node: process.version, startedAt: new Date(STARTED_AT).toISOString(), uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
    payments: PADDLE ? { env: PADDLE.env, allow: PADDLE.allow.length || 'all', missingPriceIds: [...PRODUCTS.values()].filter(p => p.paddle && !p.paddle[PADDLE.env === 'production' ? 'live' : 'sandbox']).map(p => p.id) } : 'off',
    sim: SIM, content: { hash: c.hash, stale: c.stale, files: c.files }, logs: recentLogs(),
  };
}
