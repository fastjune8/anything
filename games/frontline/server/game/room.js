// 경기 방 하나. 60Hz 고정 시뮬레이션 (서버 권한):
//   사람: 브라우저가 1/60초 입력(cmd)을 보내면 도착하는 대로 shared/sim/player.js 로 계산 (실제 흐른 시간만큼만 받는다 — 속도 핵 방지)
//   봇: 매 tick server/bots/brain.js 가 같은 형식의 cmd 를 만든다 → 사람과 똑같은 이동·무기·스킬 규칙
//   사격: 시뮬레이션이 낸 사격 사건을 서버가 히트스캔으로 판정한다. 다른 사람은 쏜 사람이 보던 순간(vt)으로 되감는다 (lagcomp.js)
//   피해 → 처치 → 자동 부활 (모드별 대기), 부활 보호, 점수·승패 (modes/), 결과 화면 → 개인별 재매치/로비
//   파일 나누기: 이 파일 = 방의 수명·입장/퇴장·메시지. room/ = 경기 진행(match) · 입력(input) · 사격/피해(combat) · 쿠나이(kunai) · 스폰(spawn) · 봇(bots) · 전송(snapshots)
import { consoleDefs } from '../../shared/maps/consoles.js';
import { MODES } from '../../shared/modes.js';
import { getMap, MAP_IDS } from '../../shared/maps/index.js';
import { poolOf, pickMap } from '../../shared/maps/rotation.js';
import { packOutfit } from '../../shared/cosmetics.js';
import { makeLoadout, loadoutWire, newPlayerSim } from '../../shared/sim/player.js';
import { TICK_HZ, DT, HEALTH } from '../../shared/sim/config.js';
import { navFor } from '../bots/nav.js';
import { createRules } from './modes/index.js';
import { allowChat } from '../chat.js';
import { perf } from '../perf.js';
import { FORCE_MAP, goalFor, matchMsFor, respawnFor, APP_ENV, lanAddresses, PORT } from '../config.js';
import { BURST, KU_IDLE } from './room/common.js';
import { matchMethods } from './room/match.js';
import { botsMethods } from './room/bots.js';
import { spawnMethods } from './room/spawn.js';
import { inputMethods } from './room/input.js';
import { combatMethods } from './room/combat.js';
import { kunaiMethods } from './room/kunai.js';
import { snapshotsMethods } from './room/snapshots.js';

const SNAP_BACKLOG = 128 * 1024;

export class Room {
  constructor({ number, mode, custom = null, hub }) {
    this.number = number; this.mode = mode; this.custom = custom; this.hub = hub;
    this.cfg = MODES[mode];
    // 맵: 커스텀 방이 맵을 직접 골랐으면 그 맵 고정, 아니면 맵 풀에서 경기마다 무작위 (shared/maps/rotation.js)
    this.pool = FORCE_MAP && MAP_IDS.includes(FORCE_MAP) ? [FORCE_MAP] : poolOf(this.cfg, MAP_IDS);
    this.rotates = !(custom && custom.map) && this.pool.length > 1;
    this.setMap((custom && custom.map) || pickMap(this.pool));
    this.goal = goalFor(this.cfg);
    this.matchMs = custom ? custom.matchMs : matchMsFor(this.cfg);
    this.maxPlayers = custom ? custom.max : this.cfg.max;
    this.respawnS = respawnFor(this.cfg);
    this.players = new Map();
    this.rules = createRules(this);
    this.tickN = 0; this.time = 0;
    this.spawnUse = new Map();
    this.startMatch(true);
    this.lastHr = process.hrtime.bigint(); this.acc = 0;
    this.timer = setInterval(() => this.pump(), 4);
  }

  // 깨지는 창문은 충돌체를 빼야 해서 방마다 충돌 목록의 사본을 쓴다 (경기가 새로 시작되면 되돌린다)
  setMap(id) {
    this.mapId = id; const base = getMap(id);
    this.baseColliders = base.layout.colliders;
    this.map = { ...base, layout: { ...base.layout, colliders: [...this.baseColliders] } };
    this.nav = navFor(id); this.consoleDefs = consoleDefs(this.map.layout); this.brokenConsoles = new Set(); this.brokenWindows = new Set();
  }

