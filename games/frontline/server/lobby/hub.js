// 로비 (기획 12장): 접속·종료와 메시지 나누기. 경기 중 메시지는 그 사람의 방으로 넘긴다.
//   친구·파티·채팅·신고 = social.js, 매칭·커스텀 방 = matchmaking.js, 상점·배틀패스 = store.js, 로그인 = ../auth/service.js
//   세션 = 계정 하나의 연결 하나. 같은 계정으로 다시 접속하면 예전 연결을 끊는다.
import crypto from 'node:crypto';
import { MODES } from '../../shared/modes.js';
import { MAP_IDS } from '../../shared/maps/index.js';
import { makeLoadout, loadoutWire } from '../../shared/sim/player.js';
import { sanitizeOutfit } from '../../shared/cosmetics.js';
import { sanitizeGunSkins } from '../../shared/shop.js';
import { WEAPONS } from '../../shared/weapons.js';
import { enter, rename, profile, touch } from './accounts.js';
import { banOf, removeAccount } from '../store/repo.js';
import { runAuth } from '../auth/service.js';
import { usableSkins } from './billing.js';
import { AUTH_ENABLED, GOOGLE_CLIENT_ID, VERSION, STARTED_AT } from '../config.js';
import { sessions, send, sessionOf, note } from './sessions.js';
import { SOCIAL, pushFriends, notifyFriends, refreshParty, leaveParty, forgetFriend, forgetChat } from './social.js';
import { MATCH, rooms } from './matchmaking.js';
import { STORE } from './store.js';
import { MAIL, sendMails } from './mailwire.js';
import { INVITE } from './invite.js';
import { SIM } from '../diag.js';

export { sessions, rooms };
export const BANNED_CLOSE = 4005;
const BAN_CHECK_MS = 30000;

const BUILD = `${VERSION}-${STARTED_AT.toString(36)}`; // 서버를 다시 켜면(배포) 달라진다 → 열려 있던 화면이 새로고침해 새 코드를 받는다
const WEAPON_IDS = WEAPONS.map(w => w.id);
const gunSkinsOf = (a, raw) => sanitizeGunSkins(raw, usableSkins(a), WEAPON_IDS);

// ───── 접속 / 종료 ─────
function refuseBanned(ws, ban) { ws.send(JSON.stringify({ t: 'banned', reason: ban.reason, until: ban.until })); ws.close(BANNED_CLOSE); }

export function hello(ws, m, ip) {
  const { account: acc, token } = enter(m.token, m.name);
  const ban = banOf(acc.id);
  if (ban) { refuseBanned(ws, ban); return null; }
  const old = sessions.get(acc.id);
  if (old && old.ws !== ws) { send(old, { t: 'kicked', reason: 'dup' }); dropSession(old); try { old.ws.close(); } catch { /* 이미 닫힘 */ } }
  const s = { id: acc.id, acc, ws, ip, token, delta: m.d === 1, nonce: crypto.randomBytes(12).toString('base64url'), authBusy: false, room: null, player: null, party: null, queue: null, chatTimes: [] };
  s.loadout = loadoutWire(makeLoadout(acc.loadout));
  s.outfit = sanitizeOutfit(acc.outfit);
  s.skins = gunSkinsOf(acc, acc.skins);
  sessions.set(acc.id, s);
  send(s, { t: 'hi', build: BUILD, sim: SIM, token, me: profile(acc), loadout: s.loadout, outfit: s.outfit, skins: s.skins, modes: Object.keys(MODES), maps: MAP_IDS, auth: { enabled: AUTH_ENABLED, google: GOOGLE_CLIENT_ID || null, nonce: s.nonce } });
  pushFriends(s); notifyFriends(acc.id); sendMails(s);
  return s;
}
export function dropSession(s) {
  if (sessions.get(s.id) !== s) return;
  if (s.room) s.room.leave(s);
  leaveParty(s);
  sessions.delete(s.id);
  forgetChat(s.id);
  notifyFriends(s.id);
}
// 다른 곳에서 그 계정의 로그인을 모두 풀었을 때 지금 접속도 끊는다
function evict(accountId, reason) {
  const s = sessionOf(accountId);
  if (!s) return;
  send(s, { t: 'kicked', reason }); dropSession(s); s.ws.close();
}
// 운영 도구(server/admin.js)가 정지한 계정을 접속 중에도 내보낸다
setInterval(() => {
  for (const s of [...sessions.values()]) {
    const ban = banOf(s.id);
    if (ban) { dropSession(s); refuseBanned(s.ws, ban); } else { dropLostSkins(s); sendMails(s, false); }
  }
}, BAN_CHECK_MS).unref();
// 체험이 끝났거나 환불로 회수한 스킨은 벗긴다 (진행 중인 경기에는 다음 경기부터)
function dropLostSkins(s) {
  const skins = gunSkinsOf(s.acc, s.skins);
  if (JSON.stringify(skins) === JSON.stringify(s.skins)) return;
  s.skins = s.acc.skins = skins; touch(s.acc);
  send(s, { t: 'lo', loadout: s.loadout, outfit: s.outfit, skins });
  send(s, { t: 'profile', me: profile(s.acc) });
}

