// 결제 알림의 HTTP 경로: 설정이 없으면 닫혀 있고, 있으면 서명을 확인한다 (상품 처리는 paddle.test.mjs)
import crypto from 'node:crypto';
import { check, failed, startServer } from './helpers.mjs';

const post = (port, body, sig) => fetch(`http://127.0.0.1:${port}/payments/paddle`, { method: 'POST', body, headers: sig ? { 'Paddle-Signature': sig } : {} });

console.log('[결제 설정 없음]');
{
  const srv = await startServer();
  try { check((await post(srv.port, '{}', 'ts=1;h1=x')).status === 404, '설정이 없으면 알림 주소가 닫혀 있다'); }
  finally { srv.stop(); }
}
console.log('[결제 설정 있음]');
{
  const srv = await startServer({ PADDLE_ENV: 'sandbox', PADDLE_CLIENT_TOKEN: 'test_tok', PADDLE_WEBHOOK_SECRET: 'whsec_x' });
  try {
    const ts = Math.floor(Date.now() / 1000), body = JSON.stringify({ event_id: 'evt_1', event_type: 'customer.created', data: {} });
    const good = `ts=${ts};h1=${crypto.createHmac('sha256', 'whsec_x').update(`${ts}:${body}`).digest('hex')}`;
    check((await post(srv.port, body)).status === 400, '서명이 없으면 400');
    check((await post(srv.port, body, 'ts=1;h1=bad')).status === 400, '틀린 서명은 400');
    const ok = await post(srv.port, body, good);
    check(ok.status === 200 && (await ok.text()) === 'ignored:type', '맞는 서명은 200 (관심 없는 종류는 무시)');
    const again = await post(srv.port, body, good);
    check(again.status === 200 && (await again.text()) === 'duplicate', '같은 알림을 다시 받아도 200 · 중복');
    check((await post(srv.port, 'x'.repeat(70000), good)).status !== 200, '너무 큰 본문은 받지 않는다');
    const csp = (await fetch(`http://127.0.0.1:${srv.port}/`)).headers.get('content-security-policy') || '';
    check(csp.includes('https://cdn.paddle.com'), '결제가 켜지면 CSP 에 Paddle 이 들어간다');
  } finally { srv.stop(); }
}
process.exit(failed() ? 1 : 0);