  // ───── 시간: 4ms 마다 깨어나 밀린 tick 을 돌린다 (setInterval 의 들쭉날쭉함과 상관없이 1초에 60번) ─────
  pump() {
    const now = process.hrtime.bigint();
    this.acc += Number(now - this.lastHr) / 1e9; this.lastHr = now;
    let n = 0;
    while (this.acc >= DT && n < 5) {
      this.acc -= DT; n++;
      try { this.tick(); this.errors = 0; }
      catch (e) { // 한 방의 오류가 서버 전체를 끄지 않게 한다. 1초(60번) 연속 실패하면 그 방만 닫는다
        if (!this.errors) console.error(`[방 ${this.number} 오류]`, e);
        this.errors = (this.errors || 0) + 1;
        if (this.errors >= TICK_HZ) { this.abort(); return; }
      }
    }
    if (this.acc > DT * 5) this.acc = 0; // 너무 밀리면 버린다 (서버가 잠깐 멈췄을 때)
  }

  abort() {
    console.error(`[방 ${this.number}] 오류가 계속되어 닫습니다`);
    const humans = this.humans();
    this.destroy();
    for (const P of humans) { const s = P.sess; this.players.delete(P.id); s.room = null; s.player = null; this.hub.toLobby(s); }
  }

  humans() { return [...this.players.values()].filter(p => !p.bot); }
  bots() { return [...this.players.values()].filter(p => p.bot); }
  isEnemy(a, b) { return a !== b && (!this.cfg.teams || a.team !== b.team); }
  teamCount(t) { let n = 0; for (const p of this.players.values()) if (p.team === t) n++; return n; }
  teamHumans(t) { let n = 0; for (const p of this.players.values()) if (!p.bot && p.team === t) n++; return n; }
  canFit(size) {
    if (this.state !== 'playing' && this.state !== 'results') return false;
    if (this.humans().length + size > this.maxPlayers) return false;
    if (!this.cfg.teams) return true;
    const half = Math.ceil(this.maxPlayers / 2);
    return this.teamHumans(0) + size <= half || this.teamHumans(1) + size <= half;
  }
  summary() {
    const c = this.custom;
    return { code: c.code, name: c.name, mode: this.mode, map: this.mapId, humans: this.humans().length, max: c.max, state: this.state, minutes: c.minutes, bots: c.bots, locked: !!c.pass };
  }
  info(P) { return { id: P.id, name: P.name, bot: !!P.bot, ...(P.bot ? {} : { acc: P.accId }), team: P.team, k: P.kills, d: P.deaths, a: P.assists, alive: P.alive, hp: Math.ceil(P.hp), lo: loadoutWire(P.lo), ck: packOutfit(P.outfit), gs: P.skins || {}, lvl: P.level || 0 }; }
  freeId() { for (let i = 0; i < 32; i++) if (!this.players.has(i)) return i; return -1; }

  // ───── 보내기 ─────
  send(P, m) { const ws = P.sess && P.sess.ws; if (ws && ws.readyState === 1) {
    if (m.t === 'snap' && ws.bufferedAmount > SNAP_BACKLOG) return; // 못 받고 밀린 연결에는 위치를 더 쌓지 않는다 (곧 새 것이 간다)
    const s = JSON.stringify(m); perf.out(s.length); ws.send(s); } }
  // 이미 문자열인 메시지 (snap: 못 받고 밀린 연결에는 쌓지 않는다)
  sendRaw(P, s, isSnap = false) { const ws = P.sess && P.sess.ws; if (!ws || ws.readyState !== 1) return; if (isSnap && ws.bufferedAmount > SNAP_BACKLOG) return; perf.out(s.length); ws.send(s); }
  broadcast(m) { const s = JSON.stringify(m); for (const P of this.players.values()) { const ws = P.sess && P.sess.ws; if (ws && ws.readyState === 1) { perf.out(s.length); ws.send(s); } } }
  // 사건: tick 끝에 한 묶음으로 (filter(P) 가 true 인 사람에게만)
  emit(e, filter = null) { for (const P of this.players.values()) if (!P.bot && (!filter || filter(P))) P.out.push(e); }

