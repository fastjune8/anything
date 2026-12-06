// 서버 설정: 환경변수와 경로 (여기서만 process.env 를 읽는다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CLIENT_DIR = path.join(ROOT, 'client');
export const SHARED_DIR = path.join(ROOT, 'shared');
export const CONTENT_DIR = path.join(ROOT, 'content'); // 맵·무기·스킬 데이터 (스튜디오가 쓴다)
export const STUDIO_DIR = path.join(ROOT, 'studio');   // FRONTIER Studio (개발 서버에서만 제공)
export const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
export const QUARKS_DIR = path.join(ROOT, 'node_modules', 'three.quarks');
export const QUARKS_CORE_DIR = path.join(ROOT, 'node_modules', 'quarks.core');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data'); // 계정·전적 저장 (git 에 올리지 않는다)

export const PORT = Number(process.env.PORT) || 3000;
export const APP_ENV = process.env.APP_ENV || 'dev'; // dev | prod | test
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
export const STARTED_AT = Date.now();

// 테스트에서 시간을 줄이려고 환경변수로 바꿀 수 있다
export const goalFor = cfg => Number(process.env.GOAL) || cfg.goal;
export const matchMsFor = cfg => (process.env.MATCH_SECONDS ? Number(process.env.MATCH_SECONDS) * 1000 : cfg.minutes * 60000);
export const FORCE_MAP = process.env.FORCE_MAP || ''; // 개발·테스트: 맵 순환을 끄고 이 맵 하나만 쓴다 (테스트가 맵 좌표를 가정하므로 tests/helpers.mjs 가 기본으로 켠다)
export const RESULTS_MS = process.env.RESULTS_SECONDS ? Number(process.env.RESULTS_SECONDS) * 1000 : 15000; // 결과 화면 (재매치/로비 선택)
export const VICTORY_MS = process.env.VICTORY_SECONDS ? Number(process.env.VICTORY_SECONDS) * 1000 : 3500;  // 승리 연출
export const botFillFor = cfg => (process.env.BOT_FILL !== undefined ? Number(process.env.BOT_FILL) : cfg.fill);
export const respawnFor = cfg => (process.env.RESPAWN_SECONDS ? Number(process.env.RESPAWN_SECONDS) : cfg.respawn);
// ───── 접속 보호 (docs/SERVER.md). 숫자는 0 = 끔 ─────
const count = (name, fallback) => (/^\d+$/.test(process.env[name] || '') ? Number(process.env[name]) : fallback);
export const MAX_CONNECTIONS = count('MAX_CONNECTIONS', 200);   // 서버 전체 동시 접속
export const MAX_CONN_PER_IP = count('MAX_CONN_PER_IP', 16);    // 같은 공유기(기숙사·학교·PC방)의 사람들은 IP 하나를 함께 쓰므로 너무 낮추지 않는다
export const MAX_NEW_ACCOUNTS = count('MAX_NEW_ACCOUNTS', 60);  // IP 하나가 1시간에 만들 수 있는 새 계정
export const HELLO_TIMEOUT_MS = count('HELLO_TIMEOUT_MS', 15000) || 15000; // 접속하고 이 시간 안에 hello 가 없으면 끊는다
export const IP_LIMIT_LOCAL = process.env.IP_LIMIT_LOCAL === '1'; // 이 컴퓨터에서 온 접속도 IP 제한에 센다 (테스트용)
export const TRUST_PROXY = process.env.TRUST_PROXY === '1';     // 같은 컴퓨터의 프록시 뒤에 있을 때만 켠다
export const ALLOWED_ORIGINS = String(process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean); // 같은 주소 말고도 접속을 허용할 사이트
export const DEV_REMOTE = process.env.DEV_REMOTE === '1';       // 개발 서버: 다른 컴퓨터에서의 스튜디오 저장 허용
export const WS_COMPRESS = process.env.WS_COMPRESS === '1';   // WebSocket 압축: 전송량은 크게 줄고 CPU·메모리를 더 쓴다 (docs/SERVER.md)
export const BIND_HOST = process.env.BIND_HOST || '0.0.0.0';    // 프록시 뒤에서는 127.0.0.1
export const PERSIST = process.env.PERSIST !== 'off';
export const PASS_ENDS = Date.parse(process.env.PASS_ENDS || '') || 0; // 배틀패스 시즌 종료 시각 바꾸기 (0 = content/pass.json). 시험용
// 입력 큐 (기본 켜짐): 받은 입력을 바로 몰아서 처리하지 않고 한 tick 에 1~2개씩 처리한다. 끄면 예전 방식 (시험 비교용)
export const INPUT_QUEUE = process.env.INPUT_QUEUE !== 'off';
export const PERF_LOG = process.env.PERF_LOG === '1'; // 1초마다 서버 성능 요약을 로그로 (개발·측정용)   // 테스트는 계정 파일을 쓰지 않는다

