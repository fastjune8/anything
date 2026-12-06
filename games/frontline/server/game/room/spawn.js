// 방(Room)의 일부 — 스폰 (기획 5.5). room.js 가 Room 에 합친다 (this = 방)
import { respawnSim } from '../../../shared/sim/player.js';
import { eyeY } from '../../../shared/sim/movement.js';
import { pickDynamic, pickTeam } from '../../../shared/sim/spawn.js';
import { rayWorld } from '../../../shared/collision.js';
import { HEALTH } from '../../../shared/sim/config.js';
import { r3 } from './common.js';

export const spawnMethods = {
  // ───── 스폰 (기획 5.5) ─────
  pickSpawn(P) {
    const sp = this.map.spawns;
    const last = P.lastSpawn || null;
    if (this.cfg.spawn === 'team' && sp.team && P.team >= 0) return pickTeam(sp.team[P.team], { last, used: this.spawnUse });
    const cs = this.map.layout.colliders;
    const enemies = [], allies = [];
    for (const Q of this.players.values()) if (Q !== P && Q.alive) (this.isEnemy(P, Q) ? enemies : allies).push({ x: Q.ps.x, z: Q.ps.z, y: eyeY(Q.ps) });
    const sees = (e, x, z) => {
      const o = { x: e.x, y: e.y, z: e.z }, dx = x - e.x, dy = 1.5 - e.y, dz = z - e.z, l = Math.hypot(dx, dy, dz);
      return rayWorld(o, { x: dx / l, y: dy / l, z: dz / l }, cs, l).t >= l - 0.1;
    };
    const objective = this.rules.objectiveFor(P);
    const list = sp.team && this.cfg.teams && P.team >= 0 ? [...sp.ffa, ...sp.team[P.team]] : sp.ffa;
    return pickDynamic(list, { enemies, allies: this.cfg.teams ? allies : [], objective, used: this.spawnUse, last, sees });
  },
  spawn(P) {
    const s = this.pickSpawn(P);
    P.lastSpawn = s;
    this.spawnUse.set(s, (this.spawnUse.get(s) || 0) + 1);
    const yaw = Math.atan2(s[0], s[1]); // 맵 가운데를 본다
    respawnSim(P.ps, P.lo, s[0], 0, s[1], yaw);
    P.hp = HEALTH.max; P.alive = true; P.lastHurt = -99; P.contrib.clear(); P.hitBy = null; P.bleed = null; P.burn = null; P.killedBy = null;
    P.sndKey = (Math.random() * 1e9) | 0; P.meDirty = true; P.hist = [];
    if (P.bot) P.bot.reset();
    this.emit({ e: 'spawn', id: P.id, p: [s[0], 0, s[1]], y: r3(yaw) });
  },
};
