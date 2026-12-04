// IP 하나가 쓸 수 있는 양의 제한 (연결마다 세는 빈도 제한을 연결을 여러 개 열어 피하는 것을 막는다). 주소는 clientip.js 로 구한 것.
//   ※ 지금은 IPv4 로만 받는다 (index.js '0.0.0.0'). IPv6 를 열면 주소를 /64 단위로 묶어야 한다.
import { cleanIp, isLocalIp } from './clientip.js';

// 동시 접속 수. max = IP 당 접속 수 (0 = 끔). countLocal = 이 컴퓨터에서 온 접속도 센다 (기본은 안 센다: 개발·부하 시험)
export function createIpLimiter({ max, countLocal = false }) {
  const count = new Map();
  return {
    // 자리가 있으면 '나갈 때 부를 함수', 없으면 null
    enter(address) {
      const ip = cleanIp(address);
      if (!max || (!countLocal && isLocalIp(ip))) return () => {};
      const n = count.get(ip) || 0;
      if (n >= max) return null;
      count.set(ip, n + 1);
      let left = false;
      return () => {
        if (left) return;
        left = true;
        const k = count.get(ip) - 1;
        if (k > 0) count.set(ip, k); else count.delete(ip);
      };
    },
  };
}

// 시간당 횟수 (새 계정 만들기). windowMs 안에 max 번까지 (0 = 끔)
export function createQuota({ max, windowMs = 3600000, countLocal = false, now = Date.now }) {
  const seen = new Map(); // ip → { n, until }
  let sweptAt = now();
  return {
    take(address) {
      const ip = cleanIp(address), t = now();
      if (!max || (!countLocal && isLocalIp(ip))) return true;
      if (t - sweptAt > windowMs) { sweptAt = t; for (const [k, v] of seen) if (v.until <= t) seen.delete(k); }
      let e = seen.get(ip);
      if (!e || e.until <= t) seen.set(ip, e = { n: 0, until: t + windowMs });
      if (e.n >= max) return false;
      e.n++; return true;
    },
  };
}

// IP 하나의 요청 빈도 (토큰 버킷): 1초에 rate 번씩 차고 burst 까지 모인다 (0 = 끔). 같은 공유기의 여러 사람이 한 번에 게임을 받아도 되게 넉넉하게
export function createRate({ rate, burst, countLocal = false, now = Date.now }) {
  const seen = new Map(); // ip → { n, at }
  let sweptAt = now();
  return {
    take(address) {
      const ip = cleanIp(address), t = now();
      if (!rate || (!countLocal && isLocalIp(ip))) return true;
      if (t - sweptAt > 60000) { sweptAt = t; for (const [k, v] of seen) if (v.n + ((t - v.at) / 1000) * rate >= burst) seen.delete(k); }
      let b = seen.get(ip);
      if (!b) seen.set(ip, b = { n: burst, at: t });
      b.n = Math.min(burst, b.n + ((t - b.at) / 1000) * rate); b.at = t;
      if (b.n < 1) return false;
      b.n -= 1; return true;
    },
  };
}
