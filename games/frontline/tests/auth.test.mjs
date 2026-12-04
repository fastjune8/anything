// 로그인: 아이디·비밀번호, 복구 코드, 로그아웃, 삭제, 구글(가짜 공개키 서버), 신고·정지
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { startServer, connect, check, failed, sleep, ROOT } from './helpers.mjs';
import { cleanText } from '../server/text.js';

console.log('[글자 정리]');
const hidden = String.fromCharCode(0x200b, 0x202e, 0x3164, 0xfeff);
check(cleanText(`운${hidden}영자\n  님`, 14) === '운영자 님', '보이지 않는 문자·글자 뒤집기 문자를 지운다');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const certs = http.createServer((q, s) => { s.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' }); s.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] })); });
await new Promise(r => certs.listen(0, '127.0.0.1', r));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims, key = privateKey) {
  const t = Math.floor(Date.now() / 1000), body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: 'https://accounts.google.com', aud: 'test-client', sub: 'g-100', iat: t, exp: t + 600, ...claims })}`;
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontier-auth-'));
const env = { PERSIST: 'on', DATA_DIR: dir, GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CERTS_URL: `http://127.0.0.1:${certs.address().port}/` };
let srv = await startServer(env);
const clients = [];
const open = async (name, token) => { const c = await connect(srv.port, name, token).ready(); clients.push(c); return c; };
// 로그인 요청 하나를 보내고 그 답을 기다린다 (연결당 빈도 제한을 넘지 않게 잠깐 쉰다)
async function auth(c, op, body = {}) {
  const seen = c.all('auth').length;
  c.send({ t: 'auth', op, ...body });
  for (let i = 0; i < 200; i++) { const r = c.all('auth')[seen]; if (r) { await sleep(220); return r; } await sleep(30); }
  return { ok: false, error: '답 없음' };
}
const PW = 'correct-horse-9';
try {
  console.log('[가입]');
  const a = await open('가입자'), hi = a.find('hi');
  check(hi.auth.enabled === true && hi.auth.google === 'test-client' && hi.me.link.login === null, '개발·시험 서버는 로그인 기능이 켜져 있다');
  check(!(await auth(a, 'register', { login: 'ab', password: PW })).ok, '짧은 아이디 거절');
  check(!(await auth(a, 'register', { login: 'player_a', password: '1234' })).ok, '짧은 비밀번호 거절');
  check(!(await auth(a, 'register', { login: 'player_a', password: 'password1' })).ok, '흔한 비밀번호 거절');
  const reg = await auth(a, 'register', { login: 'Player_A', password: PW });
  check(reg.ok && /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/.test(reg.recovery), '가입하면 복구 코드가 한 번 나온다');
  check((await a.waitFor('profile', m => m.me.link.login === 'player_a')) !== null, '지금 계정에 아이디가 붙는다');
  check(!(await auth(a, 'register', { login: 'another_a', password: PW })).ok, '아이디는 계정에 하나');
  const b = await open('다른사람');
  check(!(await auth(b, 'register', { login: 'player_a', password: PW })).ok, '같은 아이디 거절');

  console.log('[로그인]');
  const wrong = await auth(b, 'login', { login: 'player_a', password: 'nope-nope-1' }), none = await auth(b, 'login', { login: 'nobody_x', password: 'nope-nope-1' });
  check(!wrong.ok && wrong.error === none.error, '없는 아이디와 틀린 비밀번호는 같은 안내');
  const ok = await auth(b, 'login', { login: 'player_a', password: PW });
  check(ok.ok && ok.token && ok.reconnect, '맞으면 새 토큰');
  const a2 = await open('', ok.token);
  check(a2.acc.id === a.acc.id && a2.acc.name === '가입자', '다른 기기에서 같은 계정으로');
  check((await a.waitFor('kicked')) !== null, '예전 연결은 끊긴다');
  for (let i = 0; i < 5; i++) await auth(b, 'login', { login: 'victim_x', password: `wrong-pass-${i}` });
  check((await auth(b, 'login', { login: 'victim_x', password: PW })).error.includes('여러 번'), '계속 틀리면 잠시 막힌다');

  console.log('[비밀번호 바꾸기 · 복구 · 로그아웃]');
  check(!(await auth(a2, 'password', { password: 'bad-bad-bad', newPassword: 'new-horse-22' })).ok, '지금 비밀번호가 틀리면 못 바꾼다');
  const ch = await auth(a2, 'password', { password: PW, newPassword: 'new-horse-22' });
  check(ch.ok && ch.token && ch.recovery !== reg.recovery, '비밀번호를 바꾸면 새 토큰·새 복구 코드');
  const stale = await open('', ok.token);
  check(stale.acc.id !== a.acc.id, '예전 토큰은 더 이상 그 계정이 아니다');
  const c = await open('복구하는사람');
  check(!(await auth(c, 'recover', { login: 'player_a', recovery: reg.recovery, password: 'third-horse-33' })).ok, '바뀌기 전 복구 코드는 못 쓴다');
  const rec = await auth(c, 'recover', { login: 'player_a', recovery: ch.recovery.toLowerCase().replace(/-/g, ' '), password: 'third-horse-33' });
  check(rec.ok && rec.token && rec.recovery, '복구 코드로 비밀번호를 새로 정한다 (대소문자·띄어쓰기 무관)');
  check((await a2.waitFor('kicked')) !== null, '그 계정의 다른 접속은 끊긴다');
  const a3 = await open('', rec.token);
  check(a3.acc.id === a.acc.id, '새 토큰으로 들어온다');
  check(!(await auth(c, 'logout')).ok, '손님 계정은 로그아웃할 수 없다 (잃어버리게 되므로)');
  const out = await auth(a3, 'logout');
  check(out.ok && out.token === null, '로그아웃');
  check((await open('', rec.token)).acc.id !== a.acc.id, '로그아웃한 토큰은 끝');

  console.log('[구글]');
  const g = await open('구글'), nonce = g.find('hi').auth.nonce;
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  check(!(await auth(g, 'google', { credential: jwt({ nonce }, other) })).ok, '서명이 다르면 거절');
  check(!(await auth(g, 'google', { credential: jwt({ nonce: 'else' }) })).ok, '다른 접속의 토큰은 거절');
  check(!(await auth(g, 'google', { credential: jwt({ nonce, aud: 'other-app' }) })).ok, '다른 앱의 토큰은 거절');
  check(!(await auth(g, 'google', { credential: jwt({ nonce, exp: 1000 }) })).ok, '지난 토큰은 거절');
  check((await auth(g, 'google', { credential: jwt({ nonce }) })).ok, '구글 계정 연결');
  const g2 = await open('새기기');
  const gl = await auth(g2, 'google', { credential: jwt({ nonce: g2.find('hi').auth.nonce }) });
  check(gl.ok && gl.token && (await open('', gl.token)).acc.id === g.acc.id, '다른 기기에서 구글로 같은 계정');

  console.log('[신고 · 정지]');
  const bad = await open('나쁜이름'), rep = await open('신고자');
  bad.send({ t: 'chat', ch: 'lobby', text: '문제의 말' }); await sleep(300);
  rep.send({ t: 'report', id: bad.acc.id, reason: 'abuse' });
  check((await rep.waitFor('note', m => m.text.includes('신고했습니다'))) !== null, '신고 접수');
  const admin = (...args) => execFileSync(process.execPath, ['server/admin.js', ...args], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  check(admin('reports').includes('문제의 말'), '운영 도구에서 신고와 채팅 기록을 본다');
  admin('ban', String(bad.acc.id), '1', '시험 정지');
  const token = bad.find('hi').token;
  bad.close(); await sleep(200);
  const again = connect(srv.port, '', token); await again.open; clients.push(again);
  check((await again.waitFor('banned'))?.reason === '시험 정지' && !again.find('hi'), '정지된 계정은 들어오지 못한다');

  console.log('[계정 삭제]');
  const login = await auth(await open('x'), 'login', { login: 'player_a', password: 'third-horse-33' });
  const me = await open('', login.token);
  check(!(await auth(me, 'remove', { confirm: 'delete', password: 'wrong-wrong' })).ok, '삭제하려면 비밀번호');
  check((await auth(me, 'remove', { confirm: 'delete', password: 'third-horse-33' })).ok, '계정 삭제');
  const free = await open('새주인');
  check((await auth(free, 'register', { login: 'player_a', password: PW })).ok && free.acc.id !== me.acc.id, '지운 아이디는 다시 쓸 수 있다');
  clients.forEach(x => x.close());
  const stopped = new Promise(res => srv.child.on('exit', res)); srv.stop(); await stopped;
  const raw = ['frontier.db', 'frontier.db-wal'].map(f => path.join(dir, f)).filter(fs.existsSync).map(f => fs.readFileSync(f).toString('latin1')).join('');
  check(!raw.includes(PW) && !raw.includes('third-horse-33') && !raw.includes(reg.recovery), '비밀번호·복구 코드 원문은 DB 에 없다');

  console.log('[암호화 없는 라이브]');
  srv = await startServer({ APP_ENV: 'prod', GOOGLE_CLIENT_ID: 'test-client' });
  const p = await open('라이브');
  check(p.find('hi').auth.enabled === false && p.find('hi').auth.google === null, 'HTTPS 프록시가 없는 라이브는 로그인 기능이 꺼진다');
  check(!(await auth(p, 'register', { login: 'player_b', password: PW })).ok, '요청해도 거절');
  srv.stop();
  srv = await startServer({ APP_ENV: 'prod', TRUST_PROXY: '1' });
  check((await open('프록시')).find('hi').auth.enabled === true, 'HTTPS 프록시 뒤에서는 켜진다');
} finally { clients.forEach(x => x.close()); srv.stop(); certs.close(); fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(failed() ? 1 : 0);
