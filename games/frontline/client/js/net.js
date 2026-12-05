// 서버 통신: 연결 하나로 로비와 경기를 모두 (docs/PROTOCOL.md). 페이지를 열면 바로 접속해 손님 계정으로 로그인한다.
import { skinName } from '/shared/shop.js';
import { TIERS, rewardName, rewardSummary } from '/shared/pass.js';
import { WEAPONS } from '/shared/weapons.js';
import { reloadSoundSpec } from './gunanim.js';
import { HEALTH } from '/shared/sim/config.js';
import { me, inp, game, roster, net, lobby, takeMe } from './state.js';
import { fromServer, setServerGunSkins } from './loadout.js';
import { makeLoadout } from '/shared/sim/player.js';
import { addChatLine, clearChat, closeChat } from './chat.js';
import { impact, addTracer, spawnGrenade, explode, clearGrenades, clearImpacts } from './fx.js';
import { onKunaiEvent, clearKunai } from './kunai.js';
import { playFx, vfx } from './vfx.js';
import { clearMuzzleFx } from './muzzlefx.js';
import { nameOf, killFeed, feedNote, hurt, showHit, damageNumber, rosterSet, applyKD, showEnd, showDeath, setHudOn, banner, setZones } from './hud.js';
import { remotes, addRemote, removeRemote, clearRemotes, remoteFired, remoteMuzzle, remoteReload, onSnapshot, remoteSpawn, remoteDied, remoteHook } from './remotes.js';
import { onSound, clearSounds } from './minimap.js';
import { loadMap, world, breakWindow, setWindowStates } from './scene.js';
import { sfx, audioAt, otherAt, swingSound, reloadSoundAll } from './sfx.js';
import { clock } from './clock.js';
import { apply as applyDelta } from '/shared/delta.js';
import { diag } from './netdiag.js';
import { takeCmds, reconcile, resetSession, placeMe, bindSend, teleport } from './predict.js';
import { flinch } from './recoil.js';
import { lobbyUpdate, lobbyNote, showLobby } from './lobby.js';
import { $, V3, NOLOCK, setMode, START_AT, esc } from './util.js';
import { onAuth, accountChanged } from './menu/account.js';
import { moveOnHi, onMove } from './menu/move.js';
import { isMuted } from './menu/players.js';
import { setDisplay } from './dom.js';
import { track } from './analytics.js';
import { showAd, closeAd } from './lobbystore.js';

const _v = new V3(), _w = new V3();
let retry = 0;
bindSend(m => net.send(m));

