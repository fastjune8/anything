// 초대 링크 (https://…/?invite=코드): 열면 보낸 사람의 파티에 들어간다. 보낸 사람이 경기 중이면 그 방까지 따라간다.
//   코드는 짐작할 수 없는 무작위, 서버 메모리에만 두고 6시간 뒤 버린다 (서버를 다시 켜면 모두 무효)
import crypto from 'node:crypto';
import { sessions, send, sessionOf, note, statusOf } from './sessions.js';
import { inviteJoin } from './social.js';

const TTL = 6 * 3600000;
const codes = new Map(); // 코드 → { owner, until }
function codeFor(id, now = Date.now()) {
  for (const [code, c] of codes) {
    if (c.until <= now) codes.delete(code);
    else if (c.owner === id) { c.until = now + TTL; return code; } // 한 사람에 하나
  }
  const code = crypto.randomBytes(6).toString('base64url');
  codes.set(code, { owner: id, until: now + TTL });
  return code;
}
// 파티원 중 경기 중인 사람 (파티장 우선) → 따라 들어갈 방
function partyRoom(s) {
  if (!s.party) return null;
  for (const id of [s.party.leader, ...s.party.members]) { const o = sessionOf(id); if (o && o !== s && o.room) return { host: o, room: o.room }; }
  return null;
}

export const INVITE = {
  ilink(s) { send(s, { t: 'ilink', code: codeFor(s.id) }); },
  ijoin(s, m) {
    const c = typeof m.code === 'string' ? codes.get(m.code) : null;
    if (!c || c.until <= Date.now()) { note(s, '초대 링크가 만료되었습니다. 친구에게 새 링크를 받으세요'); return; }
    if (c.owner === s.id || s.room) return;
    const host = sessions.get(c.owner);
    if (!host) { note(s, '초대한 친구가 지금 접속해 있지 않습니다'); return; }
    const fail = inviteJoin(s, host);
    if (fail) { note(s, fail); return; }
    note(s, `${host.acc.name} 님의 파티에 들어갔습니다`);
    if (partyRoom(s)) send(s, { t: 'ifollow', name: host.acc.name, status: statusOf(host) });
  },
  // 파티원이 있는 경기에 들어간다 (무기를 고른 뒤 브라우저가 보낸다)
  ifollow(s) {
    const at = !s.room && partyRoom(s);
    if (!at) return;
    const { host, room } = at;
    if (room.humans().length >= room.maxPlayers) { note(s, '친구의 방이 가득 찼습니다. 다음 판에 함께하세요'); return; }
    room.joinGroup([s], host.player.team);
  },
};