// ───── 로그인 ─────
async function auth(s, m) {
  if (s.authBusy) return;
  s.authBusy = true;
  try {
    const r = await runAuth({ account: s.acc, token: s.token, ip: s.ip, nonce: s.nonce }, m);
    if (r.error) { send(s, { t: 'auth', op: m.op, ok: false, error: r.error }); return; }
    if (r.revoked !== undefined && r.revoked !== s.id) evict(r.revoked, 'logout');
    if (r.token) s.token = r.token;
    send(s, { t: 'auth', op: m.op, ok: true, ...(r.token !== undefined ? { token: r.token } : {}), ...(r.recovery ? { recovery: r.recovery } : {}), ...(r.card ? { card: r.card } : {}), ...(r.reconnect ? { reconnect: true } : {}) });
    if (r.remove) { const acc = s.acc; dropSession(s); forgetFriend(acc); removeAccount(acc.id); return; }
    if (!r.reconnect && sessions.get(s.id) === s) send(s, { t: 'profile', me: profile(s.acc) });
  } finally { s.authBusy = false; }
}

// ───── 메시지 ─────
const LOBBY = {
  ...SOCIAL, ...MATCH, ...STORE, ...MAIL, ...INVITE,
  name(s, m) { rename(s.acc, m.name); send(s, { t: 'profile', me: profile(s.acc) }); notifyFriends(s.id); refreshParty(s.party); },
  lo(s, m) { // 출전 무기·스킬, 외형 (매치 시작 전에 고른다, 기획 3.3)
    if (m.loadout) { const lo = makeLoadout(m.loadout); s.loadout = loadoutWire(lo); s.acc.loadout = s.loadout; }
    if (m.outfit) { s.outfit = sanitizeOutfit(m.outfit); s.acc.outfit = s.outfit; }
    if (m.skins) { s.skins = gunSkinsOf(s.acc, m.skins); s.acc.skins = s.skins; }
    touch(s.acc);
    send(s, { t: 'lo', loadout: s.loadout, outfit: s.outfit, ...(m.skins ? { skins: s.skins } : {}) });
    if (m.skins || m.loadout) refreshParty(s.party);
  },
  stats(s) { send(s, { t: 'profile', me: profile(s.acc) }); },
  auth(s, m) { auth(s, m).catch(e => { console.error('[로그인 처리 오류]', e.message); note(s, '처리하지 못했습니다'); }); },
};

export function onMessage(s, m) {
  if (sessions.get(s.id) !== s) return; // 끊기로 한 연결에서 늦게 온 것
  if (s.room && s.room.handle(s, m)) return; // 경기 메시지 (cmd · leave · rematch …)
  const h = Object.hasOwn(LOBBY, m.t) ? LOBBY[m.t] : null;
  if (h) h(s, m);
}

// 상태 확인 (/status)
export function hubStats() {
  const modes = {};
  for (const id of Object.keys(MODES)) modes[id] = { rooms: 0, humans: 0 };
  let humans = 0;
  for (const r of rooms) { const n = r.humans().length; humans += n; modes[r.mode].rooms++; modes[r.mode].humans += n; }
  return { online: sessions.size, rooms: rooms.size, humans, modes, custom: [...rooms].filter(r => r.custom).length };
}
