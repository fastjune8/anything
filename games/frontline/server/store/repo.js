// 저장소 접근: 서버의 다른 코드는 SQL 을 모른다. 여기의 함수만 쓴다.
//   계정 객체는 처음 찾을 때 읽어 메모리에 두고(같은 계정 = 같은 객체), 바꾼 계정만 touch() 해서 1.5초 뒤 한 번에 저장한다.
//   로그인 토큰은 원문을 저장하지 않는다 (해시만). DB 가 새어 나가도 그 토큰으로 들어올 수 없다.
import crypto from 'node:crypto';
import { openDatabase, transaction, backupDaily, hashToken } from './db.js';

const db = openDatabase();
const cache = new Map(), dirty = new Set();
const SAVE_DELAY_MS = 1500;
export const SESSION_IDLE_MS = 90 * 24 * 3600 * 1000; // 로그인한 계정의 토큰: 이만큼 쓰지 않으면 다시 로그인. 손님 계정은 토큰이 유일한 열쇠라 만료하지 않는다

const q = {
  account: db.prepare('SELECT data FROM accounts WHERE id = ?'),
  byTag: db.prepare('SELECT id FROM accounts WHERE tag = ? AND name_key = ?'),
  insert: db.prepare('INSERT INTO accounts (name, name_key, tag, created, data) VALUES (?, ?, ?, ?, ?)'),
  save: db.prepare('UPDATE accounts SET name = ?, name_key = ?, tag = ?, data = ? WHERE id = ?'),
  remove: db.prepare('DELETE FROM accounts WHERE id = ?'),
  session: db.prepare('SELECT account, used FROM sessions WHERE hash = ?'),
  addSession: db.prepare('INSERT INTO sessions (hash, account, created, used) VALUES (?, ?, ?, ?)'),
  useSession: db.prepare('UPDATE sessions SET used = ? WHERE hash = ?'),
  endSession: db.prepare('DELETE FROM sessions WHERE hash = ?'),
  endSessions: db.prepare('DELETE FROM sessions WHERE account = ?'),
  login: db.prepare('SELECT login, account, password, recovery FROM logins WHERE login = ?'),
  loginOf: db.prepare('SELECT login, account, password, recovery FROM logins WHERE account = ?'),
  addLogin: db.prepare('INSERT INTO logins (login, account, password, recovery, created) VALUES (?, ?, ?, ?, ?)'),
  setSecrets: db.prepare('UPDATE logins SET password = ?, recovery = ? WHERE account = ?'),
  google: db.prepare('SELECT account FROM google WHERE sub = ?'),
  googleOf: db.prepare('SELECT sub FROM google WHERE account = ?'),
  addGoogle: db.prepare('INSERT INTO google (sub, account, created) VALUES (?, ?, ?)'),
  ban: db.prepare('SELECT until, reason FROM bans WHERE account = ? AND until > ?'),
  oldReports: db.prepare('DELETE FROM reports WHERE created < ?'),
  report: db.prepare('INSERT INTO reports (reporter, target, reason, context, created) VALUES (?, ?, ?, ?, ?)'),
  addOrder: db.prepare("INSERT OR IGNORE INTO orders (account, product, amount, provider, ref, granted, status, created) VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)"),
  paidOrders: db.prepare("SELECT product, granted FROM orders WHERE account = ? AND status = 'paid' ORDER BY id"),
  addEvent: db.prepare('INSERT OR IGNORE INTO payment_events (event_id, type, occurred, result, created) VALUES (?, ?, ?, ?, ?)'),
  eventsRecent: db.prepare('SELECT type, result, created FROM payment_events ORDER BY created DESC LIMIT ?'),
  orderByRef: db.prepare("SELECT id, account, product, status FROM orders WHERE provider = ? AND ref = ?"),
  setOrderStatus: db.prepare('UPDATE orders SET status = ?, refunded = ? WHERE id = ?'),
  addInterest: db.prepare('INSERT OR IGNORE INTO interest (account, product, created) VALUES (?, ?, ?)'),
  interests: db.prepare('SELECT product FROM interest WHERE account = ?'),
  mails: db.prepare('SELECT * FROM mails WHERE (account = ? OR (account IS NULL AND (newcomers = 1 OR created >= ?))) AND expires > ? ORDER BY id DESC LIMIT 50'),
};

// ───── 계정 ─────
export function getAccount(id) {
  let a = cache.get(id);
  if (a) return a;
  const row = Number.isInteger(id) ? q.account.get(id) : null;
  if (!row) return null;
  a = JSON.parse(row.data);
  cache.set(a.id, a);
  return a;
}
export function accountByTag(name, tag) {
  const key = String(name).toLowerCase();
  // 아직 저장 전인 이름 변경이 있을 수 있어 메모리를 먼저 본다
  for (const a of cache.values()) if (a.tag === tag && a.name.toLowerCase() === key) return a;
  const row = q.byTag.get(String(tag), key);
  const a = row ? getAccount(row.id) : null;
  return a && a.name.toLowerCase() === key ? a : null;
}
export function createAccount(fields) {
  const created = Date.now();
  return transaction(db, () => {
    const { lastInsertRowid } = q.insert.run('', '', fields.tag, created, '{}');
    const a = { id: Number(lastInsertRowid), ...fields, created };
    if (!a.name) a.name = `병사${a.id}`;
    q.save.run(a.name, a.name.toLowerCase(), a.tag, JSON.stringify(a), a.id);
    cache.set(a.id, a);
    return a;
  });
}
export function removeAccount(id) { cache.delete(id); dirty.delete(id); q.remove.run(id); }

