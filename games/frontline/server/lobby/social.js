// 친구 · 파티 · 채팅 · 신고 (기획 12.2~12.5)
import { sanitizeChat, allowChat } from '../chat.js';
import { getAccount, byTag, publicCard, touch, bannerOf, titleOf } from './accounts.js';
import { addReport } from '../store/repo.js';
import { sessions, send, sessionOf, note, statusOf } from './sessions.js';

const PARTY_MAX = 5, MAX_FRIENDS = 100, MAX_REQUESTS = 50;
const parties = new Map();           // 파티 id → { id, leader, members: Set(계정 id), invites: Set }
let nextParty = 1;

export function pushFriends(s) {
  if (!s) return;
  const list = s.acc.friends.map(getAccount).filter(Boolean).map(a => ({ ...publicCard(a), status: statusOf(sessionOf(a.id)) }));
  const inc = s.acc.requests.map(getAccount).filter(Boolean).map(publicCard);
  send(s, { t: 'friends', list, inc });
}
export function notifyFriends(id) {
  const a = getAccount(id);
  if (!a) return;
  for (const f of a.friends) pushFriends(sessionOf(f));
}
export function notifyAll() { for (const s of sessions.values()) pushFriends(s); }

function createParty(s) {
  const p = { id: nextParty++, leader: s.id, members: new Set([s.id]), invites: new Set() };
  parties.set(p.id, p); s.party = p;
  refreshParty(p);
  return p;
}
// 초대 링크로 들어오기: 상대의 파티(없으면 만든다)에 들어간다. 반환: null = 들어감, 아니면 이유
export function inviteJoin(s, host) {
  if (s.party && s.party === host.party) return null;
  if (host.party && host.party.members.size >= PARTY_MAX) return '그 파티는 가득 찼습니다';
  const p = host.party || createParty(host);
  leaveParty(s);
  p.members.add(s.id); p.invites.delete(s.id); s.party = p;
  refreshParty(p);
  return null;
}
export function leaveParty(s) {
  const p = s.party;
  if (!p) return;
  p.members.delete(s.id); s.party = null;
  send(s, { t: 'party', party: null });
  if (!p.members.size) { parties.delete(p.id); return; }
  if (p.leader === s.id) p.leader = [...p.members][0];
  refreshParty(p);
}
export function refreshParty(p) {
  if (!p) return;
  const members = [...p.members].map(id => { const o = sessionOf(id); return o ? { ...publicCard(o.acc), status: statusOf(o), outfit: o.outfit, loadout: o.loadout, skins: o.skins, banner: bannerOf(o.acc), title: titleOf(o.acc) } : null; }).filter(Boolean); // outfit·loadout: 로비 파티 무대가 파티원의 모습·주무기를 보여 준다
  for (const id of p.members) send(sessionOf(id), { t: 'party', party: { id: p.id, leader: p.leader, members } });
}

// 계정이 지워질 때: 친구 목록에서 뺀다
export function forgetFriend(account) {
  for (const id of account.friends) {
    const o = getAccount(id);
    if (!o) continue;
    o.friends = o.friends.filter(x => x !== account.id); o.requests = o.requests.filter(x => x !== account.id); touch(o);
  }
}

// ───── 신고 ─────
export const REPORT_REASONS = { cheat: '부정행위', abuse: '욕설·괴롭힘', name: '부적절한 이름', other: '기타' };
const REPORT_WINDOW = 600000, REPORT_MAX = 5, CONTEXT_LINES = 8;
const reportTimes = new Map(); // 계정 id → 신고한 시각들
const said = new Map();        // 계정 id → 최근에 한 채팅 (신고에 붙인다. 접속이 끝나면 지운다)
export function heard(id, text) { const l = said.get(id) || []; l.push(text); if (l.length > CONTEXT_LINES) l.shift(); said.set(id, l); }
export const forgetChat = id => { said.delete(id); };

