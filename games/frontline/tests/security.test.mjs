// 서버 보호와 저장: 이상한 요청에 꺼지지 않는지, 접속 제한, HTTP, 계정 파일
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { clientIp, originAllowed } from '../server/clientip.js';
import { createQuota } from '../server/iplimit.js';
import { startServer, connect, getStatus, check, failed, sleep, ROOT } from './helpers.mjs';

console.log('[접속자 주소 · Origin 규칙]');
const req = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers });
check(clientIp(req('203.0.113.1', { 'x-forwarded-for': '1.1.1.1' }), true) === '203.0.113.1', '직접 온 접속의 X-Forwarded-For 는 믿지 않는다');
check(clientIp(req('127.0.0.1', { 'x-forwarded-for': '1.1.1.1' }), false) === '127.0.0.1', '프록시 설정이 없으면 헤더를 무시');
check(clientIp(req('::ffff:127.0.0.1', { 'x-forwarded-for': '9.9.9.9, 198.51.100.7' }), true) === '198.51.100.7', '프록시 뒤: 프록시가 마지막에 붙인 주소');
const o = (origin, host, opt) => originAllowed(req('1.1.1.1', { origin, host }), opt);
check(o(undefined, 'a.com') && o('http://a.com:3000', 'a.com:3000') && o('https://a.com', 'a.com:443'), '같은 사이트 · 브라우저가 아닌 접속은 허용');
check(!o('http://evil.com', 'a.com') && !o('null', 'a.com') && !o('http://a.com:9999', 'a.com:3000'), '다른 사이트는 거절');
check(o('http://localhost:3002', 'localhost:4000', { sameHostAnyPort: true }) && o('https://b.com', 'a.com', { allowed: ['https://b.com'] }), '개발: 다른 포트 · 허용 목록');
{
  let t = 0; const q = createQuota({ max: 2, windowMs: 1000, now: () => t });
  check(q.take('5.5.5.5') && q.take('5.5.5.5') && !q.take('5.5.5.5') && q.take('6.6.6.6'), '새 계정 한도는 IP 마다');
  t = 1001; check(q.take('5.5.5.5'), '시간이 지나면 다시');
}

// 소켓 하나를 열고 메시지를 보낸 뒤, 닫히면 닫기 코드를 돌려준다
function raw(port, msgs = [], opts = {}) {
  const ws = new WebSocket(`ws://localhost:${port}`, opts), r = { ws, msgs: [] };
  ws.on('error', () => {});
  ws.on('message', d => r.msgs.push(JSON.parse(d)));
  r.closed = new Promise(res => ws.on('close', res));
  r.open = new Promise(res => { ws.on('open', () => { for (const m of msgs) ws.send(m); res(true); }); ws.on('close', () => res(false)); });
  return r;
}
const get = (port, p, headers = {}, method = 'GET') => new Promise((res, rej) => {
  http.request({ port, path: p, method, headers }, r => { const b = []; r.on('data', c => b.push(c)); r.on('end', () => res({ code: r.statusCode, h: r.headers, body: Buffer.concat(b) })); }).on('error', rej).end();
});