// ───── 저장 ─────
let timer = null;
export function touch(...accounts) {
  for (const a of accounts) if (a && cache.get(a.id) === a) dirty.add(a.id); // 저장소의 계정이 아니면(시험용 객체) 무시
  if (dirty.size && !timer) timer = setTimeout(() => { timer = null; try { flush(); } catch (e) { console.error('[계정 저장 실패] 잠시 후 다시 시도합니다', e); touch(); } }, SAVE_DELAY_MS);
}
// 신고 기록은 1년만 둔다 (client/privacy.html)
const REPORT_KEEP_MS = 365 * 24 * 3600 * 1000;
export const purgeReports = (now = Date.now()) => q.oldReports.run(now - REPORT_KEEP_MS).changes;
purgeReports();

export function flush() {
  if (dirty.size) transaction(db, () => {
    for (const id of dirty) { const a = cache.get(id); if (a) q.save.run(a.name, a.name.toLowerCase(), a.tag, JSON.stringify(a), id); }
  });
  dirty.clear();
  try { purgeReports(); backupDaily(db); } catch (e) { console.error('[계정 백업 실패]', e); } // 백업에 실패해도 저장은 계속한다
}
export function close() { clearTimeout(timer); timer = null; flush(); db.close(); }

// ───── 로그인 토큰 ─────
export function issueToken(accountId) {
  const token = crypto.randomBytes(24).toString('base64url'), now = Date.now();
  q.addSession.run(hashToken(token), accountId, now, now);
  return token;
}
export function accountForToken(token, now = Date.now()) {
  if (typeof token !== 'string' || !token || token.length > 200) return null;
  const hash = hashToken(token), row = q.session.get(hash);
  if (!row) return null;
  if (now - row.used > SESSION_IDLE_MS && isRegistered(row.account)) { q.endSession.run(hash); return null; }
  if (now - row.used > 3600000) q.useSession.run(now, hash);
  return getAccount(row.account);
}
export const endToken = token => { if (typeof token === 'string') q.endSession.run(hashToken(token)); };
export const endAllTokens = accountId => { q.endSessions.run(accountId); };

// ───── 로그인 수단 ─────
export const findLogin = login => q.login.get(login) || null;
export const loginOf = accountId => q.loginOf.get(accountId) || null;
export const addLogin = (login, accountId, password, recovery) => { q.addLogin.run(login, accountId, password, recovery, Date.now()); };
export const setSecrets = (accountId, password, recovery) => { q.setSecrets.run(password, recovery, accountId); };
export const findGoogle = sub => q.google.get(sub)?.account ?? null;
export const hasGoogle = accountId => !!q.googleOf.get(accountId);
export const addGoogle = (sub, accountId) => { q.addGoogle.run(sub, accountId, Date.now()); };
export const isRegistered = accountId => !!loginOf(accountId) || hasGoogle(accountId);

// ───── 운영: 이용 정지 · 신고 ─────
export const banOf = (accountId, now = Date.now()) => q.ban.get(accountId, now) || null;
export const addReport = (reporter, target, reason, context) => { q.report.run(reporter, target, reason, context, Date.now()); };

// ───── 유료 구매 · 구매 의향 (규칙은 lobby/billing.js) ─────
// 같은 결제(provider + ref)는 한 번만 기록된다 (결제사가 알림을 여러 번 보내도 안전). 반환: 이번에 새로 기록했는가
export const addOrder = (accountId, product, amount, provider, ref, granted) => q.addOrder.run(accountId, product, amount, provider, ref, JSON.stringify(granted), Date.now()).changes === 1;
export const paidOrders = accountId => q.paidOrders.all(accountId).map(r => ({ product: r.product, granted: JSON.parse(r.granted) }));
export const addInterest = (accountId, product) => { q.addInterest.run(accountId, product, Date.now()); };
export const interestsOf = accountId => q.interests.all(accountId).map(r => r.product);

// ───── 실제 결제 (server/payments/paddle.js) ─────
// 알림 하나를 처리했다고 기록한다. 반환: 처음 보는 알림인가 (false = 이미 처리함)
export const recordEvent = (id, type, occurred, result) => q.addEvent.run(id, type, occurred, result, Date.now()).changes === 1;
export const seenEvent = id => !!db.prepare('SELECT 1 FROM payment_events WHERE event_id = ?').get(id);
export const recentEvents = (n = 20) => q.eventsRecent.all(n);
export const orderByRef = (provider, ref) => q.orderByRef.get(provider, ref) || null;
export const setOrderStatus = (id, status) => { q.setOrderStatus.run(status, status === 'refunded' ? Date.now() : null, id); };
export const addPaidOrder = (accountId, product, amount, provider, ref, granted, currency) => {
  const fresh = addOrder(accountId, product, amount, provider, ref, granted);
  if (fresh && currency) db.prepare('UPDATE orders SET currency = ? WHERE provider = ? AND ref = ?').run(currency, provider, ref);
  return fresh;
};
// ───── 우편함 (보내는 곳은 server/admin.js, 규칙은 lobby/mail.js) ─────
// 모두에게 보낸 우편은 보낼 때 이미 있던 계정에게만 (newcomers 면 나중에 만든 계정에게도)
export const mailRows = (accountId, accountCreated, now) => q.mails.all(accountId, accountCreated, now).map(r => ({ id: r.id, title: r.title, body: r.body, rewards: JSON.parse(r.rewards), created: r.created, expires: r.expires }));
export const withTransaction = fn => transaction(db, fn);
