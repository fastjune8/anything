// WebSocket: 연결 하나 = 세션 하나 (로비와 경기를 같은 연결로). 첫 메시지는 hello, 그 뒤는 server/lobby/hub.js 가 나눈다.
// 메시지 종류는 docs/PROTOCOL.md, 접속 보호는 docs/SERVER.md
import { WebSocketServer } from 'ws';
import { hello, onMessage, dropSession, BANNED_CLOSE } from './lobby/hub.js';
import { hasAccount } from './lobby/accounts.js';
import { perf } from './perf.js';
import { createLimiter } from './ratelimit.js';
import { createIpLimiter, createQuota } from './iplimit.js';
import { clientIp, originAllowed } from './clientip.js';
import { APP_ENV, ALLOWED_ORIGINS, MAX_CONNECTIONS, MAX_CONN_PER_IP, MAX_NEW_ACCOUNTS, IP_LIMIT_LOCAL, HELLO_TIMEOUT_MS, WS_COMPRESS } from './config.js';

// 닫기 코드 (client/js/net.js 가 안내를 띄운다)
export const CLOSE = { IP_FULL: 4001, SERVER_FULL: 4002, NEW_ACCOUNTS: 4003, NO_HELLO: 4004, BANNED: BANNED_CLOSE };
// 압축 설정: 가장 빠른 단계, 연결마다 작은 사전(4KB)을 이어 써서 반복되는 상태 메시지를 줄인다
const DEFLATE = { threshold: 256, serverMaxWindowBits: 12, zlibDeflateOptions: { level: 1, memLevel: 5 } };
const MAX_BACKLOG = 4 * 1024 * 1024; // 보낼 것이 이만큼 밀린 연결은 못 받고 있는 것 → 끊는다 (서버 메모리 보호)

export function attachWebSocket(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer, maxPayload: 32 * 1024, perMessageDeflate: WS_COMPRESS ? DEFLATE : false,
    verifyClient: ({ req }) => originAllowed(req, { allowed: ALLOWED_ORIGINS, sameHostAnyPort: APP_ENV !== 'prod' }),
  });
  const ips = createIpLimiter({ max: MAX_CONN_PER_IP, countLocal: IP_LIMIT_LOCAL });
  const newAccounts = createQuota({ max: MAX_NEW_ACCOUNTS, countLocal: IP_LIMIT_LOCAL });
  let open = 0, warnedAt = 0;
  const warn = text => { if (Date.now() - warnedAt > 10000) { warnedAt = Date.now(); console.warn(`[접속 제한] ${text}`); } };
  const refuse = (ws, code) => { ws.close(code); setTimeout(() => ws.terminate(), 1000).unref(); }; // 닫기에 응하지 않아도 곧 정리

  wss.on('connection', (ws, req) => {
    // 'error' 를 받는 곳이 없으면 규격에 어긋난 메시지(너무 큰 것 등) 하나에 서버 전체가 꺼진다. 연결은 ws 가 알아서 닫는다
    ws.on('error', () => {});
    if (MAX_CONNECTIONS && open >= MAX_CONNECTIONS) { warn(`전체 접속이 ${MAX_CONNECTIONS}개라 거절합니다`); return refuse(ws, CLOSE.SERVER_FULL); }
    const ip = clientIp(req), leave = ips.enter(ip);
    if (!leave) { warn(`${ip}: IP 당 ${MAX_CONN_PER_IP}개를 넘어 거절합니다`); return refuse(ws, CLOSE.IP_FULL); }
    open++;
    let s = null, warned = false, kicked = false;
    const limit = createLimiter();
    // 로그인하지 않고 자리만 차지하는 연결은 끊는다
    const helloTimer = setTimeout(() => refuse(ws, CLOSE.NO_HELLO), HELLO_TIMEOUT_MS);
    helloTimer.unref();
    // 한도를 넘은 메시지는 버린다. 기록은 연결마다 한 번 (로그 도배 방지), 계속 넘으면 끊는다
    const drop = () => {
      if (!warned) { warned = true; console.warn(`[빈도 제한] 계정 ${s ? s.id : '(로그인 전)'}: 메시지가 너무 많아 버립니다`); }
      if (limit.kick()) { kicked = true; console.warn(`[빈도 제한] 계정 ${s ? s.id : '(로그인 전)'}: 연결을 끊습니다`); ws.terminate(); }
    };
    // 접속자가 보낸 값 때문에 난 오류가 서버를 끄지 않게, 처리 전체를 감싼다
    const handle = m => {
      if (m.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', c: Number.isFinite(m.c) ? m.c : 0, n: s && s.room ? s.room.tickN : 0 })); return; } // RTT 측정 (로그인 전에도 된다)
      if (m.t === 'hello') {
        if (s || ws.readyState !== 1) return;
        if (!hasAccount(m.token) && !newAccounts.take(ip)) { warn(`${ip}: 새 계정을 너무 많이 만들어 거절합니다`); refuse(ws, CLOSE.NEW_ACCOUNTS); return; }
        s = hello(ws, m, ip); clearTimeout(helloTimer); return; // 정지된 계정이면 null (연결은 hello 가 닫는다)
      }
      if (s) onMessage(s, m);
    };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', raw => {
      if (kicked) return;
      perf.in(raw.length);
      if (!limit.all()) return drop();
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (!limit.kind(m.t)) return drop();
      try { handle(m); } catch (e) { console.error('[메시지 처리 오류]', m.t.slice(0, 20), e); }
    });
    ws.on('close', () => {
      open--; clearTimeout(helloTimer); leave();
      if (s) try { dropSession(s); } catch (e) { console.error('[접속 종료 처리 오류]', e); }
    });
  });
  // 끊긴 연결 정리 (25초마다 확인) · 너무 밀린 연결 정리 (1초마다)
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false; ws.ping();
    }
  }, 25000).unref();
  setInterval(() => { for (const ws of wss.clients) if (ws.bufferedAmount > MAX_BACKLOG) ws.terminate(); }, 1000).unref();
  return wss;
}
