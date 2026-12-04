// 방 목록 · 빠른 매칭 · 커스텀 방 (기획 12.3, 12.6)
//   빠른 매칭: 동시 접속이 적어도 바로 시작되도록, 고른 모드에서 자리가 있는 방에 넣고(파티는 같은 팀) 없으면 새로 만든다. 모자란 인원은 봇.
import { MODES, DEFAULT_MODE } from '../../shared/modes.js';
import { MAP_IDS } from '../../shared/maps/index.js';
import { sanitizeChat } from '../chat.js';
import { profile, recordMatch } from './accounts.js';
import { Room } from '../game/room.js';
import { matchMsFor } from '../config.js';
import { perf } from '../perf.js';
import { send, sessionOf, note } from './sessions.js';
import { notifyFriends, notifyAll, refreshParty } from './social.js';

const MAX_CUSTOM = 30;
const PASS_TRIES = 5, PASS_WINDOW_MS = 60000; // 방 비밀번호를 계속 틀리면 잠시 막는다 (계정마다)
const passFails = new Map();                  // 계정 id → 틀린 시각들
const modeOf = m => (typeof m === 'string' && Object.hasOwn(MODES, m) ? m : DEFAULT_MODE); // 'constructor' 같은 이름 거르기
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const rooms = new Set();
let nextRoom = 1;

// 방이 부르는 것
const HUB = {
  removeRoom(room) { rooms.delete(room); },
  // 경기에서 나와 로비로 (방에서 나감 / 결과 화면에서 로비 선택)
  toLobby(s) {
    s.room = null; s.player = null;
    send(s, { t: 'lobby', me: profile(s.acc) });
    notifyFriends(s.id); refreshParty(s.party);
  },
  profileOf: s => profile(s.acc),
  record: (s, r) => recordMatch(s.acc, r),
  account: s => s.acc,
  status: () => { notifyAll(); },
};

function makeCode() {
  for (;;) {
    const code = Array.from({ length: 4 }, () => CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]).join('');
    if (![...rooms].some(r => r.custom && r.custom.code === code)) return code;
  }
}
function newRoom(mode, custom = null) {
  const room = new Room({ number: nextRoom++, mode, custom, hub: HUB });
  rooms.add(room);
  return room;
}
function findRoom(mode, size) {
  for (const r of rooms) if (!r.custom && r.mode === mode && r.canFit(size)) return r;
  return newRoom(mode);
}
export const customRooms = () => [...rooms].filter(r => r.custom).map(r => r.summary());

export const MATCH = {
  // 빠른 매칭 (기획 12.3). 파티는 파티장이 시작한다
  qm(s, m) {
    const mode = modeOf(m.mode);
    if (s.room) return;
    if (s.party && s.party.leader !== s.id) { note(s, '파티장만 매칭을 시작할 수 있습니다'); return; }
    const group = s.party ? [...s.party.members].map(sessionOf).filter(x => x && !x.room) : [s];
    for (const g of group) { g.queue = mode; send(g, { t: 'queue', mode }); }
    refreshParty(s.party);
    const room = findRoom(mode, group.length);
    for (const g of group) g.queue = null;
    room.joinGroup(group);
    for (const g of group) notifyFriends(g.id);
    refreshParty(s.party);
  },
  // 커스텀 방 (기획 12.6)
  rooms(s) { send(s, { t: 'rooms', list: customRooms() }); },
  rcreate(s, m) {
    if (s.room) return;
    if (customRooms().length >= MAX_CUSTOM) { send(s, { t: 'denied', reason: 'limit' }); return; }
    const mode = modeOf(m.mode), cfg = MODES[mode];
    const minutes = [3, 5, 8, 10, 15].includes(m.minutes) ? m.minutes : cfg.minutes;
    const max = Number.isInteger(m.max) ? Math.max(2, Math.min(cfg.max, m.max)) : cfg.max;
    const custom = {
      code: makeCode(), name: (sanitizeChat(m.name) || '').slice(0, 20) || `${s.acc.name}의 방`,
      pass: typeof m.pass === 'string' ? m.pass.slice(0, 16) : '', bots: m.bots !== false, minutes, max,
      map: typeof m.map === 'string' && MAP_IDS.includes(m.map) ? m.map : null, host: s.id, // null = 맵 풀에서 경기마다 무작위
      matchMs: process.env.MATCH_SECONDS ? matchMsFor(cfg) : minutes * 60000,
    };
    const room = newRoom(mode, custom);
    room.joinGroup([s]);
    notifyFriends(s.id);
  },
  rjoin(s, m) {
    if (s.room) return;
    const room = [...rooms].find(r => r.custom && r.custom.code === String(m.code || '').trim().toUpperCase());
    if (!room) { send(s, { t: 'denied', reason: 'not_found' }); return; }
    if (room.custom.pass) {
      const fails = (passFails.get(s.id) || []).filter(t => Date.now() - t < PASS_WINDOW_MS);
      if (fails.length >= PASS_TRIES) { note(s, '비밀번호를 여러 번 틀렸습니다. 1분 뒤에 다시 시도하세요'); return; }
      if (room.custom.pass !== String(m.pass || '')) { passFails.set(s.id, [...fails, Date.now()]); send(s, { t: 'denied', reason: 'password' }); return; }
      passFails.delete(s.id);
    }
    if (room.humans().length >= room.custom.max) { send(s, { t: 'denied', reason: 'full' }); return; }
    room.joinGroup([s]);
    notifyFriends(s.id);
  },
};

perf.setProbe(() => ({ players: [...rooms].reduce((n, r) => n + r.players.size, 0), rooms: rooms.size }));
