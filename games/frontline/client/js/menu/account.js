// 설정 창의 계정 탭: 아이디 만들기 · 로그인 · 비밀번호 찾기·바꾸기 · 구글 연결 · 로그아웃 · 계정 삭제.
//   규칙과 확인은 전부 서버(server/auth/)가 한다. 여기는 입력을 보내고 결과를 보여 줄 뿐이다.
import { lobby, net } from '../state.js';
import { el, button } from './dom.js';
import { $ } from '../util.js';

// 다른 계정으로 바뀔 때: 이 브라우저에 남은 이전 계정의 선택(무장·외형·스킨·이름)이 새 계정을 덮어쓰지 않게 지운다
const PER_ACCOUNT = ['fd_loadout2', 'fd_outfit', 'fd_gunskin', 'fd_name'];
export function switchAccount(token) {
  for (const k of PER_ACCOUNT) localStorage.removeItem(k);
  if (token) localStorage.setItem('fd_token', token); else localStorage.removeItem('fd_token');
}

let box = null, view = 'main', message = null, recovery = null, waiting = null, mustReload = false;
export function showAccount(target) { box = target; view = 'main'; message = null; render(); }
export function leaveAccount() { box = null; }

function send(op, body = {}) {
  if (waiting) return;
  if (!net.open) { say('서버에 연결되어 있지 않습니다'); return; }
  waiting = op; message = null; net.send({ t: 'auth', op, ...body }); render();
}
function say(text, ok = false) { message = { text, ok }; render(); }
const DONE = { password: '비밀번호를 바꿨습니다. 다른 기기는 다시 로그인해야 합니다', google: '구글 계정을 연결했습니다' };

export function onAuth(m) {
  waiting = null;
  if (!m.ok) { say(m.error || '처리하지 못했습니다'); return; }
  if (m.op === 'password') { if (m.token) localStorage.setItem('fd_token', m.token); }
  else if (m.reconnect) switchAccount(m.token);
  if (m.recovery) { recovery = m.recovery; mustReload = !!m.reconnect; render(); return; } // 복구 코드를 적어 둔 뒤에 다시 접속
  if (m.reconnect) { location.reload(); return; }
  view = 'main'; say(DONE[m.op] || '처리했습니다', true);
}
// 로비 위쪽의 '로그인 · 가입' 버튼: 로그인 기능이 켜져 있고 아직 손님 계정일 때만
function loginButton() {
  const me = lobby.me;
  $('meLogin').hidden = !(lobby.auth?.enabled && me?.link && !me.link.login && !me.link.google);
}
export const accountChanged = () => { loginButton(); if (box && !waiting && !box.contains(document.activeElement)) render(); };
export const holdingRecovery = () => !!recovery;

function field(label, name, type, autocomplete, maxlength = 72) {
  return el('label', { class: 'sf' }, el('span', { text: label }), el('input', { type, name, autocomplete, maxlength, spellcheck: 'false', required: true }));
}
function form(title, fields, submit, onsubmit, note) {
  const f = el('form', { class: 'sform' }, el('h4', { text: title }), note ? el('p', { class: 'dim', text: note }) : null, ...fields, el('button', { type: 'submit', class: 'btn pri', text: waiting ? '처리 중…' : submit, disabled: !!waiting }));
  f.onsubmit = e => { e.preventDefault(); onsubmit(Object.fromEntries(new FormData(f))); };
  return f;
}
const matched = (v, fn) => { if (v.password2 !== v.password) { say('비밀번호 확인이 다릅니다'); return; } fn(v); };
const link = (text, to) => button(text, () => { view = to; message = null; render(); }, 'link');

function recoveryView() {
  return el('div', { class: 'recovery' },
    el('h4', { text: '복구 코드를 적어 두세요' }),
    el('p', { text: '비밀번호를 잊었을 때 필요한 유일한 방법입니다. 이 화면을 닫으면 다시 볼 수 없습니다.' }),
    el('code', { id: 'recoveryCode', text: recovery }),
    el('div', { class: 'row' },
      button('복사', () => { navigator.clipboard?.writeText(recovery).catch(() => {}); }),
      button('적어 두었습니다', () => { recovery = null; if (mustReload) { location.reload(); return; } view = 'main'; say('아이디를 만들었습니다', true); }, 'btn pri')));
}

