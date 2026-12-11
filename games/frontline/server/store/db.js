// SQLite 저장소 (Node 내장 node:sqlite — 추가 설치 없음). 표 만들기·버전 올리기·옛 accounts.json 가져오기·백업.
//   계정 본문(전적·코인·스킨·친구…)은 accounts.data 에 JSON 으로, 찾는 데 쓰는 값만 열로 둔다.
//   PERSIST=off (테스트) 면 같은 코드를 메모리 DB 로 돌린다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR, PERSIST } from '../config.js';

export const DB_FILE = path.join(DATA_DIR, 'frontier.db');
const LEGACY = path.join(DATA_DIR, 'accounts.json');
export const BACKUPS = path.join(DATA_DIR, 'backups');
const KEEP_BACKUPS = 7;

export const hashToken = token => crypto.createHash('sha256').update(token).digest('base64url');

// 순서대로 한 번씩 적용한다. 이미 배포한 항목은 고치지 말고 뒤에 추가한다
const MIGRATIONS = [
  `CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL, tag TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL);
   CREATE INDEX accounts_tag ON accounts (tag, name_key);
   CREATE TABLE sessions (hash TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE, created INTEGER NOT NULL, used INTEGER NOT NULL);
   CREATE INDEX sessions_account ON sessions (account);
   CREATE TABLE logins (login TEXT PRIMARY KEY, account INTEGER NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE, password TEXT NOT NULL, recovery TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE google (sub TEXT PRIMARY KEY, account INTEGER NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE, created INTEGER NOT NULL);
   CREATE TABLE bans (account INTEGER PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE, until INTEGER NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE reports (id INTEGER PRIMARY KEY, reporter INTEGER NOT NULL, target INTEGER NOT NULL, reason TEXT NOT NULL, context TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // 유료 구매 기록과 구매 의향. 구매 기록은 계정을 지워도 남긴다 (거래 기록 보관) → accounts 를 참조하지 않는다
  `CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER NOT NULL, product TEXT NOT NULL, amount INTEGER NOT NULL, provider TEXT NOT NULL, ref TEXT NOT NULL, granted TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, refunded INTEGER, UNIQUE (provider, ref));
   CREATE INDEX orders_account ON orders (account);
   CREATE TABLE interest (account INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE, product TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (account, product));`,
  // 실제 결제: 결제사 알림의 처리 기록(같은 알림은 한 번만, 무슨 일이 있었는지 남김)과 주문의 통화
  `CREATE TABLE payment_events (event_id TEXT PRIMARY KEY, type TEXT NOT NULL, occurred TEXT NOT NULL, result TEXT NOT NULL, created INTEGER NOT NULL);
   ALTER TABLE orders ADD COLUMN currency TEXT;`,
];

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

// 우편함. MIGRATIONS 에 넣지 않는다: 판이 올라가면 배포 실패로 예전 코드에 되돌릴 때 서버가 켜지지 않는다. 예전 코드는 이 표를 그냥 모른다.
//   account 가 비면 모두에게. id 는 다시 쓰지 않는다 (계정은 받은 우편을 id 로 기억한다)
const ADDITIVE = `CREATE TABLE IF NOT EXISTS mails (id INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER REFERENCES accounts (id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL, rewards TEXT NOT NULL, newcomers INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL);`;

function migrate(db) {
  const from = db.prepare('PRAGMA user_version').get().user_version;
  if (from > MIGRATIONS.length) throw new Error(`DB 가 이 서버보다 새 버전입니다 (DB ${from}, 서버 ${MIGRATIONS.length}). 예전 코드로 되돌렸다면 백업 DB 를 쓰세요`);
  for (let v = from; v < MIGRATIONS.length; v++) transaction(db, () => { db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); });
  db.exec(ADDITIVE);
}

// 예전 저장 방식(data/accounts.json)의 계정을 한 번 가져온다. 원본 파일은 그대로 둔다 (이전 버전으로 되돌릴 때 필요)
function importLegacy(db) {
  if (db.prepare('SELECT 1 FROM meta WHERE key = ?').get('legacy_imported')) return;
  let text;
  try { text = fs.readFileSync(LEGACY, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return; throw e; }
  let list;
  try { list = JSON.parse(text); if (!Array.isArray(list)) throw new Error('목록이 아님'); }
  catch (e) { throw new Error(`계정 파일이 손상되었습니다: ${LEGACY} — ${BACKUPS} 의 백업을 복사해 되살리세요 (${e.message})`); }
  const account = db.prepare('INSERT INTO accounts (id, name, name_key, tag, created, data) VALUES (?, ?, ?, ?, ?, ?)');
  const session = db.prepare('INSERT OR IGNORE INTO sessions (hash, account, created, used) VALUES (?, ?, ?, ?)');
  const now = Date.now();
  transaction(db, () => {
    for (const { token, ...a } of list) {
      account.run(a.id, a.name, String(a.name).toLowerCase(), a.tag, a.created || now, JSON.stringify(a));
      if (typeof token === 'string') session.run(hashToken(token), a.id, now, now);
    }
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('legacy_imported', `${list.length} @ ${new Date(now).toISOString()}`);
  });
  console.log(`[DB] accounts.json 의 계정 ${list.length}개를 가져왔습니다`);
}

export function openDatabase() {
  if (!PERSIST) { const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON'); migrate(db); return db; }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let db;
  try {
    db = new DatabaseSync(DB_FILE);
    // WAL: 읽기와 쓰기가 서로 막지 않는다 (관리 도구를 켜 둔 채로도 서버가 저장). NORMAL: 프로세스가 죽어도 안전, 정전 때만 마지막 몇 초를 잃을 수 있다
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000');
    migrate(db);
  } catch (e) {
    throw new Error(`계정 DB 를 열 수 없습니다 (손상되었을 수 있습니다): ${DB_FILE} — ${BACKUPS} 의 백업을 복사해 되살리세요 (${e.message})`);
  }
  fs.chmodSync(DB_FILE, 0o600);
  importLegacy(db);
  return db;
}

// 하루에 한 번 통째 사본 (최근 7개). 열어 둔 DB 에서도 일관된 사본이 나온다
export function backupDaily(db, now = new Date()) {
  if (!PERSIST) return;
  const to = path.join(BACKUPS, `frontier-${now.toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(to)) return;
  fs.mkdirSync(BACKUPS, { recursive: true });
  db.prepare('VACUUM INTO ?').run(to);
  fs.chmodSync(to, 0o600);
  for (const old of fs.readdirSync(BACKUPS).filter(f => /^frontier-.*\.db$/.test(f)).sort().slice(0, -KEEP_BACKUPS)) fs.unlinkSync(path.join(BACKUPS, old));
}
