// 로그인 규칙: 아이디·비밀번호, 복구 코드, 구글 연결, 로그아웃, 계정 삭제.
//   손님 계정에 아이디를 붙이면 전적·코인·스킨이 그대로 남는다. 다른 계정으로 로그인하면 새 토큰을 주고 브라우저가 다시 접속한다.
//   각 함수의 반환: { error } 또는 성공 결과. 비밀번호는 로그에 남기지 않는다.
import * as repo from '../store/repo.js';
import { hashSecret, verifySecret, newRecoveryCode, normalizeRecovery, Busy } from './password.js';
import { verifyGoogle } from './google.js';
import { createQuota } from '../iplimit.js';
import { ensureWallet } from '../lobby/economy.js';
import { IP_LIMIT_LOCAL, AUTH_ENABLED, MAX_AUTH_TRIES, MAX_REGISTRATIONS } from '../config.js';

const LOGIN_RE = /^[a-z0-9_]{4,20}$/;
export const PASSWORD_MIN = 8, PASSWORD_MAX = 72;
const COMMON = new Set(['password', 'password1', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop', '11111111', '00000000', 'iloveyou', 'abcd1234', 'frontier', 'frontier1']);
const WRONG = '아이디 또는 비밀번호가 맞지 않습니다';

const tries = createQuota({ max: MAX_AUTH_TRIES, windowMs: 600000, countLocal: IP_LIMIT_LOCAL });       // IP 하나의 시도 (10분)
const registrations = createQuota({ max: MAX_REGISTRATIONS, countLocal: IP_LIMIT_LOCAL });             // IP 하나의 가입 (1시간)
const FAIL_WINDOW = 300000, FAIL_PER_PAIR = 5, FAIL_PER_LOGIN = 30; // 틀린 횟수: (아이디+IP) 와 아이디 전체
const fails = new Map();
const recent = (key, now) => (fails.get(key) || []).filter(t => now - t < FAIL_WINDOW);
const locked = (login, ip, now = Date.now()) => recent(`${login} ${ip}`, now).length >= FAIL_PER_PAIR || recent(login, now).length >= FAIL_PER_LOGIN;
function failedTry(login, ip, now = Date.now()) {
  for (const key of [`${login} ${ip}`, login]) fails.set(key, [...recent(key, now), now]);
  if (fails.size > 5000) for (const k of [...fails.keys()]) if (!recent(k, now).length) fails.delete(k);
}
const LOCKED = '여러 번 틀렸습니다. 몇 분 뒤에 다시 시도하세요';

const loginName = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');
function passwordProblem(pw, login) {
  if (typeof pw !== 'string' || pw.length < PASSWORD_MIN) return `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다`;
  if (pw.length > PASSWORD_MAX) return `비밀번호는 ${PASSWORD_MAX}자까지입니다`;
  if (COMMON.has(pw.toLowerCase()) || pw.toLowerCase() === login || /^(.)\1+$/.test(pw)) return '너무 쉬운 비밀번호입니다';
  return null;
}
async function newSecrets(password) {
  const recovery = newRecoveryCode();
  return { recovery, passwordHash: await hashSecret(password), recoveryHash: await hashSecret(normalizeRecovery(recovery)) };
}
// 없는 아이디도 있는 아이디와 같은 시간이 걸리게 하는 가짜 해시
let dummy = null;
const dummyHash = () => (dummy ||= hashSecret('no-such-account'));

// c = { account, token, ip, nonce }
const OPS = {
  async register(c, m) {
    const login = loginName(m.login);
    if (repo.loginOf(c.account.id)) return { error: '이미 아이디가 있는 계정입니다' };
    if (!LOGIN_RE.test(login)) return { error: '아이디는 영문 소문자·숫자·_ 4~20자입니다' };
    const bad = passwordProblem(m.password, login);
    if (bad) return { error: bad };
    if (repo.findLogin(login)) return { error: '이미 쓰는 아이디입니다' };
    if (!registrations.take(c.ip)) return { error: '이 인터넷 주소에서 가입이 너무 많습니다. 나중에 다시 시도하세요' };
    const s = await newSecrets(m.password);
    if (repo.findLogin(login) || repo.loginOf(c.account.id)) return { error: '이미 쓰는 아이디입니다' }; // 계산하는 사이에 누가 가져갔다
    repo.addLogin(login, c.account.id, s.passwordHash, s.recoveryHash);
    return { recovery: s.recovery };
  },
  async login(c, m) {
    const login = loginName(m.login);
    if (!LOGIN_RE.test(login) || typeof m.password !== 'string' || m.password.length > PASSWORD_MAX) return { error: WRONG };
    if (locked(login, c.ip)) return { error: LOCKED };
    const row = repo.findLogin(login);
    const ok = await verifySecret(m.password, row ? row.password : await dummyHash());
    if (!row || !ok) { failedTry(login, c.ip); return { error: WRONG }; }
    return { token: repo.issueToken(row.account), reconnect: true };
  },
  // 복구 코드로 비밀번호 새로 정하기: 그 계정의 모든 로그인이 풀리고 새 복구 코드가 나온다
  async recover(c, m) {
    const login = loginName(m.login), wrong = { error: '아이디 또는 복구 코드가 맞지 않습니다' };
    if (!LOGIN_RE.test(login)) return wrong;
    if (locked(login, c.ip)) return { error: LOCKED };
    const bad = passwordProblem(m.password, login);
    if (bad) return { error: bad };
    const row = repo.findLogin(login);
    const ok = await verifySecret(normalizeRecovery(m.recovery).slice(0, 32), row ? row.recovery : await dummyHash());
    if (!row || !ok) { failedTry(login, c.ip); return wrong; }
    const s = await newSecrets(m.password);
    if (repo.findLogin(login)?.recovery !== row.recovery) return wrong; // 같은 코드를 동시에 두 번 쓰지 못하게
    repo.setSecrets(row.account, s.passwordHash, s.recoveryHash);
    repo.endAllTokens(row.account);
    return { recovery: s.recovery, token: repo.issueToken(row.account), reconnect: true, revoked: row.account };
  },
  async password(c, m) {
    const row = repo.loginOf(c.account.id);
    if (!row) return { error: '아이디가 없는 계정입니다' };
    if (locked(row.login, c.ip)) return { error: LOCKED };
    if (typeof m.password !== 'string' || m.password.length > PASSWORD_MAX || !(await verifySecret(m.password, row.password))) { failedTry(row.login, c.ip); return { error: '지금 비밀번호가 맞지 않습니다' }; }
    const bad = passwordProblem(m.newPassword, row.login);
    if (bad) return { error: bad };
    const s = await newSecrets(m.newPassword);
    repo.setSecrets(c.account.id, s.passwordHash, s.recoveryHash);
    repo.endAllTokens(c.account.id); // 다른 기기는 다시 로그인해야 한다
    return { recovery: s.recovery, token: repo.issueToken(c.account.id) };
  },
  async google(c, m) {
    const sub = await verifyGoogle(m.credential, c.nonce);
    if (!sub) return { error: '구글 로그인 확인에 실패했습니다. 새로고침한 뒤 다시 시도하세요' };
    const owner = repo.findGoogle(sub);
    if (owner === c.account.id) return {};
    if (owner !== null) return { token: repo.issueToken(owner), reconnect: true };
    if (repo.hasGoogle(c.account.id)) return { error: '이 계정에는 다른 구글 계정이 연결되어 있습니다' };
    if (!registrations.take(c.ip)) return { error: '이 인터넷 주소에서 가입이 너무 많습니다. 나중에 다시 시도하세요' };
    repo.addGoogle(sub, c.account.id);
    return {};
  },
  async logout(c) {
    if (!repo.isRegistered(c.account.id)) return { error: '손님 계정은 로그아웃하면 다시 들어올 수 없습니다. 먼저 아이디를 만드세요' };
    repo.endToken(c.token);
    return { token: null, reconnect: true };
  },
  async logoutAll(c) {
    if (!repo.isRegistered(c.account.id)) return { error: '아이디가 없는 계정입니다' };
    repo.endAllTokens(c.account.id);
    return { token: null, reconnect: true };
  },
  // 옛 주소에서 넘어온 계정 (server/move/): 어느 계정인지 보기 → 새 열쇠 받기 → 새 열쇠를 저장했다고 알리면 옛 열쇠 폐기
  async movePeek(c, m) {
    const a = movable(m.token);
    if (a.error) return a;
    ensureWallet(a.account);
    const { id, name, tag, level, coins } = a.account;
    return { card: { name, tag, level, coins, same: id === c.account.id } };
  },
  async moveTake(c, m) {
    const a = movable(m.token);
    return a.error ? a : { token: repo.issueToken(a.account.id), reconnect: true };
  },
  async moveDone(c, m) { // c.token = moveTake 로 받은 새 열쇠
    const fresh = repo.accountForToken(c.token);
    if (fresh && m.old !== c.token && repo.accountForToken(m.old)?.id === fresh.id) repo.endToken(m.old);
    return {};
  },
  // 계정 삭제: 아이디가 있으면 비밀번호를 다시 확인한다. 되돌릴 수 없다
  async remove(c, m) {
    const row = repo.loginOf(c.account.id);
    if (m.confirm !== 'delete') return { error: '삭제 확인이 필요합니다' };
    if (row) {
      if (locked(row.login, c.ip)) return { error: LOCKED };
      if (typeof m.password !== 'string' || m.password.length > PASSWORD_MAX || !(await verifySecret(m.password, row.password))) { failedTry(row.login, c.ip); return { error: '비밀번호가 맞지 않습니다' }; }
    }
    return { token: null, reconnect: true, remove: true };
  },
};
function movable(token) {
  const account = repo.accountForToken(token);
  if (!account) return { error: '옮길 계정을 찾을 수 없습니다. 이미 옮겼을 수 있습니다.' };
  if (repo.banOf(account.id)) return { error: '이용이 정지된 계정입니다' };
  return { account };
}
const LIMITED = new Set(['register', 'login', 'recover', 'password', 'google', 'remove', 'movePeek', 'moveTake']);
const SECURE_ONLY = new Set([...LIMITED, 'moveDone']); // 비밀번호·계정 열쇠가 오간다

export async function runAuth(c, m) {
  if (!Object.hasOwn(OPS, m.op)) return { error: '알 수 없는 요청입니다' };
  // 계정 삭제·로그아웃은 로그인 기능이 꺼져 있어도 된다. 비밀번호가 오가는 것은 켜져 있을 때만 (라이브는 HTTPS 뒤에서)
  if (!AUTH_ENABLED && SECURE_ONLY.has(m.op) && !(m.op === 'remove' && !repo.loginOf(c.account.id))) return { error: '지금은 로그인 기능을 쓸 수 없습니다' };
  if (LIMITED.has(m.op) && !tries.take(c.ip)) return { error: '시도가 너무 많습니다. 잠시 후 다시 해 주세요' };
  try { return await OPS[m.op](c, m); }
  catch (e) {
    if (e instanceof Busy) return { error: '지금 로그인 요청이 몰려 있습니다. 잠시 후 다시 시도하세요' };
    console.error('[로그인 처리 오류]', m.op, e.message);
    return { error: '처리하지 못했습니다. 잠시 후 다시 시도하세요' };
  }
}
