// 접속 보호: 메시지 빈도 제한·IP 당 접속 수 (규칙 + 실제 서버)
import { WebSocket } from 'ws';
import { createLimiter, groupOf, LIMITS } from '../server/ratelimit.js';
import { createIpLimiter } from '../server/iplimit.js';
import { startServer, connect, getStatus, check, failed, sleep } from './helpers.mjs';

console.log('[빈도 제한 규칙]');
let t = 0;
const send = (L, type) => L.all() && L.kind(type);
{
  const L = createLimiter(() => t);
  let ok = 0;
  for (let i = 0; i < 30 * 60; i++) { t += 1000 / 30; if (send(L, 'cmd')) ok++; if (i % 30 === 0 && !send(L, 'ping')) ok = -1e9; }
  check(ok === 1800 && !L.kick(), '정상 플레이(cmd 30/초 + ping 1/초, 1분)는 하나도 버리지 않는다');
  t += 4000;
  let burst = 0;
  for (let i = 0; i < 120; i++) if (send(L, 'cmd')) burst++;
  check(burst === 120 && !L.kick(), '4초 밀렸다 한꺼번에 온 입력도 통과');
}
{
  const L = createLimiter(() => t);
  let ok = 0;
  for (let i = 0; i < 100; i++) if (send(L, 'fr+')) ok++;
  check(ok === LIMITS.lobby[1] && !L.kick(), `로비 요청 도배는 ${LIMITS.lobby[1]}개까지만`);
  check(send(L, 'cmd'), '로비 한도를 다 써도 입력은 따로 센다');
  t += 1000;
  check(send(L, 'fr+'), '시간이 지나면 다시 보낼 수 있다');
}
{
  const L = createLimiter(() => t);
  for (let i = 0; i < 1000; i++) L.all();
  check(L.kick(), '계속 쏟아내면 끊을 대상이 된다');
}
check(groupOf('__proto__') === 'other' && groupOf('constructor') === 'other', '이상한 종류 이름은 other');

console.log('[IP 당 접속 수 규칙]');
{
  const L = createIpLimiter({ max: 2 });
  const a = L.enter('203.0.113.5'), b = L.enter('::ffff:203.0.113.5');
  check(a && b && L.enter('203.0.113.5') === null, '같은 IP 는 한도까지만 (::ffff: 표기도 같은 IP)');
  check(!!L.enter('203.0.113.6'), '다른 IP 는 따로 센다');
  a(); a();
  check(!!L.enter('203.0.113.5') && L.enter('203.0.113.5') === null, '나가면 자리가 하나만 난다 (두 번 불러도)');
  check([1, 2, 3, 4].every(() => L.enter('127.0.0.1')), '이 컴퓨터에서 온 접속은 세지 않는다');
  const off = createIpLimiter({ max: 0 });
  check([1, 2, 3, 4].every(() => off.enter('203.0.113.5')), '0 이면 끔');
}

console.log('[실제 서버]');
const srv = await startServer();
try {
  const good = await connect(srv.port, '정상').ready();
  const bad = new WebSocket(`ws://localhost:${srv.port}`);
  let closed = false;
  bad.on('close', () => { closed = true; }); bad.on('error', () => {});
  await new Promise(res => bad.on('open', res));
  for (let i = 0; i < 2000; i++) bad.send('쓰레기', () => {}); // JSON 이 아니어도 센다
  for (let i = 0; i < 50 && !closed; i++) await sleep(100);
  check(closed, '도배하는 연결은 서버가 끊는다');
  good.send({ t: 'stats' });
  check(!!(await good.waitFor('profile')) && (await getStatus(srv.port)).online === 1, '다른 접속자는 영향이 없다');
  const big = new WebSocket(`ws://localhost:${srv.port}`);
  big.on('error', () => {});
  await new Promise(res => big.on('open', res));
  const bigClosed = new Promise(res => big.on('close', res));
  big.send('x'.repeat(40 * 1024));
  await bigClosed; await sleep(300);
  check(srv.child.exitCode === null && (await getStatus(srv.port)).online === 1, '너무 큰 메시지를 보내도 서버는 꺼지지 않는다');
  good.close();
} finally { srv.stop(); }

console.log('[실제 서버 · IP 당 접속 수]');
const srv2 = await startServer({ MAX_CONN_PER_IP: '2', IP_LIMIT_LOCAL: '1' });
try {
  const a = await connect(srv2.port, '하나').ready(), b = await connect(srv2.port, '둘').ready();
  const third = new WebSocket(`ws://localhost:${srv2.port}`);
  third.on('error', () => {});
  const code = await new Promise(res => third.on('close', res));
  check(code === 4001, `한도를 넘은 접속은 거절 (닫기 코드 ${code})`);
  check((await getStatus(srv2.port)).online === 2, '먼저 접속한 사람은 그대로');
  a.close(); await sleep(300);
  const c = await connect(srv2.port, '셋').ready();
  check(!!c.acc, '한 명이 나가면 다시 들어올 수 있다');
  b.close(); c.close();
} finally { srv2.stop(); }
process.exit(failed() ? 1 : 0);
