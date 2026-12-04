// 주소 이전: 옛 주소의 안내 페이지 → 새 주소에서 계정 확인·받기·옛 열쇠 폐기
import { startServer, connect, check, failed, sleep } from './helpers.mjs';
import { decodeMove, MOVE_HASH } from '../shared/move.js';

const TO = 'https://new.example.test';
const movePort = 4000 + Math.floor(Math.random() * 500);
const encode = o => MOVE_HASH + Buffer.from(JSON.stringify(o)).toString('base64url');

console.log('[넘기는 형식]');
const d = decodeMove(encode({ fd_token: 'abc', fd_name: '한글', evil: 'x', fd_mutes: 5 }));
check(d?.fd_token === 'abc' && d.fd_name === '한글' && !('evil' in d) && !('fd_mutes' in d), '아는 키의 글자만 받는다');
check(decodeMove(encode({ fd_name: 'x' })) === null && decodeMove(MOVE_HASH + '%%%') === null && decodeMove('#other') === null, '열쇠가 없거나 깨진 것은 무시');

let srv = await startServer({ MOVE_TO: TO, MOVE_HOST: '127.0.0.1', MOVE_PORT: String(movePort) });
const clients = [];
const open = async (name, token) => { const c = await connect(srv.port, name, token).ready(); clients.push(c); return c; };
async function auth(c, op, body = {}) {
  const seen = c.all('auth').length;
  c.send({ t: 'auth', op, ...body });
  for (let i = 0; i < 100; i++) { const r = c.all('auth')[seen]; if (r) { await sleep(220); return r; } await sleep(30); }
  return { ok: false, error: '답 없음' };
}
try {
  console.log('[옛 주소의 안내 페이지]');
  await sleep(200);
  const r = await fetch(`http://127.0.0.1:${movePort}/js/main.js`), html = await r.text();
  check(r.status === 200 && html.includes(TO) && html.includes('fd_token'), '어떤 경로로 와도 안내 페이지');
  check(/script-src 'sha256-/.test(r.headers.get('content-security-policy')) && r.headers.get('cache-control') === 'no-store' && !r.headers.get('strict-transport-security'), '보호 헤더');
  check((await fetch(`http://127.0.0.1:${movePort}/`, { method: 'POST' })).status === 405, '읽기만');

  console.log('[계정 받기]');
  const old = await open('예전사람'), oldToken = old.find('hi').token;
  const fresh = await open('새손님');
  const peek = await auth(fresh, 'movePeek', { token: oldToken });
  check(peek.ok && peek.card.name === '예전사람' && peek.card.same === false && Number.isInteger(peek.card.coins) && !JSON.stringify(peek).includes(oldToken), '어느 계정인지 보여 준다 (열쇠는 돌려주지 않는다)');
  check(!(await auth(fresh, 'movePeek', { token: 'nope' })).ok, '없는 열쇠 거절');
  const take = await auth(fresh, 'moveTake', { token: oldToken });
  check(take.ok && take.token && take.token !== oldToken && take.reconnect, '새 열쇠를 준다');
  await auth(fresh, 'moveDone', { old: 'garbage' });
  check((await auth(fresh, 'movePeek', { token: oldToken })).ok, '저장을 알리기 전에는 옛 열쇠가 살아 있다');
  await auth(fresh, 'moveDone', { old: oldToken });
  check(!(await auth(fresh, 'movePeek', { token: oldToken })).ok, '알린 뒤에는 옛 열쇠 폐기');
  const moved = await open('', take.token);
  check(moved.acc.id === old.acc.id && moved.acc.name === '예전사람', '새 열쇠로 예전 계정에 들어온다');

  console.log('[남의 계정은 지우지 못한다]');
  const victim = await open('피해자'), vToken = victim.find('hi').token;
  const other = await open('다른이');
  await auth(other, 'moveDone', { old: vToken });
  check((await auth(other, 'movePeek', { token: vToken })).ok, '다른 계정의 열쇠는 moveDone 으로 폐기되지 않는다');
} finally { for (const c of clients) c.ws.close(); srv.stop(); }

console.log('[암호화 없는 라이브에서는 꺼짐]');
srv = await startServer({ APP_ENV: 'prod', AUTH: 'off' });
try {
  const c = await open('x');
  const r = await auth(c, 'movePeek', { token: c.find('hi').token });
  check(!r.ok, '로그인 기능이 꺼져 있으면 옮기기도 거절');
} finally { for (const c of clients) c.ws.close(); srv.stop(); }
process.exit(failed() ? 1 : 0);
