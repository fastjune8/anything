// 구글 로그인: 브라우저가 구글에서 받은 ID 토큰(JWT)의 서명과 내용을 확인한다. 이메일·이름은 읽거나 저장하지 않고 구글 계정 번호(sub)만 쓴다.
import crypto from 'node:crypto';
import { GOOGLE_CLIENT_ID, GOOGLE_CERTS_URL } from '../config.js';

const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
let cache = { keys: new Map(), until: 0, at: 0 };

async function keyFor(kid, now) {
  // 모르는 kid 는 키가 바뀐 것일 수 있으니 다시 받되, 가짜 kid 로 계속 받게 만들지 못하게 1분에 한 번까지
  if (now > cache.until || (!cache.keys.has(kid) && now - cache.at > 60000)) {
    const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`구글 공개키를 받지 못함 (${res.status})`);
    const { keys } = await res.json();
    const age = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600;
    cache = { keys: new Map(keys.map(k => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])), until: now + age * 1000, at: now };
  }
  return cache.keys.get(kid) || null;
}
const part = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

// 맞으면 sub(구글 계정 번호), 아니면 null. nonce = 이 접속에 서버가 준 값 (다른 곳에서 얻은 토큰을 다시 쓰지 못하게)
export async function verifyGoogle(credential, nonce, now = Date.now()) {
  if (!GOOGLE_CLIENT_ID || typeof credential !== 'string' || credential.length > 4096) return null;
  const [h, p, sig] = credential.split('.');
  let head, body;
  try { head = part(h); body = part(p); } catch { return null; }
  if (head.alg !== 'RS256' || typeof head.kid !== 'string') return null;
  const key = await keyFor(head.kid, now);
  if (!key || !crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(sig || '', 'base64url'))) return null;
  const t = now / 1000;
  if (!ISSUERS.has(body.iss) || body.aud !== GOOGLE_CLIENT_ID || !(body.exp > t - 30) || !(body.iat < t + 300) || body.nonce !== nonce) return null;
  return typeof body.sub === 'string' && body.sub ? body.sub : null;
}
