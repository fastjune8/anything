// 접속자의 IP 주소
//   기본: 소켓 주소를 그대로 쓴다. X-Forwarded-For 헤더는 접속자가 꾸밀 수 있어 믿지 않는다.
//   TRUST_PROXY=1: 같은 컴퓨터의 프록시(Caddy 등)를 거쳐 온 접속만, 프록시가 마지막에 덧붙인 주소를 쓴다.
import { TRUST_PROXY } from './config.js';

export const cleanIp = a => String(a || '').replace(/^::ffff:/, '');
export const isLocalIp = ip => ip === '::1' || ip.startsWith('127.');

export function clientIp(req, trust = TRUST_PROXY) {
  const remote = cleanIp(req.socket.remoteAddress);
  if (!trust || !isLocalIp(remote)) return remote;
  const last = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
  return last ? cleanIp(last) : remote;
}

// 브라우저가 보내는 Origin(어느 사이트의 페이지인가) 확인: 다른 사이트의 페이지가 방문자 브라우저로 이 서버에 접속하는 것을 막는다.
//   Origin 이 없으면 브라우저가 아니다(봇·테스트) → 통과 (Origin 은 보안 경계가 아니라 '남의 웹페이지' 차단용)
//   sameHostAnyPort = 개발 서버: 같은 컴퓨터의 다른 포트(장애 재현 프록시)도 허용
export function originAllowed(req, { allowed = [], sameHostAnyPort = false } = {}) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (allowed.includes(origin)) return true;
  try {
    const o = new URL(origin), h = new URL(`${o.protocol}//${req.headers.host}`);
    return o.host === h.host || (sameHostAnyPort && o.hostname === h.hostname);
  } catch { return false; }
}
