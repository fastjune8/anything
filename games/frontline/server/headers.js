// 모든 HTTP 응답의 보호 헤더. 콘텐츠 보안 정책(CSP): 페이지가 우리 서버(와 켜 둔 경우 구글 로그인) 말고는 어떤 코드도 실행하지 않게 한다. 통계를 켜면 그 주소로 보내기만 허용한다.
//   채팅·이름 같은 남의 글자가 실수로 HTML 이 되어도 그 안의 스크립트는 돌지 않는다
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { APP_ENV, CLIENT_DIR, GOOGLE_CLIENT_ID, POSTHOG_HOST, POSTHOG_KEY, TRUST_PROXY, PADDLE } from './config.js';

// index.html 의 importmap 만은 페이지 안에 있어야 한다 → 내용의 해시로 허용 (파일이 바뀌면 다시 계산)
let importmap = { at: 0, hash: '' };
function importmapHash() {
  const file = path.join(CLIENT_DIR, 'index.html'), at = fs.statSync(file).mtimeMs;
  if (at !== importmap.at) {
    const body = /<script type="importmap">([\s\S]*?)<\/script>/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '';
    importmap = { at, hash: `'sha256-${crypto.createHash('sha256').update(body.replace(/\r\n/g, '\n')).digest('base64')}'` };
  }
  return importmap.hash;
}

export function gamePolicy() {
  const google = GOOGLE_CLIENT_ID ? 'https://accounts.google.com/gsi/' : '';
  const ads = ['https://pagead2.googlesyndication.com', 'https://googleads.g.doubleclick.net', 'https://tpc.googlesyndication.com', 'https://*.adtrafficquality.google', 'https://www.google.com'];
  const list = {
    'default-src': ["'self'"],
    'script-src': ["'self'", importmapHash(), google && `${google}client`, PADDLE && 'https://cdn.paddle.com', ...ads],
    'style-src': ["'self'", "'unsafe-inline'", google && `${google}style`, PADDLE && 'https://cdn.paddle.com'],
    'img-src': ["'self'", 'data:', 'blob:', PADDLE && 'https://*.paddle.com', ...ads],
    'media-src': ["'self'", 'data:', 'blob:'],
    'connect-src': ["'self'", 'data:', 'blob:', google, ...ads, POSTHOG_KEY && POSTHOG_HOST, PADDLE && 'https://*.paddle.com', APP_ENV !== 'prod' && 'ws:'], // 개발: 네트워크 장애 재현 프록시(다른 포트)
    'worker-src': ["'self'", 'blob:'],
    'frame-src': [...ads, google, PADDLE && 'https://*.paddle.com'], // 결제창 (구성이 있을 때만). 샌드박스에서 실제 필요한 도메인을 확인할 것
    'frame-ancestors': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
  };
  return Object.entries(list).map(([k, v]) => `${k} ${v.filter(Boolean).join(' ')}`).join('; ');
}

export function protect(res, page) {
  res.setHeader('X-Content-Type-Options', 'nosniff');   // 파일 종류를 브라우저가 멋대로 추측하지 않게
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');       // 다른 사이트가 이 게임을 틀 안에 넣지 못하게
  res.setHeader('Referrer-Policy', GOOGLE_CLIENT_ID ? 'strict-origin-when-cross-origin' : 'no-referrer'); // 구글 로그인은 어느 사이트인지 알아야 동작한다
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (TRUST_PROXY) res.setHeader('Strict-Transport-Security', 'max-age=15552000'); // HTTPS 프록시 뒤: 다음부터 HTTPS 로만
  if (page) res.setHeader('Content-Security-Policy', gamePolicy());
}
