// 계정 · 레벨 · 전적 (기획 13장). 지금은 손님 계정: 브라우저가 처음 접속하면 토큰을 받아 저장하고, 다음부터 그 토큰으로 들어온다.
// 저장은 data/accounts.json (서버 한 대 기준). 나중에 로그인·DB 로 바꿀 때 이 파일만 바꾸면 된다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, PERSIST, PASS_ENDS } from '../config.js';
import { SEASON, PREMIUM_PRICE, BOOST_RATE, TIERS, MAX_LEVEL, XP_PER_LEVEL, newPass, passLevel, rewardState } from '../../shared/pass.js';
import { START_COINS, SHOP_SKINS, shopDay, dailyOffer, matchCoins } from '../../shared/shop.js';

const FILE = path.join(DATA_DIR, 'accounts.json');
const byId = new Map(), byToken = new Map();
let nextId = 1, saveTimer = null;

const BACKUPS = path.join(DATA_DIR, 'backups'), KEEP_BACKUPS = 7;

// 파일이 없을 때만 새로 시작한다. 읽지 못하는데 새로 시작하면 다음 저장이 모든 계정을 덮어써 버린다 → 서버를 켜지 않는다
function load() {
  if (!PERSIST) return;
  let text;
  try { text = fs.readFileSync(FILE, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return; throw e; }
  try {
    for (const a of JSON.parse(text)) { byId.set(a.id, a); byToken.set(a.token, a); nextId = Math.max(nextId, a.id + 1); }
  } catch (e) {
    throw new Error(`계정 파일이 손상되었습니다: ${FILE} — ${BACKUPS} 의 백업을 복사해 되살리세요 (${e.message})`);
  }
}
load();

// 하루에 한 번, 덮어쓰기 전의 파일을 남긴다 (최근 7일)
function backup() {
  if (!fs.existsSync(FILE)) return;
  const to = path.join(BACKUPS, `accounts-${new Date().toISOString().slice(0, 10)}.json`);
  if (fs.existsSync(to)) return;
  fs.mkdirSync(BACKUPS, { recursive: true });
  fs.copyFileSync(FILE, to);
  for (const old of fs.readdirSync(BACKUPS).filter(f => /^accounts-.*\.json$/.test(f)).sort().slice(0, -KEEP_BACKUPS)) fs.unlinkSync(path.join(BACKUPS, old));
}

// 백업에 실패해도 저장은 계속한다
const tryBackup = () => { try { backup(); } catch (e) { console.error('[계정 백업 실패]', e); } };

// 저장: 임시 파일에 다 쓰고 이름을 바꾼다 (쓰다가 꺼져도 원래 파일은 멀쩡). 쓰는 동안 게임이 멈추지 않게 비동기로
let dirty = false, writing = false, closed = false;
export function saveSoon() {
  if (!PERSIST) return;
  dirty = true;
  if (saveTimer || writing || closed) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null; dirty = false; writing = true;
    let failed = false;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = FILE + '.tmp';
      const h = await fs.promises.open(tmp, 'w', 0o600);
      try { await h.writeFile(JSON.stringify([...byId.values()])); await h.sync(); } finally { await h.close(); }
      if (!closed) { tryBackup(); fs.renameSync(tmp, FILE); }
    } catch (e) { failed = true; console.error('[계정 저장 실패] 잠시 후 다시 시도합니다', e); }
    writing = false;
    if (dirty || failed) saveSoon();
  }, 1500);
}
// 종료할 때: 남은 변경을 바로 저장한다
export function flushAccounts() {
  if (!PERSIST || (!dirty && !writing && !saveTimer)) return;
  closed = true; clearTimeout(saveTimer);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.exit.tmp';
  fs.writeFileSync(tmp, JSON.stringify([...byId.values()]), { mode: 0o600 });
  tryBackup(); fs.renameSync(tmp, FILE);
}

