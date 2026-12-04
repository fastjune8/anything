// 주소를 옮길 때(옛 HTTP 주소 → 새 도메인) 브라우저에 남은 것을 넘기는 형식. 옛 주소의 안내 페이지(server/move/page.js)가 만들고 새 화면(client/js/menu/move.js)이 읽는다.
//   내용은 주소의 # 뒤에 싣는다: 서버로 전송되지 않고 로그에도 남지 않는다
export const MOVE_HASH = '#move=';
export const MOVE_KEYS = ['fd_token', 'fd_name', 'fd_settings', 'fd_loadout2', 'fd_outfit', 'fd_gunskin', 'fd_mutes', 'fd_mode', 'fd_sens', 'fd_vol'];
const MAX_VALUE = 20000;
/* global atob, TextDecoder */ // 브라우저와 Node 둘 다에 있다

// # 뒤 문자열 → { fd_token, … } (아는 키의 글자만). 형식이 아니거나 계정 열쇠가 없으면 null
export function decodeMove(hash) {
  if (typeof hash !== 'string' || !hash.startsWith(MOVE_HASH) || hash.length > 100000) return null;
  try {
    const bin = atob(hash.slice(MOVE_HASH.length).replace(/-/g, '+').replace(/_/g, '/'));
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    const out = {};
    for (const k of MOVE_KEYS) if (typeof raw?.[k] === 'string' && raw[k].length <= MAX_VALUE) out[k] = raw[k];
    return out.fd_token && out.fd_token.length <= 200 ? out : null;
  } catch { return null; }
}