// ?ws=포트 : 같은 컴퓨터의 다른 포트로 접속 (네트워크 장애 재현 프록시 시험용. 다른 호스트는 안 된다 → 토큰이 엉뚱한 곳으로 가지 않는다)
const WS_PORT = /^\d{2,5}$/.test(new URLSearchParams(location.search).get('ws') || '') ? new URLSearchParams(location.search).get('ws') : null;
let pingTimer = 0, entered = false;
export function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${WS_PORT ? `${location.hostname}:${WS_PORT}` : location.host}`);
  net.ws = ws;
  ws.onopen = () => {
    retry = 0; net.open = true;
    clearInterval(pingTimer); pingTimer = setInterval(() => net.send({ t: 'ping', c: performance.now() }), 1000); // RTT 측정 (F3)
    ws.send(JSON.stringify({ t: 'hello', d: 1, token: localStorage.getItem('fd_token') || undefined, name: localStorage.getItem('fd_name') || undefined }));
  };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } diag.msg(m.t, e.data.length); onMessage(m); };
  ws.onclose = ev => {
    if (net.ws !== ws) return;
    net.open = false;
    if (game.joined) toLobbyScreen('서버와의 연결이 끊어졌습니다. 다시 연결하는 중…');
    else lobbyNote('서버에 연결하는 중…');
    if (ev.code === 4005) { lobbyNote(bannedText || REFUSED[4005]); return; } // 정지: 다시 접속하지 않는다
    const refused = REFUSED[ev.code]; // 서버가 거절: 이유를 보여 주고 천천히 다시 시도
    if (refused) lobbyNote(refused);
    setTimeout(connect, refused ? 5000 : Math.min(5000, 800 * ++retry));
  };
}

// 경기 화면 → 로비 화면 (상태 정리)
function toLobbyScreen(message = '') {
  game.joined = false; game.matchState = 'idle'; game.room = null; game.end = null; game.death = null; game.dom = null;
  clearRemotes(); roster.clear(); clearGrenades(); clearImpacts(); clearSounds(); vfx.clear(); clearMuzzleFx(); clearKunai();
  me.alive = true; me.team = -1;
  inp.keys.clear(); inp.fireHeld = inp.adsHeld = false;
  if (inp.chatOpen) closeChat();
  clearChat();
  if (document.pointerLockElement) document.exitPointerLock();
  for (const id of ['pause', 'dead', 'endscr', 'banner', 'roomtag']) setDisplay($(id), false);
  setHudOn(false);
  showLobby(message);
}
export function leaveMatch() {
  if (game.joined && game.matchState === 'playing') track('match_left', { mode: game.mode });
  net.send({ t: 'leave' });
}

// 서버가 접속을 거절할 때의 닫기 코드 (server/net.js CLOSE)
const REFUSED = {
  4001: '같은 인터넷 주소에서 접속이 너무 많습니다. 잠시 후 다시 시도합니다…',
  4002: '서버가 가득 찼습니다. 잠시 후 다시 시도합니다…',
  4003: '같은 인터넷 주소에서 새 계정이 너무 많이 만들어졌습니다. 나중에 다시 접속해 주세요.',
  4005: '이용이 정지된 계정입니다.',
};
let bannedText = '', serverBuild = null, myState = null;
const DENIED = { not_found: '그 코드의 방이 없습니다.', full: '방이 가득 찼습니다.', limit: '지금은 방을 더 만들 수 없습니다.', password: '비밀번호가 틀렸습니다.' };

function onMessage(m) {
  switch (m.t) {
    // ───── 로비 ─────
    case 'hi':
      if (serverBuild && m.build !== serverBuild) { location.reload(); return; } // 그 사이 배포됨: 새 화면 코드를 받는다
      serverBuild = m.build;
      localStorage.setItem('fd_token', m.token);
      takeMe(m.me); lobby.passUntil = Date.now() + m.me.pass.endsIn; me.name = m.me.name; fromServer(m.loadout, m.skins); net.send({ t: 'shop' });
      lobby.auth = m.auth; lobbyUpdate('me'); lobbyNote(''); accountChanged(); moveOnHi();
      if (!entered) { entered = true; track('lobby_entered', { load_seconds: Math.round(performance.now() / 1000) }); } // 다시 접속은 세지 않는다
      break;
    case 'store': lobby.store = m; lobbyUpdate('shop'); break;
    case 'ad': showAd(m); break;
    case 'adreward': track('ad_rewarded', { kind: m.kind, test: true }); lobbyNote(m.kind === 'coins' ? `광고 보상 ◆ ${m.amount} 을 받았습니다` : `${skinName(m.skin)} 스킨을 ${m.hours}시간 쓸 수 있습니다`); break;
    case 'profile': takeMe(m.me); if (m.me.pass) lobby.passUntil = Date.now() + m.me.pass.endsIn; me.name = m.me.name; lobbyUpdate('me'); accountChanged(); break;
    case 'friends': lobby.friends = m.list; lobby.inc = m.inc; lobbyUpdate('friends'); break;
    case 'party': lobby.party = m.party; lobbyUpdate('party'); break;
    case 'pinv': lobby.invites = [...lobby.invites.filter(i => i.party !== m.party), m]; lobbyUpdate('party'); break;
    case 'note': lobbyNote(m.text); if (game.joined) feedNote(`<span class="w">${esc(m.text)}</span>`); break;
    case 'auth': if (String(m.op).startsWith('move')) onMove(m); else onAuth(m); break;
    case 'banned': bannedText = `이용이 정지된 계정입니다 (${new Date(m.until).toLocaleString('ko-KR')} 까지) · 사유: ${m.reason}`; lobbyNote(bannedText); break;
    case 'queue': lobbyNote('매치를 찾는 중…'); break;
    case 'rooms': lobby.rooms = m.list; lobbyUpdate('rooms'); break;
    case 'denied': lobbyNote(DENIED[m.reason] || '들어갈 수 없습니다.'); break;
    case 'lo': if (m.skins) setServerGunSkins(m.skins); break;
    case 'shop': lobby.shop = { ...m, until: Date.now() + m.endsIn }; lobbyUpdate('shop'); break;
    case 'claimed': lobbyNote(`${rewardName(TIERS[m.level - 1][m.track])} 보상을 받았습니다`); break;
    case 'claimedall': lobbyNote(`보상 ${m.list.length}개를 받았습니다 · ${rewardSummary(m.list)}`); break;
    case 'bought': lobbyUpdate('shop'); lobbyNote(`${skinName(m.id)} 스킨을 샀습니다`); break;
    case 'lobby': takeMe(m.me); toLobbyScreen(''); lobbyUpdate('me'); break;
    case 'kicked': lobbyNote(m.reason === 'logout' ? '이 계정의 로그인이 해제되었습니다. 새로고침한 뒤 다시 로그인하세요.' : '다른 곳에서 같은 계정으로 접속해 연결을 끊었습니다.'); net.ws = null; break;
    case 'chat':
      if (isMuted(m.from)) break;
      if (m.ch === 'room') addChatLine(String(m.name), String(m.text), m.from === (lobby.me && lobby.me.id));
      else { const list = lobby.chat[m.ch] || (lobby.chat[m.ch] = []); list.push(m); if (list.length > 60) list.shift(); lobbyUpdate('chat'); }
      break;

    // ───── 경기 ─────
    case 'welcome': {
      myState = null;
      closeAd(); game.joined = true; me.id = m.id; me.team = m.team ?? -1; game.room = m.room; game.mode = m.mode;
      setMode(m.mode); loadMap(m.map);
      me.lo = makeLoadout(m.lo); me.ps.id = m.id;
      resetSession(); clock.reset(); clock.onTick(m.n, true);
      clearRemotes(); roster.clear(); clearChat(); clearGrenades(); clearImpacts(); clearSounds(); vfx.clear(); clearMuzzleFx(); clearKunai();
      startMatchState(m);
      for (const p of m.players) { rosterSet(p); if (p.id !== m.id) addRemote(p); }
      rosterSet({ id: m.id, acc: lobby.me?.id, name: me.name, team: me.team });
      setText('roomtag', game.room ? `커스텀 방 · ${game.room.name} · 코드 ${game.room.code}${game.room.locked ? ' 🔒' : ''}` : '');
      setDisplay($('menu'), false); setHudOn(true);
      if (!NOLOCK) setDisplay($('pause'), true, 'flex');
      if (m.state !== 'playing') { me.alive = false; }
      track('match_joined', { mode: m.mode, map: m.map, custom: !!m.room });
      break;
    }
    case 'start':
      clearImpacts();
      if (m.map) loadMap(m.map); // 재매치는 다른 맵일 수 있다 (loadMap 은 같은 맵이면 아무것도 안 한다)
      roster.clear(); rosterSet({ id: me.id, name: me.name, team: me.team });
      for (const p of m.players) { rosterSet(p); if (p.id !== me.id) addRemote(p); }
      startMatchState(m);
      feedNote('<span class="w">새 경기 시작</span>');
      track('match_joined', { mode: game.mode, map: m.map, custom: !!game.room, rematch: true });
      break;
    case 'snap': clock.onTick(m.n, true); diag.snap(); game.tick = m.n; onSnapshot(m.n, m.p); break;
    case 'pong': diag.pong(performance.now() - m.c); break;
    case 'me': { // 처음은 전체(ps), 그 뒤는 바뀐 것만(d)
      if (m.ps) myState = m.ps; else if (myState) applyDelta(myState, m.d); else break;
      if (game.joined) { reconcile({ ...m, ps: structuredClone(myState) }); if (!m.alive) me.hp = 0; }
      break;
    }
    case 'ev': clock.onTick(m.n, false); for (const e of m.l) onEvent(e); break;
    case 'end':
      game.matchState = 'victory'; showEnd(m); if (m.me && m.me.profile) takeMe(m.me.profile);
      track('match_completed', { mode: game.mode, result: m.me?.result, match_seconds: m.dur });
      break;
  }
}
function startMatchState(m) {
  world.setConsoleStates(m.brokenConsoles||[]);
  setWindowStates(m.brokenWindows||[]);
  game.matchState = 'playing'; game.goal = m.goal; game.teamScores = m.sc || [0, 0];
  game.endsAt = performance.now() + (m.left || 0); game.overtime = !!m.ot; game.respawn = m.respawn || game.respawn;
  game.end = null; game.death = null; game.rematch = null;
  game.dom = m.dom ? { pts: m.dom.pts } : null;
  setZones(m.dom ? m.dom.zones.map(([id, name, x, z, r, y = 0, height = 4, below = 1]) => ({ id, name, x, z, r, y, height, below })) : []);
}
const setText = (id, v) => { $(id).textContent = v; setDisplay($(id), !!v); };

function onEvent(e) {
  switch (e.e) {
    case 'glass': {
      if(breakWindow(e.id,e.d)){_v.fromArray(e.p);const a=audioAt(_v);sfx.glassBreak(a.dist,a.pan);}
      break;
    }
    case 'console': {
      if(world.breakConsole(e.id,false,e.p)){_v.fromArray(e.p);const a=audioAt(_v);sfx.powerFault(a.dist,a.pan);}
      break;
    }
    case 'spawn':
      if (e.id === me.id) {
        placeMe(e.p, e.y); me.hp = HEALTH.max; game.death = null;
        if (START_AT.length === 2 && !game.startedAt) teleport(START_AT[0], 0, START_AT[1]); // 스튜디오 "여기서 시작"
        game.startedAt = true;
      } else remoteSpawn(e.id, e.p, e.y);
      break;
    case 'pj': rosterSet(e.p); if (e.p.id !== me.id) addRemote(e.p); if (!e.p.bot) feedNote(`<span class="w">${esc(e.p.name)} 입장</span>`); break;
    case 'pl': { const p = roster.get(e.id); if (p && !p.bot) feedNote(`<span class="w">${esc(p.name)} 퇴장</span>`); roster.delete(e.id); removeRemote(e.id); break; }
    case 'shot': {
      const w = WEAPONS[e.w]; if (!w) break;
      _v.fromArray(e.o); const a = otherAt(_v);
      sfx.shot(w, a.dist, a.pan, a.k);
      if (w.bolt) sfx.mech('bolt', a.att, a.pan, 0.5);
      const r = remotes.get(e.id);
      if (r) { remoteMuzzle(r, e); remoteFired(r); }
      for (const l of e.l) { _w.set(l[0], l[1], l[2]); addTracer(_v, _w); impact(_w, l[3]); }
      break;
    }
    case 'mel': { const r = remotes.get(e.id); if (r) { remoteFired(r); const a = otherAt(r.pos); swingSound(WEAPONS[r.weapon], a.att, a.pan, a.k); } break; }
    case 'rl': { const r = remotes.get(e.id); const w = WEAPONS[e.w]; if (r && w) { const a = otherAt(r.pos); reloadSoundAll(reloadSoundSpec(r.rig.guns[e.w],w), w.reload, a.att, a.pan); remoteReload(r, e.w); } break; }
    case 'sk': { const r = remotes.get(e.id); if (r) { const a = otherAt(r.pos); sfx.whoosh(a.pan, a.k); if (e.k === 'adrenaline') playFx('skill_adrenaline', r.pos); } break; }
    case 'sw': { const r = remotes.get(e.id); if (r) { r.weapon = e.w; r.reload = null; } break; }
    case 'hook': remoteHook(e.id, e.p); break;
    case 'gl': spawnGrenade(e.id, e.o, e.v); if (e.by !== me.id) { const a = otherAt(_v.fromArray(e.o)); sfx.mech('pump', a.att, a.pan); } break;
    case 'boom': { explode(e.id, e.p, e.r); const a = audioAt(_v.fromArray(e.p)); sfx.boom(a.dist, a.pan); break; }
    case 'dmg': {
      if (e.to === me.id) {
        const src = remotes.get(e.from);
        me.hp = e.hp; hurt(e.d, src ? src.pos : null); sfx.hurt();
        flinch((Math.random() - 0.3) * 0.02, (Math.random() - 0.5) * 0.02);
      } else {
        const r = remotes.get(e.to);
        if (r) { r.hp = e.hp; if (e.k !== 'bleed') { _v.copy(r.pos); _v.y += 1.1; impact(_v, 6); } }
      }
      // 맞힘 표시는 서버가 피해를 확정했을 때만 낸다 (화면에서 먼저 내면 서버 판정과 어긋날 때 "맞았는데 피해가 없다"가 된다). 출혈의 지속 피해는 처치 때만
      if (e.from === me.id && e.to !== me.id) { damageNumber(e.d, !!e.h); if (e.k !== 'bleed' || e.hp <= 0) showHit(!!e.h, e.hp <= 0); }
      break;
    }
    case 'blk': damageNumber('보호', false); break;
    case 'kill': {
      applyKD(e.kd); if (e.sc) game.teamScores = e.sc;
      killFeed(e.k, e.v, e.w, e.how, e.as);
      if (e.as?.includes(me.id)) banner(`어시스트 · ${nameOf(e.v)}`, 'a');
      if (e.k === me.id && e.v !== me.id) sfx.kill();
      if (e.v === me.id) { me.alive = false; me.hp = 0; game.respawnAt = performance.now() + (e.rs || game.respawn) * 1000; showDeath(e); }
      else remoteDied(e.v);
      break;
    }
    case 'shove':
      if (e.id === me.id) { sfx.hurt(); flinch(0.06); }
      else { const r = remotes.get(e.id); if (r) { const a = otherAt(r.pos); sfx.land(a.k / (1 + a.dist / 10), a.pan); playFx('skill_shove_hit', _v.copy(r.pos).setY(r.pos.y + 1.2)); } }
      break;
    case 'bleed': if (e.id === me.id) banner('출혈!', 'e'); break;
    case 'dom': game.dom = { pts: e.pts }; game.teamScores = e.sc; break;
    case 'cap': {
      const z = game.zones[e.z], ours = e.team === me.team;
      banner(`${z ? z.id : ''} 거점 ${ours ? '점령!' : '을 빼앗겼다'}`, ours ? 'a' : 'e');
      feedNote(`<span class="${ours ? 'a' : 'e'}">${ours ? '아군' : '적'}이 ${z ? esc(z.name || z.id) : '거점'} 을 점령</span>`);
      if (ours) sfx.kill();
      break;
    }
    case 'contest': { const z = game.zones[e.z]; if (z && Math.hypot(me.pos.x - z.x, me.pos.z - z.z) < z.r + 12) banner(`${z.id} 거점 경합 중`, 'c'); break; }
    case 'ot': game.overtime = true; banner('연장전 — 점수가 갈리는 순간 끝납니다', 'c'); break;
    case 'snd': onSound(e); break;
    case 'ku': case 'kuh': case 'wtrip': case 'aenter': case 'aexit': case 'wslow': case 'wfx': case 'wcut': case 'kdash': onKunaiEvent(e); break; // 듀얼 쿠나이 (kunai.js)
  }
}

// 입력을 0.033초마다 서버로 (1/60초 입력 2개쯤)
let sendAcc = 0;
export function sendInputs(dt) {
  sendAcc += dt;
  if (!game.joined || sendAcc < 1 / 30) return;
  sendAcc = 0;
  const m = takeCmds();
  if (m) net.send({ t: 'cmd', ...m });
}
