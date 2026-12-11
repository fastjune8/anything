// 서버 통신: 연결 하나로 로비와 경기를 모두 (docs/PROTOCOL.md). 페이지를 열면 바로 접속해 손님 계정으로 로그인한다.
import { gachaResult } from './lobbygacha.js';
import { skinName } from '/shared/shop.js';
import { bannerName } from '/shared/banners.js';
import { TIERS, rewardName, rewardSummary } from '/shared/pass.js';
import { me, inp, game, roster, net, lobby, takeMe } from './state.js';
import { fromServer, setServerGunSkins } from './loadout.js';
import { makeLoadout } from '/shared/sim/player.js';
import { addChatLine, clearChat, closeChat } from './chat.js';
import { clearCombatFx } from './combatLifecycle.js';
import { clearKunai } from './kunai.js';
import { feedNote, rosterSet, showEnd, setHudOn } from './hud.js';
import { addRemote, clearRemotes, onSnapshot } from './remotes.js';
import { clearSounds } from './minimap.js';
import { loadMap, canvas } from './scene.js';
import { grabPointer } from './input.js';
import { clock } from './clock.js';
import { apply as applyDelta } from '/shared/delta.js';
import { diag } from './netdiag.js';
import { checkSim, installDiagUi } from './diagnostics.js';
import { takeCmds, reconcile, resetSession, bindSend } from './predict.js';
import { lobbyUpdate, lobbyNote, showLobby } from './lobby.js';
import { $, NOLOCK, setMode, esc } from './util.js';
import { onAuth, accountChanged } from './menu/account.js';
import { moveOnHi, onMove } from './menu/move.js';
import { isMuted } from './menu/players.js';
import { setDisplay } from './dom.js';
import { track } from './analytics.js';
import { showAd, closeAd } from './lobbystore.js';
import { openCheckout } from './paddle.js';
import { warmAssets } from './mapassets.js';
import { joinInvite, onInviteLink, onFollow } from './lobby/invite.js';
let warmed = false;
import { setText, startMatchState } from './net/match.js';
import { onEvent } from './net/events.js';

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
  clearRemotes(); roster.clear(); clearSounds(); clearCombatFx(); clearKunai();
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
      checkSim(m.sim); installDiagUi(); // 서버 메모리의 규칙 값과 이 화면의 값이 같은지 (다르면 콘솔·?diag 에 알린다)
      localStorage.setItem('fd_token', m.token);
      takeMe(m.me); lobby.passUntil = Date.now() + m.me.pass.endsIn; me.name = m.me.name; fromServer(m.loadout, m.skins); net.send({ t: 'shop' });
      lobby.auth = m.auth; lobbyUpdate('me'); lobbyNote(''); accountChanged(); moveOnHi(); joinInvite();
      if (!entered) { entered = true; track('lobby_entered', { load_seconds: Math.round(performance.now() / 1000) }); } // 다시 접속은 세지 않는다
      break;
    case 'store': lobby.store = m; lobbyUpdate('shop'); break;
    case 'ad': showAd(m); break;
    case 'checkout': openCheckout(m); break;
    case 'adreward': track('ad_rewarded', { kind: m.kind, test: lobby.store?.mode === 'test' }); lobbyNote(m.kind === 'coins' ? `광고 보상 ◆ ${m.amount} 을 받았습니다` : `${skinName(m.skin)} 스킨을 ${m.hours}시간 쓸 수 있습니다`); break;
    case 'profile': if (!warmed) { warmed = true; setTimeout(() => warmAssets(), 1500); } takeMe(m.me); if (m.me.pass) lobby.passUntil = Date.now() + m.me.pass.endsIn; me.name = m.me.name; lobbyUpdate('me'); accountChanged(); break;
    case 'friends': lobby.friends = m.list; lobby.inc = m.inc; lobbyUpdate('friends'); break;
    case 'party': lobby.party = m.party; lobbyUpdate('party'); break;
    case 'pinv': lobby.invites = [...lobby.invites.filter(i => i.party !== m.party), m]; lobbyUpdate('party'); break;
    case 'note': lobbyNote(m.text); if (game.joined) feedNote(`<span class="w">${esc(m.text)}</span>`); break;
    case 'auth': if (String(m.op).startsWith('move')) onMove(m); else onAuth(m); break;
    case 'banned': bannedText = `이용이 정지된 계정입니다 (${new Date(m.until).toLocaleString('ko-KR')} 까지) · 사유: ${m.reason}`; lobbyNote(bannedText); break;
    case 'queue': lobbyNote('매치를 찾는 중…'); break;
    case 'rooms': lobby.rooms = m.list; lobbyUpdate('rooms'); break;
    case 'mails': lobby.mails = m.list; lobbyUpdate('mail'); break;
    case 'ilink': onInviteLink(m.code); break;
    case 'ifollow': onFollow(m.name); break;
    case 'denied': lobbyNote(DENIED[m.reason] || '들어갈 수 없습니다.'); break;
    case 'lo': if (m.skins) setServerGunSkins(m.skins); break;
    case 'shop': lobby.shop = { ...m, until: Date.now() + m.endsIn }; lobbyUpdate('shop'); break;
    case 'claimed': lobbyNote(`${rewardName(TIERS[m.level - 1][m.track])} 보상을 받았습니다`); break;
    case 'claimedall': lobbyNote(`보상 ${m.list.length}개를 받았습니다 · ${rewardSummary(m.list)}`); break;
    case 'bannerbought': lobbyUpdate('shop'); lobbyNote(`${bannerName(m.id)} 배너를 사서 달았습니다`); break;
    case 'gachares': gachaResult(m.list); lobbyUpdate('shop'); break;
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
      clearRemotes(); roster.clear(); clearChat(); clearSounds(); clearCombatFx(); clearKunai();
      startMatchState(m);
      for (const p of m.players) { rosterSet(p); if (p.id !== m.id) addRemote(p); }
      rosterSet({ id: m.id, acc: lobby.me?.id, name: me.name, team: me.team });
      setText('roomtag', game.room ? `커스텀 방 · ${game.room.name} · 코드 ${game.room.code}${game.room.locked ? ' 🔒' : ''}` : '');
      setDisplay($('menu'), false); setHudOn(true);
      if (!NOLOCK) grabPointer().then(ok => { if (!ok && game.joined && document.pointerLockElement !== canvas) setDisplay($('pause'), true, 'flex'); }); // 마우스를 바로 잡으면 일시정지 창 없이 시작, 거절되면 클릭 안내로
      if (m.state !== 'playing') { me.alive = false; }
      track('match_joined', { mode: m.mode, map: m.map, custom: !!m.room });
      break;
    }
    case 'start':
      clearCombatFx();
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
      clearCombatFx();
      if (m.sc) game.teamScores = m.sc; // 마지막 점수 사건(dom)은 0.2초 모아 보내서 이긴 순간의 100점이 화면에 안 올 수 있다 → 끝 메시지의 최종 점수로 맞춘다
      game.matchState = 'victory'; showEnd(m); if (m.me && m.me.profile) takeMe(m.me.profile);
      track('match_completed', { mode: game.mode, result: m.me?.result, match_seconds: m.dur });
      break;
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
