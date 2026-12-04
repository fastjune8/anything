// 이용 통계 설정: 기본은 꺼짐, 프로젝트 키가 있을 때만 켜지고 그 주소로 보내기를 허용한다
import { startServer, check, failed } from './helpers.mjs';

async function probe(env) {
  const s = await startServer(env);
  try {
    const cfg = await (await fetch(`http://localhost:${s.port}/analytics.json`)).json();
    const csp = (await fetch(`http://localhost:${s.port}/`)).headers.get('content-security-policy') || '';
    return { cfg, csp };
  } finally { await s.stop(); }
}

console.log('[이용 통계 설정]');
let r = await probe({ POSTHOG_KEY: '' });
check(Object.keys(r.cfg).length === 0 && !r.csp.includes('posthog'), '키가 없으면 꺼져 있다');
r = await probe({ POSTHOG_KEY: 'phc_test123' });
check(r.cfg.key === 'phc_test123' && r.cfg.host === 'https://us.i.posthog.com' && r.csp.includes('https://us.i.posthog.com'), '키가 있으면 켜지고 보내기를 허용');
r = await probe({ POSTHOG_KEY: 'phc_test123', POSTHOG_HOST: 'https://eu.i.posthog.com' });
check(r.cfg.host === 'https://eu.i.posthog.com' && r.csp.includes(r.cfg.host), 'EU 주소');
r = await probe({ POSTHOG_KEY: 'phx_secret', POSTHOG_HOST: 'https://evil.example' });
check(Object.keys(r.cfg).length === 0 && !r.csp.includes('evil'), '개인 API 키(phx_)는 내보내지 않는다');
process.exit(failed() ? 1 : 0);