  // ───── 입장 / 퇴장 ─────
  newPlayer(id, name, team, lo, outfit) {
    const P = {
      id, name, team, lo, outfit, bot: null, sess: null, hp: HEALTH.max, alive: false, kills: 0, deaths: 0, assists: 0, caps: 0,
      respawnAt: 0, lastHurt: -99, contrib: new Map(), hitBy: null, hist: [], out: [], meDirty: true, rematch: null,
      budget: BURST, budgetAt: Date.now(), lastSeq: -1, doneSeq: -1, inq: [], starve: 0, tpn: 0, bleed: null, burn: null, bleedHits: new Map(), slashHit: null, stepAcc: 0, sndKey: 0,
      m: { weapons: {} }, joinedAt: this.time, killedBy: null,
    };
    P.ps = newPlayerSim(id, lo, 0, -500, 0, 0); P.ps.alive = false;
    return P;
  }
  pickTeamFor(size) {
    if (!this.cfg.teams) return -1;
    const half = Math.ceil(this.maxPlayers / 2), h0 = this.teamHumans(0), h1 = this.teamHumans(1);
    if (h0 + size > half) return 1;
    if (h1 + size > half) return 0;
    return h0 <= h1 ? 0 : 1;
  }
  // 파티(또는 혼자)를 한 팀으로 넣는다
  joinGroup(group, prefer = -1) {
    const roomFor = t => this.cfg.teams && t >= 0 && this.teamHumans(t) + group.length <= Math.ceil(this.maxPlayers / 2);
    const team = roomFor(prefer) ? prefer : this.pickTeamFor(group.length);
    for (const s of group) {
      while (this.players.size >= this.maxPlayers && this.bots().length) this.removeBot(team);
      const id = this.freeId();
      if (id < 0) { this.hub.toLobby(s); continue; }
      const P = this.newPlayer(id, s.acc.name, team, makeLoadout(s.loadout), s.outfit);
      P.sess = s; P.level = s.acc.level; P.accId = s.id; P.skins = s.skins;
      s.room = this; s.player = P;
      this.players.set(id, P);
      this.welcome(P);
      for (const Q of this.players.values()) if (Q !== P && Q.kuSig && Q.kuSig !== KU_IDLE) P.out.push(this.kuEvent(Q)); // 지금 박혀 있는 쿠나이·와이어
      this.emit({ e: 'pj', p: this.info(P) }, Q => Q !== P);
      if (this.state === 'playing') this.spawn(P);
      console.log(`[+] ${P.name} → 방 ${this.number} (${this.mode}${this.custom ? ' 커스텀 ' + this.custom.code : ''}) 팀 ${team}, 사람 ${this.humans().length}명`);
    }
    this.balanceBots();
  }
  welcome(P) {
    this.send(P, {
      t: 'welcome', id: P.id, mode: this.mode, map: this.mapId, team: P.team, n: this.tickN, state: this.state,
      left: Math.max(0, this.endsAt - this.time) * 1000, ot: this.overtime ? 1 : 0, goal: this.goal, sc: this.scores, respawn: this.respawnS,
      room: this.custom ? { code: this.custom.code, name: this.custom.name, locked: !!this.custom.pass, host: this.custom.host } : null,
      players: [...this.players.values()].map(Q => this.info(Q)), lo: loadoutWire(P.lo), ...this.rules.snapshot(),
      brokenConsoles:[...this.brokenConsoles],
      brokenWindows:[...this.brokenWindows],
      lan: APP_ENV !== 'prod' ? lanAddresses() : [], port: PORT,
    });
  }
  leave(s) {
    const P = s.player;
    if (!P || this.players.get(P.id) !== P) return;
    this.players.delete(P.id);
    this.emit({ e: 'pl', id: P.id });
    s.room = null; s.player = null;
    console.log(`[-] ${P.name} 방 ${this.number} 에서 나감`);
    if (!this.humans().length) { this.destroy(); return; }
    this.balanceBots();
  }
  destroy() { clearInterval(this.timer); this.hub.removeRoom(this); }

  // 방이 맡는 메시지. 반환: 처리했나
  handle(s, m) {
    const P = s.player;
    if (!P) return false;
    switch (m.t) {
      case 'cmd': this.onCmds(P, m); return true;
      case 'leave': this.leave(s); this.hub.toLobby(s); return true;
      case 'rematch': if (this.state === 'results' || this.state === 'victory') { P.rematch = !!m.v; this.emit({ e: 'rm', id: P.id, v: P.rematch }); } return true;
      case 'tp': // 개발·테스트용 순간이동 (라이브에서는 무시)
        if (APP_ENV !== 'prod' && Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite)) {
          const ps = P.ps; ps.x = m.p[0]; ps.y = m.p[1]; ps.z = m.p[2]; ps.vx = ps.vy = ps.vz = 0; ps.vault = null; ps.mo = null; ps.ground = true;
          if (Number.isFinite(m.y)) ps.yaw = m.y;
          P.tpn++; P.meDirty = true;
        }
        return true;
      case 'hp': if (APP_ENV !== 'prod' && Number.isFinite(m.v)) { P.hp = Math.max(1, Math.min(HEALTH.max, m.v)); P.meDirty = true; } return true;
      default: return false;
    }
  }
  chat(s, text) {
    const P = s.player;
    if (!P || !allowChat(P, Date.now())) return;
    this.broadcast({ t: 'chat', ch: 'room', from: s.id, id: P.id, name: P.name, text, team: P.team });
  }
}

Object.assign(Room.prototype, matchMethods, botsMethods, spawnMethods, inputMethods, combatMethods, kunaiMethods, snapshotsMethods);
