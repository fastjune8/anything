// 이용 통계 (PostHog). 서버에 POSTHOG_KEY 가 있을 때만 보낸다 (docs/SERVER.md '이용 통계').
// 외부 스크립트(SDK)를 싣지 않고 여기서 정한 사건만 직접 보낸다 → 닉네임·채팅·토큰·방 이름 같은 것은 나가지 않는다.
// 사람은 브라우저에 만든 무작위 번호로만 구분한다. 브라우저의 추적 거부(DNT·GPC) 설정은 따른다.
const OPT_OUT = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;

function anonId() {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); // randomUUID 는 HTTP(개발)에서 없다
  try {
    let id = localStorage.getItem('fd_aid');
    if (!id) { id = make(); localStorage.setItem('fd_aid', id); }
    return id;
  } catch { return make(); }
}

// 유입 경로는 사이트 이름까지만 (주소 전체에는 개인 정보가 섞일 수 있다)
function referrer() {
  try {
    const u = new URL(document.referrer);
    return u.host === location.host ? {} : { $referrer: u.origin, $referring_domain: u.host };
  } catch { return { $referrer: '$direct', $referring_domain: '$direct' }; }
}

let target; // Promise<{ key, host } | null>
const config = () => target || (target = OPT_OUT ? Promise.resolve(null)
  : fetch('/analytics.json').then(r => (r.ok ? r.json() : null)).then(c => (c && c.key ? c : null)).catch(() => null));

// 보내지 못해도 게임에는 영향이 없다
export function track(event, props = {}) {
  const at = new Date().toISOString();
  config().then(c => {
    if (!c) return;
    const properties = { ...props, $process_person_profile: false, $current_url: location.origin + location.pathname, $host: location.host, $pathname: location.pathname };
    return fetch(`${c.host}/i/v0/e/`, {
      method: 'POST', keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: c.key, event, distinct_id: anonId(), timestamp: at, properties }),
    });
  }).catch(() => {});
}

export const trackVisit = () => track('$pageview', referrer());
