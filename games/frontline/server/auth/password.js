// 비밀번호 · 복구 코드 해시 (scrypt). 원문은 어디에도 저장하거나 기록하지 않는다.
//   계산이 무거워서(그게 목적) 한 번에 2개만 돌리고 줄이 길면 거절한다 → 로그인 폭주가 경기를 느리게 하지 않는다
import crypto from 'node:crypto';

const COST = { N: 16384, r: 8, p: 1 }, KEYLEN = 32;
const PARALLEL = 2, MAX_WAIT = 24;
let running = 0;
const waiting = [];
export class Busy extends Error {}

async function slot(fn) {
  if (running >= PARALLEL) {
    if (waiting.length >= MAX_WAIT) throw new Busy('busy');
    await new Promise(res => waiting.push(res)); // 앞 작업이 자리를 넘겨준다
  } else running++;
  try { return await fn(); }
  finally { const next = waiting.shift(); if (next) next(); else running--; }
}
const derive = (secret, salt, cost) => new Promise((res, rej) => crypto.scrypt(secret.normalize('NFKC'), salt, KEYLEN, cost, (e, k) => (e ? rej(e) : res(k))));

export const hashSecret = secret => slot(async () => {
  const salt = crypto.randomBytes(16);
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64url')}$${(await derive(secret, salt, COST)).toString('base64url')}`;
});
export const verifySecret = (secret, stored) => slot(async () => {
  const [, N, r, p, salt, key] = String(stored).split('$');
  const want = Buffer.from(key || '', 'base64url');
  const got = await derive(secret, Buffer.from(salt || '', 'base64url'), { N: Number(N), r: Number(r), p: Number(p) });
  return want.length === got.length && crypto.timingSafeEqual(want, got);
});

// 복구 코드: 비밀번호를 잊었을 때 쓰는 한 번짜리 열쇠. 헷갈리는 글자(0/O, 1/I)는 뺀다
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newRecoveryCode = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CHARS[crypto.randomInt(CHARS.length)]).join('')).join('-');
export const normalizeRecovery = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