console.log('[이상한 요청에도 서버가 꺼지지 않는다]');
let srv = await startServer();
try {
  const bad = [
    '{"t":"hello","name":{"toString":1}}', `{"t":"ping","c":${'['.repeat(15000)}${']'.repeat(15000)}}`,
  ];
  for (const m of bad) { await raw(srv.port, [m]).open; await sleep(200); }
  const a = raw(srv.port, ['{"t":"hello"}']); await a.open; await sleep(200);
  for (const m of ['{"t":"qm","mode":"constructor"}', '{"t":"__defineGetter__"}', '{"t":"constructor"}', '{"t":"lo","outfit":{"palette":"constructor"}}', '{"t":"cmd","s":0,"c":[null]}']) { a.ws.send(m); await sleep(120); }
  await get(srv.port, '/%00'); await sleep(300);
  check(srv.child.exitCode === null, '서버가 살아 있다');
  check(a.msgs.some(m => m.t === 'welcome' && m.mode !== 'constructor'), '없는 모드는 기본 모드로');
  check(a.msgs.find(m => m.t === 'lo').outfit.palette !== 'constructor', '없는 색 이름은 버린다');

  console.log('[HTTP]');
  check((await get(srv.port, '/%00')).code === 400, '이상한 주소는 400');
  check((await get(srv.port, '/', {}, 'POST')).code === 405, 'GET·HEAD 말고는 405');
  check((await get(srv.port, '/..%2fpackage.json')).code !== 200, '폴더 밖 파일은 못 읽는다');
  const page = await get(srv.port, '/js/net.js', { 'accept-encoding': 'gzip' });
  check(page.h['content-encoding'] === 'gzip' && page.h['x-content-type-options'] === 'nosniff' && page.h['x-frame-options'] === 'SAMEORIGIN', '압축 · 보호 헤더');
  const again = await get(srv.port, '/js/net.js', { 'if-none-match': page.h.etag });
  check(again.code === 304 && !again.body.length, '바뀌지 않은 파일은 다시 보내지 않는다');
  check((await get(srv.port, '/api/content/weapons', { origin: 'http://evil.com' }, 'PUT')).code === 403, '다른 웹페이지가 보낸 저장 요청은 거절');

  console.log('[다른 사이트의 접속]');
  check(!(await raw(srv.port, [], { origin: 'http://evil.com' }).open), '다른 사이트의 WebSocket 은 거절');
  check(await raw(srv.port, [], { origin: `http://localhost:${srv.port}` }).open, '같은 사이트는 허용');

  console.log('[커스텀 방 비밀번호]');
  const host = await connect(srv.port, '방장').ready(), guest = await connect(srv.port, '손님').ready();
  host.send({ t: 'rcreate', name: 'r', pass: 'secret' });
  const code = (await host.waitFor('welcome')).room.code;
  for (let i = 0; i < 5; i++) { guest.send({ t: 'rjoin', code, pass: 'x' + i }); await sleep(250); }
  guest.send({ t: 'rjoin', code, pass: 'secret' }); await sleep(400);
  check(!guest.find('welcome') && !!guest.find('note', m => m.text.includes('여러 번')), '여러 번 틀리면 잠시 막힌다');
} finally { srv.stop(); }

console.log('[접속 상한 · 로그인 시간 · 새 계정 한도]');
srv = await startServer({ MAX_CONNECTIONS: '2', HELLO_TIMEOUT_MS: '600' });
try {
  const a = await connect(srv.port, 'a').ready(), idle = raw(srv.port); await idle.open;
  check(await raw(srv.port).closed === 4002, '서버가 가득 차면 4002');
  check(await idle.closed === 4004, 'hello 가 없으면 끊는다');
  await sleep(300);
  check(a.ws.readyState === 1, '로그인한 사람은 그대로');
  a.close();
} finally { srv.stop(); }
srv = await startServer({ MAX_NEW_ACCOUNTS: '1', IP_LIMIT_LOCAL: '1' });
try {
  const a = await connect(srv.port, 'a').ready(), token = a.find('hi').token;
  check(await raw(srv.port, ['{"t":"hello"}']).closed === 4003, '새 계정 한도를 넘으면 4003');
  a.close(); await sleep(200);
  const back = await connect(srv.port, 'a', token).ready();
  check(back.acc && back.acc.id === a.acc.id, '있는 계정은 계속 들어올 수 있다');
  back.close();
} finally { srv.stop(); }

