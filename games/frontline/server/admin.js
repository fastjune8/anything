// 운영 도구 (서버 컴퓨터에서만 실행한다. 웹에는 관리 화면이 없다)
//   node server/admin.js find <이름 또는 이름#태그>
//   node server/admin.js reports [개수]
//   node server/admin.js ban <계정 번호> <일수> <이유…>      접속 중이면 30초 안에 끊긴다
//   node server/admin.js unban <계정 번호>
//   node server/admin.js stats
//   node server/admin.js orders [개수]                       유료 구매 기록
//   node server/admin.js refund <구매 번호>                  환불 처리: 지급한 것을 회수한다 (돈은 결제사에서 따로 돌려준다)
//   node server/admin.js interest                            상품별 '관심 있어요' 수
//   node server/admin.js backup <파일>                       서버가 켜진 채로 DB 의 온전한 사본을 만든다
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { DB_FILE } from './store/db.js';

if (!fs.existsSync(DB_FILE)) { console.error(`DB 가 없습니다: ${DB_FILE} (서버를 한 번 켜면 만들어집니다)`); process.exit(1); }
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000');
const [cmd, ...args] = process.argv.slice(2);
const when = t => new Date(t).toISOString().replace('T', ' ').slice(0, 16);
const accountName = id => { const r = db.prepare('SELECT name, tag FROM accounts WHERE id = ?').get(id); return r ? `#${id} ${r.name}#${r.tag}` : `#${id} (없음)`; };
const need = (ok, usage) => { if (!ok) { console.error(`사용법: node server/admin.js ${usage}`); process.exit(1); } };

const COMMANDS = {
  find() {
    need(args[0], 'find <이름 또는 이름#태그>');
    const [name, tag] = args.join(' ').split('#');
    const rows = db.prepare('SELECT a.id, a.name, a.tag, a.created, l.login FROM accounts a LEFT JOIN logins l ON l.account = a.id WHERE a.name_key LIKE ? AND (? IS NULL OR a.tag = ?) LIMIT 50').all(`%${name.toLowerCase()}%`, tag ?? null, tag ?? null);
    for (const r of rows) console.log(`#${r.id}  ${r.name}#${r.tag}  ${r.login ? `아이디 ${r.login}` : '손님'}  가입 ${when(r.created)}`);
    console.log(`${rows.length}개`);
  },
  reports() {
    const rows = db.prepare('SELECT * FROM reports ORDER BY id DESC LIMIT ?').all(Number(args[0]) || 20);
    for (const r of rows) console.log(`${when(r.created)}  ${accountName(r.reporter)} → ${accountName(r.target)}  [${r.reason}]  ${r.context}`);
    console.log(`${rows.length}개`);
  },
  ban() {
    const id = Number(args[0]), days = Number(args[1]), reason = args.slice(2).join(' ');
    need(Number.isInteger(id) && days > 0 && reason, 'ban <계정 번호> <일수> <이유…>');
    need(db.prepare('SELECT 1 FROM accounts WHERE id = ?').get(id), 'ban <있는 계정 번호> …');
    db.prepare('INSERT INTO bans (account, until, reason, created) VALUES (?, ?, ?, ?) ON CONFLICT (account) DO UPDATE SET until = excluded.until, reason = excluded.reason, created = excluded.created')
      .run(id, Date.now() + Math.round(days * 86400000), reason.slice(0, 200), Date.now());
    console.log(`${accountName(id)} 을(를) ${days}일 정지했습니다`);
  },
  unban() {
    need(Number.isInteger(Number(args[0])), 'unban <계정 번호>');
    console.log(db.prepare('DELETE FROM bans WHERE account = ?').run(Number(args[0])).changes ? '정지를 풀었습니다' : '정지된 계정이 아닙니다');
  },
  backup() {
    need(args[0] && !fs.existsSync(args[0]), 'backup <아직 없는 파일 이름>');
    db.prepare('VACUUM INTO ?').run(args[0]);
    fs.chmodSync(args[0], 0o600);
    console.log(`사본: ${args[0]}`);
  },
  orders() {
    const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT ?').all(Number(args[0]) || 20);
    for (const r of rows) console.log(`#${r.id}  ${when(r.created)}  ${accountName(r.account)}  ${r.product}  ${r.amount}원  ${r.provider}  ${r.status}${r.refunded ? ` (${when(r.refunded)})` : ''}`);
    console.log(`${rows.length}개`);
  },
  refund() {
    need(Number.isInteger(Number(args[0])), 'refund <구매 번호>');
    console.log(db.prepare("UPDATE orders SET status = 'refunded', refunded = ? WHERE id = ? AND status = 'paid'").run(Date.now(), Number(args[0])).changes ? '환불 처리했습니다 (접속 중이면 30초 안에 장착이 풀립니다)' : '환불할 수 있는 구매가 아닙니다');
  },
  interest() {
    const rows = db.prepare('SELECT product, count(*) AS n FROM interest GROUP BY product ORDER BY n DESC').all();
    for (const r of rows) console.log(`${String(r.n).padStart(6)}  ${r.product}`);
    console.log(`${rows.length}개 상품`);
  },
  stats() {
    const n = sql => db.prepare(sql).get().n;
    console.log(`계정 ${n('SELECT count(*) AS n FROM accounts')} · 아이디 ${n('SELECT count(*) AS n FROM logins')} · 구글 ${n('SELECT count(*) AS n FROM google')} · 신고 ${n('SELECT count(*) AS n FROM reports')} · 정지 중 ${n(`SELECT count(*) AS n FROM bans WHERE until > ${Date.now()}`)}`);
  },
};
need(Object.hasOwn(COMMANDS, cmd || ''), 'find | reports | ban | unban | stats | backup | orders | refund | interest');
COMMANDS[cmd]();
