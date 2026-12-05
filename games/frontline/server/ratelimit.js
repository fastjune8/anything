// 연결 하나가 보내는 메시지의 빈도 제한 (토큰 버킷): 이용권이 1초에 rate 장씩 차고(최대 burst), 메시지 하나에 1장. 없으면 버린다.
//   문지기 두 명: ① all() = JSON 해석 전 전체 개수  ② kind(t) = 해석 후 종류별 개수
//   버린 것이 계속 많으면 kick() 이 true → 연결을 끊는다
//   ※ 연결마다 센다. IP 별 접속 수 제한은 iplimit.js, 로그인 시도 제한은 auth/service.js
export const LIMITS = { // [초당 충전, 최대 보관]
  all: [100, 200],
  cmd: [60, 120],    // 정상 약 30번/초. 네트워크가 밀렸다 한꺼번에 오는 것(약 4초 분량)까지 허용
  ping: [3, 10],     // 정상 1번/초
  lobby: [5, 20],    // 버튼을 눌러서 보내는 것
  other: [10, 20],
  strike: [20, 300], // 버려도 봐주는 양. 다 쓰면 끊는다
};
const LOBBY = new Set(['hello', 'name', 'lo', 'fr+', 'fra', 'fr-', 'pinv', 'pjoin', 'pleave', 'qm', 'rooms', 'rcreate', 'rjoin', 'stats', 'shop', 'buy', 'passbuy', 'claim', 'claimall', 'want', 'order', 'adstart', 'addone', 'auth', 'report']);
export const groupOf = t => (t === 'cmd' || t === 'ping' ? t : LOBBY.has(t) ? 'lobby' : 'other');

export function createLimiter(now = () => performance.now()) {
  const buckets = new Map();
  const take = name => {
    const [rate, burst] = LIMITS[name], t = now();
    let b = buckets.get(name);
    if (!b) buckets.set(name, b = { n: burst, at: t });
    b.n = Math.min(burst, b.n + ((t - b.at) / 1000) * rate); b.at = t;
    if (b.n < 1) return false;
    b.n -= 1; return true;
  };
  let over = false;
  const check = name => { if (take(name)) return true; if (!take('strike')) over = true; return false; };
  return { all: () => check('all'), kind: t => check(groupOf(t)), kick: () => over };
}