console.log('[라이브 설정]');
srv = await startServer({ APP_ENV: 'prod', TRUST_PROXY: '1' });
try {
  check((await get(srv.port, '/perf', { 'x-forwarded-for': '198.51.100.7' })).code === 404, '밖에서는 /perf 를 못 본다');
  check((await get(srv.port, '/perf')).code === 200, '서버 안에서는 본다');
  check((await get(srv.port, '/api/maps/courtyard', {}, 'PUT')).code === 404, '라이브에는 저장 API 가 없다');
  const s = JSON.parse((await get(srv.port, '/status', { 'x-forwarded-for': '198.51.100.7' })).body);
  check(s.env === 'prod' && 'humans' in s && !('perf' in s), '밖에서 보는 /status 에는 성능 수치가 없다');
  check(!(await raw(srv.port, [], { origin: 'http://localhost:1' }).open), '라이브: 다른 포트의 페이지도 거절');
  check((await getStatus(srv.port)).version.length > 0, '상태 확인 동작');
} finally { srv.stop(); }

console.log('[계정 저장]');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontier-'));
const dbFile = path.join(dir, 'frontier.db'), env = { PERSIST: 'on', DATA_DIR: dir };
const stopped = s => new Promise(res => { s.child.on('exit', res); s.stop(); });
const query = sql => { const db = new DatabaseSync(dbFile); try { return db.prepare(sql).all(); } finally { db.close(); } };
const cannotStart = () => spawnSync(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, ...env, PORT: '3999', APP_ENV: 'test' }, timeout: 8000, encoding: 'utf8' });
try {
  srv = await startServer(env);
  const a = await connect(srv.port, '저장').ready(), token = a.find('hi').token;
  a.send({ t: 'name', name: '바로끔' }); await sleep(150);
  const code = await stopped(srv); // 1.5초 저장 대기 중에 종료
  check(code === 0 && query('SELECT name FROM accounts')[0].name === '바로끔', '종료할 때 남은 변경을 저장한다');
  check(!JSON.stringify(query('SELECT * FROM sessions')).includes(token) && !JSON.stringify(query('SELECT * FROM accounts')).includes(token), '로그인 토큰 원문은 DB 에 없다');
  srv = await startServer(env);
  const b = await connect(srv.port, '', token).ready();
  check(b.acc.name === '바로끔', '다시 켜도 계정이 남아 있다');
  b.send({ t: 'name', name: '새이름' }); await sleep(2300);
  check(query('SELECT name FROM accounts')[0].name === '새이름', '변경은 곧 저장된다');
  check(fs.readdirSync(path.join(dir, 'backups')).some(f => /^frontier-.*\.db$/.test(f)), '백업이 남는다');
  await stopped(srv);
  for (const f of ['frontier.db-wal', 'frontier.db-shm']) fs.rmSync(path.join(dir, f), { force: true });
  fs.writeFileSync(dbFile, 'not a database at all, just text');
  let r = cannotStart();
  check(r.status !== 0 && r.status !== null && r.stderr.includes('손상') && fs.readFileSync(dbFile, 'utf8').startsWith('not a database'), '손상된 DB 는 덮어쓰지 않고 서버를 켜지 않는다');

  console.log('[예전 계정 파일 가져오기]');
  fs.rmSync(dbFile);
  const old = JSON.stringify([{ id: 7, token: 'legacy-token', name: '고참', tag: '1111', created: 1, xp: 5, level: 3, coins: 777, owned: [], stats: { playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} }, friends: [], requests: [], loadout: null, outfit: null }]);
  fs.writeFileSync(path.join(dir, 'accounts.json'), old);
  srv = await startServer(env);
  const c = await connect(srv.port, '', 'legacy-token').ready();
  check(c.acc.id === 7 && c.acc.name === '고참' && c.acc.coins === 777 && c.acc.level === 3, '예전 토큰으로 그대로 들어온다');
  const d = await connect(srv.port, '신입').ready();
  check(d.acc.id > 7, '새 계정 번호는 겹치지 않는다');
  await stopped(srv);
  check(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8') === old, '예전 파일은 그대로 둔다 (되돌리기용)');
  fs.rmSync(dbFile);
  fs.writeFileSync(path.join(dir, 'accounts.json'), '[{"id":1,');
  r = cannotStart();
  check(r.status !== 0 && r.status !== null && r.stderr.includes('손상'), '손상된 예전 파일이면 빈 DB 로 시작하지 않는다');
} finally { srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(failed() ? 1 : 0);