// ───── 구글 ─────
let gis = null;
const loadGoogle = () => (gis ||= new Promise((res, rej) => {
  const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
  s.onload = () => res(window.google); s.onerror = () => { gis = null; s.remove(); rej(new Error('load')); };
  document.head.append(s);
}));
function googleButton(auth) {
  const spot = el('div', { class: 'gbtn', text: '구글 버튼을 불러오는 중…' });
  loadGoogle().then(g => {
    g.accounts.id.initialize({ client_id: auth.google, nonce: auth.nonce, callback: r => send('google', { credential: r.credential }) });
    spot.textContent = ''; g.accounts.id.renderButton(spot, { theme: 'filled_black', size: 'large', text: 'continue_with', locale: 'ko' });
  }).catch(() => { spot.textContent = '구글 로그인을 불러오지 못했습니다'; });
  return spot;
}

function removeForm(hasLogin) {
  return form('계정 삭제', [hasLogin ? field('비밀번호', 'password', 'password', 'current-password') : null, field('확인을 위해 "삭제" 입력', 'word', 'text', 'off', 4)].filter(Boolean), '영구 삭제',
    v => { if (v.word.trim() !== '삭제') { say('"삭제"라고 입력하세요'); return; } send('remove', { confirm: 'delete', password: v.password }); },
    '전적·코인·스킨·친구 목록이 모두 지워지며 되돌릴 수 없습니다.');
}

function render() {
  if (!box) return;
  box.replaceChildren();
  if (recovery) { box.append(recoveryView()); return; }
  const auth = lobby.auth, me = lobby.me;
  if (!auth || !me) { box.append(el('p', { class: 'dim', text: '서버에 연결하는 중…' })); return; }
  const { login, google } = me.link, registered = !!login || google;
  box.append(el('div', { class: 'who' }, el('b', { text: `${me.name}#${me.tag}` }), el('span', { class: 'dim', text: registered ? [login && `아이디 ${login}`, google && '구글 연결됨'].filter(Boolean).join(' · ') : '손님 계정 (이 브라우저에만 저장)' })));
  if (message) box.append(el('p', { class: `amsg${message.ok ? ' ok' : ''}`, role: 'status', text: message.text }));
  if (view === 'remove') { box.append(removeForm(!!login), link('← 돌아가기', 'main')); return; }
  if (!auth.enabled) {
    box.append(el('p', { class: 'dim', text: '로그인 기능은 보안 연결(HTTPS)을 준비한 뒤에 열립니다. 지금 계정은 이 브라우저에 저장되며, 브라우저 데이터를 지우면 사라집니다.' }), link('계정 삭제', 'remove'));
    return;
  }
  if (view === 'login') {
    box.append(form('로그인', [field('아이디', 'login', 'text', 'username', 20), field('비밀번호', 'password', 'password', 'current-password')], '로그인', v => send('login', v), registered ? null : '로그인하면 지금 손님 계정의 기록은 이 브라우저에서 사라집니다.'), link('비밀번호를 잊었습니다', 'recover'), link('← 돌아가기', 'main'));
    return;
  }
  if (view === 'recover') {
    box.append(form('비밀번호 새로 정하기', [field('아이디', 'login', 'text', 'username', 20), field('복구 코드', 'recovery', 'text', 'off', 40), field('새 비밀번호 (8자 이상)', 'password', 'password', 'new-password'), field('새 비밀번호 확인', 'password2', 'password', 'new-password')], '바꾸고 로그인', v => matched(v, () => send('recover', v))), link('← 돌아가기', 'login'));
    return;
  }
  if (!login) {
    box.append(form(registered ? '아이디 추가하기' : '아이디 만들기', [field('아이디 (영문 소문자·숫자·_ 4~20자)', 'login', 'text', 'username', 20), field('비밀번호 (8자 이상)', 'password', 'password', 'new-password'), field('비밀번호 확인', 'password2', 'password', 'new-password')], '만들기', v => matched(v, () => send('register', v)), registered ? null : '지금까지의 전적·코인·스킨을 그대로 가지고, 다른 컴퓨터에서도 들어올 수 있습니다.'));
  } else {
    box.append(form('비밀번호 바꾸기', [field('지금 비밀번호', 'old', 'password', 'current-password'), field('새 비밀번호 (8자 이상)', 'password', 'password', 'new-password'), field('새 비밀번호 확인', 'password2', 'password', 'new-password')], '바꾸기', v => matched(v, () => send('password', { password: v.old, newPassword: v.password }))));
  }
  if (auth.google && !google) box.append(el('h4', { text: registered ? '구글 계정 연결' : '구글로 계속하기' }), googleButton(auth));
  const links = el('div', { class: 'links' });
  if (registered) links.append(button('로그아웃', () => send('logout')), button('모든 기기에서 로그아웃', () => send('logoutAll')));
  else links.append(link('이미 아이디가 있습니다 — 로그인', 'login'));
  links.append(link('계정 삭제', 'remove'));
  box.append(links);
}
