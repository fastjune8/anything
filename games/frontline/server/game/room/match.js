// 방(Room)의 일부 — 경기 진행: 시작·결과·재매치와 1/60초 tick (지속 효과·낙사·모드 규칙). room.js 가 Room 에 합친다 (this = 방)
import { pickMap } from '../../../shared/maps/rotation.js';
import { DT, SNAP_EVERY, HEALTH, KILL_Y, ENV_CREDIT } from '../../../shared/sim/config.js';
import { createRules } from '../modes/index.js';
import { record } from '../lagcomp.js';
import { tickProjectiles } from '../projectiles.js';
import { wireOn } from '../../../shared/sim/kunai.js';
import { perf } from '../../perf.js';
import { RESULTS_MS, VICTORY_MS, INPUT_QUEUE } from '../../config.js';
import { navFor } from '../../bots/nav.js';

export const matchMethods = {
  // ───── 경기 진행 ─────
  startMatch(first = false) {
    this.state = 'playing';
    this.matchStart = this.time;
    this.endsAt = this.time + this.matchMs / 1000;
    this.overtime = false; this.overtimeAt = 0;
    this.scores = [0, 0]; this.grenades = []; this.knives = [];
    if (!first && this.rotates) { this.setMap(pickMap(this.pool, this.mapId)); this.rules = createRules(this); } // 재매치: 다른 맵으로 (거점은 맵에서 오므로 규칙 객체도 새로)
    this.brokenConsoles.clear();
    this.brokenWindows.clear(); this.map.layout.colliders.splice(0, this.map.layout.colliders.length, ...this.baseColliders); this.nav = navFor(this.mapId);
    this.rules.reset();
    this.spawnUse.clear();
    for (const P of this.players.values()) { P.kills = P.deaths = P.assists = P.caps = 0; P.m = { weapons: {} }; P.rematch = null; P.joinedAt = this.time; P.inq = []; }
    if (!first) {
      this.broadcast({ t: 'start', brokenConsoles:[], brokenWindows:[], n: this.tickN, map: this.mapId, left: this.matchMs, goal: this.goal, sc: this.scores, players: [...this.players.values()].map(Q => this.info(Q)), ...this.rules.snapshot() });
      for (const P of this.players.values()) this.spawn(P);
    }
  },
  endMatch(res) {
    this.state = 'victory';
    this.resultAt = this.time + VICTORY_MS / 1000;
    this.restartAt = this.resultAt + RESULTS_MS / 1000;
    const dur = this.time - this.matchStart;
    const winTeam = this.cfg.teams ? res.winner : -1;
    const top = this.cfg.teams ? -1 : res.top ?? -1;
    const board = [...this.players.values()].map(P => ({ id: P.id, name: P.name, team: P.team, bot: !!P.bot, k: P.kills, d: P.deaths, a: P.assists, caps: P.caps, w: P.lo.map(l => l.w.id) }));
    for (const P of this.players.values()) {
      if (P.bot) continue;
      const result = this.cfg.teams ? (winTeam < 0 ? 'draw' : winTeam === P.team ? 'win' : 'loss') : (top < 0 ? 'draw' : top === P.id ? 'win' : 'loss');
      const acc = this.hub.account(P.sess);
      let xp = { xp: 0, ups: 0 };
      if (acc) xp = this.hub.record(P.sess, { sec: this.time - P.joinedAt, result, kills: P.kills, deaths: P.deaths, assists: P.assists, caps: P.caps, weapons: P.m.weapons, mode: this.mode, custom: !!this.custom });
      this.send(P, { t: 'end', wt: winTeam, top, sc: this.scores, dur: Math.round(dur), board, me: { result, ...xp, profile: acc ? this.hub.profileOf(P.sess) : null }, victory: VICTORY_MS, results: RESULTS_MS });
    }
  },
  finishResults() {
    // 결과 화면이 끝났다: 재매치를 고른 사람만 남는다 (고르지 않거나 로비를 고른 사람은 로비로)
    for (const P of this.humans()) if (P.rematch !== true) { const s = P.sess; this.players.delete(P.id); this.emit({ e: 'pl', id: P.id }); s.room = null; s.player = null; this.hub.toLobby(s); }
    if (!this.humans().length) { this.destroy(); return; }
    this.balanceBots();
    this.startMatch();
  },

  tick() {
    const t0 = performance.now();
    if (this.lastTickAt) perf.interval(t0 - this.lastTickAt);
    this.lastTickAt = t0;
    this.tick0();
    perf.tick(performance.now() - t0);
  },
  tick0() {
    this.tickN++; this.time += DT;
    if (this.state === 'victory' && this.time >= this.resultAt) this.state = 'results';
    if (this.state === 'results' && this.time >= this.restartAt) { this.finishResults(); if (!this.players.size) return; }
    if (this.state === 'playing') this.simulate();
    for (const P of this.players.values()) record(P, this.tickN);
    const b0 = performance.now();
    if (this.tickN % SNAP_EVERY === 0) this.sendSnapshots();
    this.flush();
    perf.bcast(performance.now() - b0);
  },
  simulate() {
    // 봇 생각 → cmd
    for (const P of this.players.values()) if (P.bot) this.runCmd(P, P.bot.think(DT));
    for (const P of this.players.values()) {
      if (P.bot) continue;
      if (INPUT_QUEUE) this.consume(P); else this.starveCheck(P);
    }
    if (this.state !== 'playing') return;
    tickProjectiles(this, DT);
    for (const P of this.players.values()) {
      if (!P.alive) {
        if (this.time >= P.respawnAt) this.spawn(P);
        continue;
      }
      const ps = P.ps;
      // 슬래시: 돌진하는 길의 적을 한 번씩 벤다
      if (P.slashHit && ps.mo && ps.mo.k === 'slash') {
        for (const V of this.players.values()) {
          if (!V.alive || !this.isEnemy(P, V) || P.slashHit.ids.has(V.id)) continue;
          if (Math.hypot(V.ps.x - ps.x, V.ps.z - ps.z) < 1.3 && Math.abs(V.ps.y - ps.y) < 1.4) { P.slashHit.ids.add(V.id); this.damage(P, V, P.slashHit.dmg, { wi: P.slashHit.wi, how: 'melee', part: 'body' }); }
        }
      } else P.slashHit = null;
      // 출혈 (지속 피해)
      if (P.bleed) {
        const b = P.bleed, A = this.players.get(b.by);
        b.t -= DT; b.acc += b.dps * DT;
        if (b.acc >= 1) { const d = Math.floor(b.acc); b.acc -= d; this.damage(A || null, P, d, { wi: b.wi, how: 'bleed', part: 'body' }); }
        if (b.t <= 0) P.bleed = null;
        if (!P.alive) continue;
      }
      // 화상 (지속 피해)
      if (P.burn) {
        const b = P.burn, A = this.players.get(b.by);
        b.t -= DT; b.acc += b.dps * DT;
        if (b.acc >= 3) { const d = Math.floor(b.acc); b.acc -= d; this.damage(A || null, P, d, { wi: b.wi, how: 'burn', part: 'body' }); }
        if (b.t <= 0) P.burn = null;
        if (!P.alive) continue;
      }
      // 쿠나이: 와이어 감지 · 기동 중 부딪힘 공격
      if (wireOn(ps)) this.wireTrips(P);
      if (ps.area || P.areaKey) this.areaTrips(P);
      if (ps.mo && ps.mo.k === 'kpull') this.kunaiDash(P);
      // 스텔스: 적과 3m 안이면 풀린다
      if (ps.st.stealth > 0) {
        const sk = P.lo.map(l => l.skill).find(s => s && s.effect === 'stealth');
        for (const V of this.players.values()) if (V.alive && this.isEnemy(P, V) && Math.hypot(V.ps.x - ps.x, V.ps.y - ps.y, V.ps.z - ps.z) < (sk ? sk.range : 3)) { ps.st.stealth = 0; P.meDirty = true; break; }
      }
      // 체력 자동 회복 (기획 4.1)
      if (P.hp < HEALTH.max && this.time - P.lastHurt >= HEALTH.regenDelay) { P.hp = Math.min(HEALTH.max, P.hp + HEALTH.regenRate * DT); P.meDirty = true; }
      // 낙사: 처치자 = 최근에 피해·밀어내기를 준 적
      if (ps.y < KILL_Y) {
        const A = P.hitBy && this.time - P.hitBy.t <= ENV_CREDIT ? this.players.get(P.hitBy.id) : null;
        P.hp = 0; this.kill(A || null, P, { wi: A ? A.lo[A.ps.cur].wi : -1, how: 'fall' });
      }
    }
    for (const P of this.players.values()) this.syncKunai(P);
    // 모드 규칙 / 승패
    const timeUp = this.time >= this.endsAt;
    const res = this.rules.tick(DT, timeUp, this.overtime && this.time - this.overtimeAt >= ((this.cfg.dom && this.cfg.dom.overtimeMax) || 180));
    if (res.overtime && !this.overtime) { this.overtime = true; this.overtimeAt = this.time; this.emit({ e: 'ot' }); }
    if (res.over) this.endMatch(res);
  },
};
