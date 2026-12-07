// 방(Room)의 일부 — 사격 판정과 피해·처치 (기획 6장). room.js 가 Room 에 합친다 (this = 방)
import { consoleAtHit } from '../../../shared/maps/consoles.js';
import { WEAPONS, calcDamage, isMelee } from '../../../shared/weapons.js';
import { applyImpulse, knockDown } from '../../../shared/sim/movement.js';
import { castRay, castMelee } from '../../../shared/sim/hitscan.js';
import { rayWorld } from '../../../shared/collision.js';
import { removeWindow } from '../../../shared/maps/windows.js';
import { createNav } from '../../bots/nav.js';
import { ASSIST_WINDOW } from '../../../shared/sim/config.js';
import { poseAt } from '../lagcomp.js';
import { r2 } from './common.js';
import { noteKill } from '../cheatwatch.js';
import { resetOnKill } from '../../../shared/sim/abilities.js';

const RAIL_KILL = 9999; // 레일건 피해: 체력보다 늘 크다 (부활 보호·위상 질주 무적은 그대로 막는다)
export const combatMethods = {
  // ───── 사격 판정 ─────
  targetsAt(P, vt) {
    const out = [];
    for (const Q of this.players.values()) {
      if (Q === P) continue;
      const pose = poseAt(Q, vt);
      if (!pose.alive || !Q.alive) continue;
      out.push({ id: Q.id, x: pose.x, y: pose.y, z: pose.z, crouch: pose.crouch });
    }
    return out;
  },
  resolveShot(P, shot, vt) {
    const w = WEAPONS[shot.wi], cs = this.map.layout.colliders;
    const targets = this.targetsAt(P, vt).filter(t => this.isEnemy(P, this.players.get(t.id)));
    const st = this.wstat(P, w.id); st.shots++;
    if (!(w.snd && w.snd.vol === 0)) this.noise(P, isMelee(w) ? 'walk' : 'fire');
    const byVictim = new Map(), ends = [];
    const wc = shot.base ? { ...w, ...shot.base } : w; // 슬러그·레일건: 무기와 다른 피해·거리 감쇠
    if (shot.cone) { this.flameCone(P, shot, targets); return; }
    if (shot.melee) {
      const f = { x: -Math.sin(P.ps.yaw) * Math.cos(P.ps.pitch), y: Math.sin(P.ps.pitch), z: -Math.cos(P.ps.yaw) * Math.cos(P.ps.pitch) };
      const h = castMelee(shot.o, P.ps.yaw, P.ps.pitch, shot.range, cs, targets);
      if (h?.windowId !== undefined && removeWindow(cs, h.windowId)) {
        this.brokenWindows.add(h.windowId);
        this.emit({ e: 'glass', id: h.windowId, p: [r2(h.end.x), r2(h.end.y), r2(h.end.z)], d: [f.x, f.y, f.z] });
        if (this.map.half && this.map.spawns) this.nav = createNav(this.map);
      } else if (h?.id !== undefined) byVictim.set(h.id, { dmg: w.dmg * shot.mul, head: false, dist: h.t });
      this.emit({ e: 'mel', id: P.id, cut: shot.meleeCut ?? 0 }, Q => Q !== P);
      this.cutWires(P, shot.o, { x: shot.o.x + f.x * shot.range, y: shot.o.y + f.y * shot.range, z: shot.o.z + f.z * shot.range });
    } else {
      for (const d of shot.dirs) {
        const r = castRay(shot.o, d, shot.range, cs, targets, shot.pierce, -1, shot.kind === 'rail');
        if(r.windowId!==undefined&&removeWindow(cs,r.windowId)) {
          this.brokenWindows.add(r.windowId);
          this.emit({e:'glass',id:r.windowId,p:[r2(r.end.x),r2(r.end.y),r2(r.end.z)],d:[d.x,d.y,d.z]});
          this.nav=createNav(this.map);
        }
        const consoleId=consoleAtHit(this.consoleDefs,r.end,r.n);
        if(consoleId>=0&&!this.brokenConsoles.has(consoleId)) {
          this.brokenConsoles.add(consoleId);
          this.emit({e:'console',id:consoleId,p:[r2(r.end.x),r2(r.end.y),r2(r.end.z)]});
        }
        ends.push([r2(r.end.x), r2(r.end.y), r2(r.end.z), r.n]);
        this.cutWires(P, shot.o, r.end);
        r.hits.forEach(h => {
          const dmg = shot.kind === 'rail' ? RAIL_KILL : calcDamage(wc, h.part, h.t, { headMul: shot.headMul }) * shot.mul; // 레일건: 맞으면 부위·거리와 상관없이 한 방
          const a = byVictim.get(h.id) || { dmg: 0, head: false, dist: h.t };
          a.dmg += dmg; if (h.part === 'head') a.head = true;
          byVictim.set(h.id, a);
        });
      }
      this.emit({ e: 'shot', id: P.id, w: shot.wi, o: [r2(shot.o.x), r2(shot.o.y), r2(shot.o.z)], l: ends, c: shot.charged ? 1 : 0, ...(shot.kind ? { k: shot.kind } : {}) }, Q => Q !== P);
    }
    for (const [id, a] of byVictim) {
      const V = this.players.get(id);
      if (!V || !V.alive) continue;
      st.hits++; if (a.head) st.heads++;
      const dealt = this.damage(P, V, a.dmg, { wi: shot.wi, how: shot.melee ? 'melee' : a.head ? 'head' : 'normal', part: a.head ? 'head' : 'body' });
      if (dealt <= 0) continue;
      if (shot.knock) { // 넉백 스킬: 맞은 적을 밀어내고 넘어뜨린다
        const dx = V.ps.x - P.ps.x, dz = V.ps.z - P.ps.z, l = Math.hypot(dx, dz) || 1;
        applyImpulse(V.ps, dx / l * shot.knock.force, 3, dz / l * shot.knock.force, 0.5);
        knockDown(V.ps, shot.knock.stun); V.meDirty = true; V.hitBy = { id: P.id, t: this.time };
        this.emit({ e: 'shove', id: V.id, by: P.id });
        shot.knock = null;
      }
      if (shot.bleed && V.alive) this.bleedHit(P, V, shot);
    }
  },
  // 소이탄: 총구 앞 부채꼴 안의 보이는 적에게 바로 피해 + 화상
  flameCone(P, shot, targets) {
    const c = shot.cone, a = shot.aim, cs = this.map.layout.colliders;
    this.emit({ e: 'shot', id: P.id, w: shot.wi, o: [r2(shot.o.x), r2(shot.o.y), r2(shot.o.z)], l: [], c: 0, k: 'flame', d: [r2(a.x), r2(a.y), r2(a.z)], r: c.range, a: c.angle }, Q => Q !== P);
    for (const t of targets) {
      const dx = t.x - shot.o.x, dy = t.y + 0.95 - 0.35 * t.crouch - shot.o.y, dz = t.z - shot.o.z, dist = Math.hypot(dx, dy, dz) || 1;
      if (dist > c.range) continue;
      const off = Math.acos(Math.max(-1, Math.min(1, (dx * a.x + dy * a.y + dz * a.z) / dist)));
      if (off > c.angle * Math.PI / 180 + Math.atan(0.4 / dist)) continue;
      if (rayWorld(shot.o, { x: dx / dist, y: dy / dist, z: dz / dist }, cs, dist).t < dist - 0.4) continue;
      const V = this.players.get(t.id);
      if (!V || !V.alive) continue;
      this.wstat(P, WEAPONS[shot.wi].id).hits++;
      const dealt = this.damage(P, V, c.dmg * (1 - 0.5 * dist / c.range), { wi: shot.wi, how: 'blast', part: 'body' });
      if (dealt > 0 && V.alive) { V.burn = { by: P.id, wi: shot.wi, t: c.burn, dps: c.dps, acc: 0 }; this.emit({ e: 'burn', id: V.id, by: P.id, team: P.team, t: c.burn }); }
    }
  },
  // 난사의 한 파동: 주위의 보이는 적마다 이번에 쓴 탄 수만큼의 피해
  barrageWave(P, wave, vt) {
    const sk = P.lo[wave.slot].skill, wi = P.lo[wave.slot].wi, cs = this.map.layout.colliders, ps = P.ps;
    const o = { x: ps.x, y: ps.y + ps.h * 0.65, z: ps.z }, st = this.wstat(P, WEAPONS[wi].id);
    st.shots += wave.n; this.noise(P, 'fire');
    this.emit({ e: 'brg', id: P.id, p: [r2(ps.x), r2(ps.y), r2(ps.z)], r: sk.radius, team: P.team, w: wi, last: wave.last ? 1 : 0 }, Q => Q !== P);
    for (const t of this.targetsAt(P, vt)) {
      const V = this.players.get(t.id);
      if (!V || !V.alive || !this.isEnemy(P, V)) continue;
      const dx = t.x - o.x, dy = t.y + 0.95 - 0.35 * t.crouch - o.y, dz = t.z - o.z, dist = Math.hypot(dx, dy, dz) || 1;
      if (dist > sk.radius || rayWorld(o, { x: dx / dist, y: dy / dist, z: dz / dist }, cs, dist).t < dist - 0.3) continue;
      st.hits++;
      this.damage(P, V, sk.dmg * wave.n, { wi, how: 'normal', part: 'body' });
    }
  },
  bleedHit(P, V, shot) {
    const b = shot.bleed, list = (P.bleedHits.get(V.id) || []).filter(t => this.time - t < b.wait);
    list.push(this.time);
    if (list.length >= b.hits) { V.bleed = { by: P.id, wi: shot.wi, t: b.dur, dps: b.dps, acc: 0 }; list.length = 0; this.emit({ e: 'bleed', id: V.id, by: P.id, team: P.team }); }
    P.bleedHits.set(V.id, list);
  },
  wstat(P, wid) { return P.m.weapons[wid] || (P.m.weapons[wid] = { kills: 0, deaths: 0, dmg: 0, shots: 0, hits: 0, heads: 0 }); },

  // ───── 피해 → 처치 (기획 6장) ─────
  // info = { wi, how: head|normal|melee|blast|bleed|burn|fall, part }. 반환: 실제로 준 피해
  damage(att, vic, amount, info) {
    if (this.state !== 'playing' || !vic.alive || amount <= 0) return 0;
    if (att && att !== vic && !this.isEnemy(att, vic)) return 0;
    const st = vic.ps.st;
    if (st.protect > 0 || st.invuln > 0) { if (att && !att.bot) att.out.push({ e: 'blk', id: vic.id }); return 0; } // 부활 보호·위상 질주 무적
    if (st.dr > 0) amount *= vic.ps.drMul;
    const dmg = Math.min(vic.hp, amount);
    vic.hp -= amount; vic.lastHurt = this.time; vic.meDirty = true;
    if (st.stealth > 0) st.stealth = 0;           // 스텔스: 피해를 받으면 풀린다
    if (att && att !== vic) {
      if (att.ps.st.stealth > 0) { att.ps.st.stealth = 0; att.meDirty = true; } // 피해를 주면 풀린다
      const c = vic.contrib.get(att.id) || { dmg: 0, t: 0 }; c.dmg += dmg; c.t = this.time; vic.contrib.set(att.id, c);
      vic.hitBy = { id: att.id, t: this.time };
      this.wstat(att, WEAPONS[info.wi] ? WEAPONS[info.wi].id : 'env').dmg += dmg;
    }
    this.emit({ e: 'dmg', to: vic.id, from: att ? att.id : -1, hp: Math.max(0, Math.ceil(vic.hp)), d: Math.round(dmg), h: info.how === 'head' ? 1 : 0, k: info.how });
    if (vic.hp <= 0.0001) this.kill(att, vic, info);
    return dmg;
  },
  kill(att, vic, info) {
    vic.alive = false; vic.ps.alive = false; vic.hp = 0; vic.deaths++;
    vic.respawnAt = this.time + this.respawnS; vic.meDirty = true; vic.bleed = null; vic.burn = null;
    const self = !att || att === vic;
    if (!self) { att.kills++; noteKill(att, this.tickN); if (att.alive && resetOnKill(att.ps, att.lo)) att.meDirty = true; }
    // 어시스트 (기획 6.2: 표시는 나중, 기록은 지금부터): 최근 피해를 준 다른 적
    const assists = [];
    for (const [id, c] of vic.contrib) if (id !== (att && att.id) && this.time - c.t <= ASSIST_WINDOW) { const A = this.players.get(id); if (A) { A.assists++; assists.push(id); } }
    const w = WEAPONS[info.wi];
    if (w) { if (!self) this.wstat(att, w.id).kills++; }
    for (const l of vic.lo) this.wstat(vic, l.w.id).deaths += l.wi === vic.lo[vic.ps.cur].wi ? 1 : 0;
    this.rules.onKill(self ? null : att, vic);
    vic.killedBy = { k: self ? -1 : att.id, w: info.wi, how: info.how };
    this.emit({ e: 'kill', k: self ? -1 : att.id, v: vic.id, w: info.wi ?? -1, how: info.how, as: assists, sc: this.scores, kd: [...this.players.values()].map(Q => [Q.id, Q.kills, Q.deaths, Q.assists]), rs: this.respawnS });
  },
};