export const SOCIAL = {
  chat(s, m) {
    const text = sanitizeChat(m.text);
    if (!text || !allowChat(s, Date.now())) return;
    const line = { t: 'chat', ch: m.ch, from: s.id, name: s.acc.name, text };
    if (m.ch === 'party' && s.party) { heard(s.id, text); for (const id of s.party.members) send(sessionOf(id), line); }
    else if (m.ch === 'room' && s.room) { heard(s.id, text); s.room.chat(s, text); }
    else if (m.ch === 'lobby') { heard(s.id, text); for (const o of sessions.values()) if (!o.room) send(o, { ...line, ch: 'lobby' }); }
  },
  report(s, m) {
    const target = getAccount(m.id | 0);
    if (!target || target.id === s.id || !Object.hasOwn(REPORT_REASONS, m.reason)) return;
    const now = Date.now(), times = (reportTimes.get(s.id) || []).filter(t => now - t < REPORT_WINDOW);
    if (times.length >= REPORT_MAX) { note(s, '신고를 너무 자주 보냈습니다. 잠시 후 다시 시도하세요'); return; }
    reportTimes.set(s.id, [...times, now]);
    addReport(s.id, target.id, m.reason, JSON.stringify({ name: target.name, chat: said.get(target.id) || [] }));
    note(s, `${target.name} 님을 신고했습니다. 운영자가 확인합니다`);
  },
  // 친구 (기획 12.4): 요청 → 수락하면 서로 친구
  'fr+'(s, m) {
    const [name, tag] = String(m.tag || '').split('#');
    const t = byTag((name || '').trim(), (tag || '').trim());
    if (!t || t.id === s.id) { note(s, '그 친구 코드를 찾을 수 없습니다 (이름#숫자4자리)'); return; }
    if (s.acc.friends.includes(t.id)) { note(s, '이미 친구입니다'); return; }
    if (t.requests.includes(s.id)) { note(s, '이미 요청을 보냈습니다'); return; }
    if (s.acc.requests.includes(t.id)) { SOCIAL.fra(s, { id: t.id, ok: true }); return; } // 상대도 나에게 요청했다 → 바로 친구
    if (t.requests.length >= MAX_REQUESTS || s.acc.friends.length >= MAX_FRIENDS) { note(s, '친구 목록이나 상대의 요청함이 가득 찼습니다'); return; }
    t.requests.push(s.id); touch(t);
    note(s, `${t.name}#${t.tag} 에게 친구 요청을 보냈습니다`);
    pushFriends(sessionOf(t.id));
  },
  fra(s, m) {
    const id = m.id | 0, i = s.acc.requests.indexOf(id);
    if (i < 0) return;
    const o = getAccount(id);
    if (!o) { s.acc.requests.splice(i, 1); touch(s.acc); pushFriends(s); return; } // 지워진 계정의 요청
    if (m.ok && (s.acc.friends.length >= MAX_FRIENDS || o.friends.length >= MAX_FRIENDS)) { note(s, `친구는 최대 ${MAX_FRIENDS}명입니다`); return; }
    s.acc.requests.splice(i, 1);
    if (m.ok) { if (!s.acc.friends.includes(id)) s.acc.friends.push(id); if (!o.friends.includes(s.id)) o.friends.push(s.id); }
    touch(s.acc, o); pushFriends(s); pushFriends(sessionOf(id));
  },
  'fr-'(s, m) {
    const id = m.id | 0, o = getAccount(id);
    s.acc.friends = s.acc.friends.filter(x => x !== id);
    if (o) o.friends = o.friends.filter(x => x !== s.id);
    touch(s.acc, o); pushFriends(s); pushFriends(sessionOf(id));
  },
  // 파티 (기획 12.2)
  pinv(s, m) {
    const o = sessionOf(m.id | 0);
    if (!o || !s.acc.friends.includes(o.id)) { note(s, '접속 중인 친구만 초대할 수 있습니다'); return; }
    const p = s.party || createParty(s);
    if (p.members.size >= PARTY_MAX) { note(s, `파티는 최대 ${PARTY_MAX}명입니다`); return; }
    p.invites.add(o.id);
    send(o, { t: 'pinv', party: p.id, from: s.id, name: s.acc.name });
    note(s, `${o.acc.name} 을(를) 파티에 초대했습니다`);
  },
  pjoin(s, m) {
    const p = parties.get(m.party | 0);
    if (!p || !p.invites.has(s.id) || p.members.size >= PARTY_MAX) { note(s, '파티에 들어갈 수 없습니다 (초대가 끝났거나 가득 참)'); return; }
    leaveParty(s);
    p.invites.delete(s.id); p.members.add(s.id); s.party = p;
    refreshParty(p);
  },
  pleave(s) { leaveParty(s); },
};