export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  }
  return out;
}
export const MAX_AUTH_TRIES = count('MAX_AUTH_TRIES', 30);       // IP 하나가 10분에 보낼 수 있는 로그인·가입 시도
export const MAX_REGISTRATIONS = count('MAX_REGISTRATIONS', 10); // IP 하나가 1시간에 만들 수 있는 아이디
// 비밀번호 로그인: 암호화되지 않은 라이브(HTTP)에서는 켜지 않는다. 라이브는 HTTPS 프록시 뒤(TRUST_PROXY=1)이면 자동으로 켜진다. AUTH=on|off 로 강제
export const AUTH_ENABLED = process.env.AUTH === 'on' || (process.env.AUTH !== 'off' && (APP_ENV !== 'prod' || TRUST_PROXY));
export const GOOGLE_CLIENT_ID = AUTH_ENABLED ? String(process.env.GOOGLE_CLIENT_ID || '').trim() : ''; // 비어 있으면 구글 로그인 버튼이 없다
// 주소 이전: MOVE_TO(새 주소, 예: https://example.com)를 정하면 옛 주소(MOVE_HOST:MOVE_PORT, 기본은 이 컴퓨터의 네트워크 주소와 PORT)에서 이사 안내 페이지를 연다 (server/move/)
export const MOVE_TO = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(process.env.MOVE_TO || '') ? process.env.MOVE_TO : '';
export const MOVE_HOST = process.env.MOVE_HOST || lanAddresses()[0] || '';
export const MOVE_PORT = Number(process.env.MOVE_PORT) || PORT;
// 이용 통계 (client/js/analytics.js). POSTHOG_KEY 는 PostHog 의 '프로젝트' 키(phc_…, 브라우저에 공개되는 값)만 받는다. 비어 있으면 아무것도 보내지 않는다
export const POSTHOG_KEY = /^phc_[A-Za-z0-9]+$/.test(String(process.env.POSTHOG_KEY || '').trim()) ? process.env.POSTHOG_KEY.trim() : '';
export const POSTHOG_HOST = process.env.POSTHOG_HOST === 'https://eu.i.posthog.com' ? 'https://eu.i.posthog.com' : 'https://us.i.posthog.com';
export const GOOGLE_CERTS_URL = (APP_ENV === 'test' && process.env.GOOGLE_CERTS_URL) || 'https://www.googleapis.com/oauth2/v3/certs'; // 시험에서만 바꾼다
export const HTTP_RATE = count('HTTP_RATE', 100);   // IP 하나의 HTTP 요청: 1초에 이만큼씩 (0 = 끔)
export const HTTP_BURST = count('HTTP_BURST', 3000); // 한꺼번에 (처음 접속은 파일 수백 개를 받는다)
// 수익화 (server/lobby/billing.js): MONETIZE=test 는 시험 지급, MONETIZE=ads 는 승인된 H5 광고 보상용이다.
export const MONETIZE_TEST = APP_ENV !== 'prod' && process.env.MONETIZE === 'test';
export const MONETIZE_ADS = APP_ENV === 'prod' && process.env.MONETIZE === 'ads';
export const AD_SECONDS = APP_ENV !== 'prod' ? count('AD_SECONDS', 0) : 0; // 시험 광고 길이 바꾸기 (0 = content/store.json)

// 실제 결제 (Paddle, server/payments/paddle.js). 세 값이 모두 있어야 켜진다. 비밀 값은 /etc/frontier.env 에만 두고 git·채팅에 쓰지 않는다
//   PADDLE_ENV = sandbox | production · PADDLE_CLIENT_TOKEN = 브라우저용 공개 토큰 · PADDLE_WEBHOOK_SECRET = 알림 서명 키(비밀)
//   PADDLE_ALLOW = 쉼표로 나눈 계정 번호: 있으면 그 계정만 결제할 수 있다 (소프트 런치)
const PADDLE_ENV = process.env.PADDLE_ENV === 'production' ? 'production' : 'sandbox';
const PADDLE_TOKEN = String(process.env.PADDLE_CLIENT_TOKEN || '').trim();
const PADDLE_SECRET = String(process.env.PADDLE_WEBHOOK_SECRET || '').trim();
export const PADDLE = PADDLE_TOKEN && PADDLE_SECRET && /^[A-Za-z0-9_.-]+$/.test(PADDLE_TOKEN)
  ? { env: PADDLE_ENV, token: PADDLE_TOKEN, secret: PADDLE_SECRET, allow: String(process.env.PADDLE_ALLOW || '').split(',').map(Number).filter(Number.isInteger) }
  : null;