const newStats = () => ({ playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} });
const cleanName = n => (typeof n === 'string' ? n : '').replace(/[\u0000-\u001f\u007f#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const randomTag = () => String(1000 + Math.floor(Math.random() * 9000));

export function getAccount(id) { return byId.get(id) || null; }
export const hasAccount = token => typeof token === 'string' && byToken.has(token);
export function byTag(name, tag) { for (const a of byId.values()) if (a.tag === tag && a.name.toLowerCase() === String(name).toLowerCase()) return a; return null; }

// 토큰으로 찾고, 없으면 새 손님 계정
export function login(token, name) {
  let a = typeof token === 'string' ? byToken.get(token) : null;
  if (!a) {
    a = { id: nextId++, token: crypto.randomBytes(18).toString('base64url'), name: cleanName(name) || `병사${nextId}`, tag: randomTag(), created: Date.now(), xp: 0, level: 1, stats: newStats(), friends: [], requests: [], loadout: null, outfit: null };
    byId.set(a.id, a); byToken.set(a.token, a); saveSoon();
  }
  ensureWallet(a);
  passOf(a);
  return a;
}
// 지갑이 없는 계정(새 계정, 상점이 생기기 전의 계정)에는 시작 코인을 준다
function ensureWallet(a) {
  if (Number.isInteger(a.coins) && Array.isArray(a.owned)) return;
  a.coins = START_COINS; a.owned = []; a.skins = {}; saveSoon();
}

// ───── 상점 ─────
// 오늘 진열된 스킨과 무기 전용 스킨(도색·모델 스킨, 항상 판다)만 살 수 있다. 값은 서버의 목록에서 읽는다. 반환: null = 샀음, 아니면 못 산 이유
export function buySkin(a, id, now = Date.now()) {
  const item = typeof id === 'string' ? SHOP_SKINS.get(id) : null;
  const offer = dailyOffer(shopDay(now));
  if (!item || (!item.weapon && offer.featured !== id && !offer.list.includes(id))) return 'not_offered';
  if (a.owned.includes(id)) return 'owned';
  if (a.coins < item.price) return 'coins';
  a.coins -= item.price; a.owned.push(id); saveSoon();
  return null;
}
// ───── 배틀패스 (shared/pass.js) ─────
const seasonEnds = PASS_ENDS || SEASON.ends;
// 이 계정의 이번 시즌 진행. 없거나 지난 시즌 것이면 새로 시작한다
export function passOf(a) {
  if (!a.pass || a.pass.season !== SEASON.id) { a.pass = newPass(); saveSoon(); }
  return a.pass;
}
// 반환: null = 해금함, 아니면 못 한 이유
export function buyPremium(a, now = Date.now()) {
  const p = passOf(a);
  if (now >= seasonEnds) return 'ended';
  if (p.premium) return 'owned';
  if (a.coins < PREMIUM_PRICE) return 'coins';
  a.coins -= PREMIUM_PRICE; p.premium = true; saveSoon();
  return null;
}
export function claimReward(a, level, track, now = Date.now()) {
  const p = passOf(a);
  if (now >= seasonEnds) return 'ended';
  if (!Number.isInteger(level)) return 'none';
  const state = rewardState(p, level, track);
  if (state !== 'ready') return state;
  const r = TIERS[level - 1][track];
  if (r.type === 'coins') a.coins += r.amount;
  else if (r.type === 'boost') p.boost += r.matches;
  else if (!a.owned.includes(r.id)) a.owned.push(r.id);
  p.claimed[track].push(level); saveSoon();
  return null;
}
// 경기 한 판의 패스 경험치. 부스트가 남아 있으면 더 주고 한 경기를 쓴다
function addPassXp(a, xp, sec, now) {
  const p = passOf(a), before = passLevel(p.xp);
  if (now >= seasonEnds || !(sec >= 60) || before >= MAX_LEVEL) return { passXp: 0, passUps: 0, boosted: false };
  const boosted = p.boost > 0, gain = boosted ? Math.round(xp * (1 + BOOST_RATE)) : xp;
  if (boosted) p.boost--;
  p.xp = Math.min(p.xp + gain, (MAX_LEVEL - 1) * XP_PER_LEVEL);
  return { passXp: gain, passUps: passLevel(p.xp) - before, boosted };
}
const passWire = a => { const p = passOf(a); return { ...p, claimed: { free: [...p.claimed.free], premium: [...p.claimed.premium] }, endsIn: Math.max(0, seasonEnds - Date.now()) }; };

export function rename(a, name) { const n = cleanName(name); if (n) { a.name = n; saveSoon(); } return a.name; }

// ───── 레벨 (기획 13.2: 경험치 양·레벨 곡선 미확정 → 임시) ─────
export const xpToNext = level => 600 + 200 * (level - 1);
export function addXp(a, xp) {
  a.xp += xp;
  let ups = 0;
  while (a.xp >= xpToNext(a.level)) { a.xp -= xpToNext(a.level); a.level++; ups++; }
  return ups;
}
// 경기 한 판의 경험치: 참여 + 킬·어시스트·점령 + 승리
export const matchXp = r => Math.round(100 + r.kills * 25 + r.assists * 10 + r.caps * 40 + (r.result === 'win' ? 200 : r.result === 'draw' ? 80 : 0) + Math.min(r.sec, 900) / 6);

// 경기 결과 기록. r = { sec, result: win|loss|draw, kills, deaths, assists, caps, weapons: { id: { kills, deaths, dmg, shots, hits, heads } } }
export function recordMatch(a, r, now = Date.now()) {
  const s = a.stats;
  s.playSec += Math.round(r.sec); s.matches++;
  if (r.result === 'win') s.wins++; else if (r.result === 'loss') s.losses++; else s.draws++;
  s.kills += r.kills; s.deaths += r.deaths; s.assists += r.assists; s.caps += r.caps;
  for (const [id, w] of Object.entries(r.weapons)) {
    const t = s.weapons[id] || (s.weapons[id] = { uses: 0, kills: 0, deaths: 0, dmg: 0, shots: 0, hits: 0, heads: 0 });
    t.uses++; for (const k of ['kills', 'deaths', 'dmg', 'shots', 'hits', 'heads']) t[k] += Math.round(w[k] || 0);
  }
  const xp = matchXp(r), ups = addXp(a, xp), coins = matchCoins(r);
  a.coins += coins;
  const pass = addPassXp(a, xp, r.sec, now);
  saveSoon();
  return { xp, ups, coins, ...pass };
}
// 브라우저에 보내는 내 정보 (토큰은 hello 응답에만)
export const profile = a => ({ id: a.id, name: a.name, tag: a.tag, level: a.level, xp: a.xp, next: xpToNext(a.level), stats: a.stats, coins: a.coins, owned: [...a.owned], pass: passWire(a) });
export const publicCard = a => ({ id: a.id, name: a.name, tag: a.tag, level: a.level });
