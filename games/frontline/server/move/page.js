// 옛 주소(HTTP · IP)의 이사 안내 페이지. 그 주소의 브라우저 저장소에 있는 계정 열쇠와 설정을 읽어 새 주소로 넘긴다.
//   새 주소에서는 확인을 받은 뒤 열쇠를 새것으로 바꾼다 (암호화 없던 주소에서 쓰던 열쇠는 폐기)
import http from 'node:http';
import crypto from 'node:crypto';
import { MOVE_HASH, MOVE_KEYS } from '../../shared/move.js';
import { createRate } from '../iplimit.js';
import { clientIp } from '../clientip.js';
import { HTTP_RATE, HTTP_BURST, IP_LIMIT_LOCAL } from '../config.js';

const script = to => `
const to = ${JSON.stringify(to)};
const data = {};
try { for (const k of ${JSON.stringify(MOVE_KEYS)}) { const v = localStorage.getItem(k); if (v !== null) data[k] = v; } } catch {}
const $ = id => document.getElementById(id);
if (data.fd_token) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  const url = to + '/' + ${JSON.stringify(MOVE_HASH)} + btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  $('go').href = url; $('go').textContent = '내 계정을 가지고 이동하기';
  $('text').textContent = '이 브라우저의 계정을 새 주소로 옮깁니다…';
  setTimeout(() => location.replace(url), 1200);
} else $('text').textContent = '이 브라우저에는 옮길 계정이 없습니다. 예전에 게임하던 브라우저로 이 주소에 들어오면 계정을 옮길 수 있습니다.';
`;

export function movePage(to) {
  const code = script(to), name = new URL(to).host;
  const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FRONTIER 주소 이전</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d1116;color:#e8edf2;font:15px/1.7 system-ui,sans-serif;text-align:center}main{max-width:420px;padding:24px}h1{letter-spacing:.08em}a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:6px;background:#ff4b3a;color:#fff;font-weight:700;text-decoration:none}</style>
<main><h1>FRONTIER</h1><p>게임 주소가 <b>${name}</b> 로 바뀌었습니다.</p><p id="text">확인하는 중…</p><a id="go" href="${to}/">새 주소로 가기</a></main><script>${code}</script></html>`;
  const csp = `default-src 'none'; script-src 'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;
  return { html, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': csp, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' } };
}

export function sendMovePage(req, res, to) {
  const page = movePage(to);
  res.writeHead(200, page.headers);
  res.end(req.method === 'HEAD' ? undefined : page.html);
}

// 옛 주소 전용 서버: 어떤 경로로 와도 이 페이지만 보여 준다. 게임 파일·접속은 주지 않는다
export function createMoveServer(to) {
  const requests = createRate({ rate: HTTP_RATE, burst: HTTP_BURST, countLocal: IP_LIMIT_LOCAL });
  const server = http.createServer((req, res) => {
    if (!requests.take(clientIp(req, false))) { res.writeHead(429, { 'Retry-After': '2' }).end('Too many requests'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    sendMovePage(req, res, to);
  });
  server.headersTimeout = 10000; server.requestTimeout = 15000; server.maxConnections = 200;
  return server;
}
