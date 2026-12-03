// 서버 진입점: HTTP + WebSocket 을 묶어서 시작한다
import { MODES } from '../shared/modes.js';
import { PORT, BIND_HOST, lanAddresses } from './config.js';
import { flushAccounts } from './lobby/accounts.js';
import { createHttpServer } from './http.js';
import { attachWebSocket } from './net.js';
import './chaos.js';

const server = createHttpServer();
const wss = attachWebSocket(server);

// 종료(배포·재시작·Ctrl+C): 저장하지 못한 계정을 저장하고, 접속자에게 '서버 재시작' 이라고 알린 뒤 끝낸다
let closing = false;
function shutdown(code) {
  if (closing) return;
  closing = true;
  try { flushAccounts(); } catch (e) { console.error('[저장 실패]', e); code = 1; }
  for (const ws of wss.clients) ws.close(1012);
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
// 예상하지 못한 오류: 상태를 믿을 수 없으므로 저장하고 끝낸다 (라이브는 systemd 가 다시 켠다)
process.on('uncaughtException', e => { console.error('[치명적 오류]', e); shutdown(1); });

server.listen(PORT, BIND_HOST, () => {
  console.log('\n  FRONTIER 서버 실행 중\n');
  console.log(`  이 컴퓨터:        http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  같은 네트워크:    http://${ip}:${PORT}`);
  console.log(`\n  모드: ${Object.values(MODES).map(m => `${m.name}(최대 ${m.max}명)`).join(', ')}  (Ctrl+C 로 종료)\n`);
});
