// 옛 주소에서 넘어온 계정 받기: 주소의 # 뒤에 실려 온 것을 읽고, 어느 계정인지 보여 준 뒤 확인을 받아 바꾼다.
//   (남이 만든 링크를 눌렀을 수도 있으므로 묻지 않고 바꾸지 않는다)
import { decodeMove, MOVE_HASH, MOVE_KEYS } from '/shared/move.js';
import { lobby, net, inp } from '../state.js';
import { $ } from '../util.js';
import { el, button } from './dom.js';
import { switchAccount } from './account.js';

const STORE = 'fd_move'; // 확인 전에 새로고침해도 남게 (이 탭에서만)
function receive() {
  if (location.hash.startsWith(MOVE_HASH)) {
    const data = decodeMove(location.hash);
    history.replaceState(null, '', location.pathname + location.search); // 열쇠가 주소창·방문 기록에 남지 않게
    if (data) sessionStorage.setItem(STORE, JSON.stringify(data));
  }
  try { return JSON.parse(sessionStorage.getItem(STORE)); } catch { return null; }
}
let pending = receive(), asked = false, newToken = null;
addEventListener('hashchange', () => { if (location.hash.startsWith(MOVE_HASH)) { pending = receive(); asked = false; ask(); } });

function close() { pending = null; sessionStorage.removeItem(STORE); $('move').hidden = true; inp.menuOpen = false; }
function show(...children) { inp.menuOpen = true; $('moveBody').replaceChildren(...children); $('move').hidden = false; }
const problem = text => show(el('p', { class: 'amsg', role: 'status', text }), el('div', { class: 'row' }, button('닫기', close)));

function ask() {
  if (!pending || asked || !net.open || !lobby.auth) return;
  asked = true;
  if (!lobby.auth.enabled) { problem('이 서버에서는 지금 계정을 옮길 수 없습니다.'); return; }
  net.send({ t: 'auth', op: 'movePeek', token: pending.fd_token });
}
export const moveOnHi = () => ask();

export function onMove(m) {
  if (m.op === 'moveDone') { location.reload(); return; } // 옛 열쇠를 버렸다 → 새 계정으로 다시 접속
  if (!pending) return;
  if (!m.ok) { problem(m.error || '계정을 옮기지 못했습니다.'); return; }
  if (m.op === 'movePeek') {
    if (m.card.same) { close(); return; }
    const c = m.card, now = lobby.me;
    show(
      el('p', { text: '예전 주소에서 쓰던 계정을 불러올까요?' }),
      el('div', { class: 'movecard' }, el('b', { id: 'moveName', text: `${c.name}#${c.tag}` }), el('span', { text: `레벨 ${c.level} · ◆ ${c.coins}` })),
      el('p', { class: 'dim', text: now.link.login || now.link.google
        ? `지금 로그인한 ${now.name}#${now.tag} 에서는 로그아웃됩니다. 다시 로그인할 수 있습니다.`
        : `지금 이 브라우저의 손님 계정 ${now.name}#${now.tag} (레벨 ${now.level}) 은 더 이상 쓸 수 없게 됩니다.` }),
      el('div', { class: 'row' }, button('취소', close), el('button', { type: 'button', class: 'btn pri', id: 'moveYes', text: '불러오기', onclick: e => { e.target.disabled = true; net.send({ t: 'auth', op: 'moveTake', token: pending.fd_token }); } })));
    return;
  }
  if (m.op === 'moveTake') {
    const data = pending, previous = localStorage.getItem('fd_token');
    newToken = m.token;
    switchAccount(newToken);
    if (previous) localStorage.setItem('fd_token_before_move', previous); // 잘못 옮겼을 때 되찾을 수 있게
    for (const k of MOVE_KEYS) if (k !== 'fd_token' && data[k] !== undefined) localStorage.setItem(k, data[k]);
    if (!data.fd_settings && (data.fd_sens || data.fd_vol)) localStorage.removeItem('fd_settings'); // 옛 감도·음량이 반영되게
    close();
    net.send({ t: 'auth', op: 'moveDone', old: data.fd_token });
    setTimeout(() => location.reload(), 3000); // 답이 없어도 새 계정으로 다시 접속한다
  }
}
