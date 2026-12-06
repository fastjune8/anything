// 방(Room)의 일부 — 입력: 받은 cmd 를 큐에 넣고 시뮬레이션에 돌린다, 그때 나는 소음. room.js 가 Room 에 합친다 (this = 방)
import { stepPlayer, decodeCmd } from '../../../shared/sim/player.js';
import { NOISE, quantBearing } from '../../../shared/sim/noise.js';
import { TICK_HZ, DT } from '../../../shared/sim/config.js';
import { clampVt } from '../lagcomp.js';
import { launch, throwKnife } from '../projectiles.js';
import { kunaiSlot } from '../../../shared/sim/kunai.js';
import { INPUT_QUEUE } from '../../config.js';
import { BURST, r3, r2 } from './common.js';
import { noteAim } from '../cheatwatch.js';

const MAX_PER_MSG = 120;
// 입력 큐: 한 tick 에 1개, 쌓인 게 CATCHUP_AT 를 넘으면 2개씩 따라잡는다 (남에게는 최대 2배속으로 보일 뿐 순간이동하지 않는다). MAX_QUEUE 를 넘으면 오래된 것부터 버린다 (0.6초)
const CATCHUP_AT = 3, MAX_QUEUE = 36;

export const inputMethods = {
  // ───── 입력 ─────
  refill(P) { const now = Date.now(); P.budget = Math.min(BURST, P.budget + ((now - P.budgetAt) / 1000) * TICK_HZ); P.budgetAt = now; },
  onCmds(P, m) {
    if (!Array.isArray(m.c) || !Number.isInteger(m.s)) return;
    if (!INPUT_QUEUE) return this.onCmdsDirect(P, m);
    const list = m.c.slice(0, MAX_PER_MSG);
    for (let k = 0; k < list.length; k++) {
      const seq = m.s + k;
      if (seq <= P.lastSeq || !Array.isArray(list[k])) continue;
      P.lastSeq = seq;
      P.inq.push({ seq, cmd: decodeCmd(list[k]), at: this.tickN });
    }
    while (P.inq.length > MAX_QUEUE) P.doneSeq = P.inq.shift().seq; // 너무 많이 밀렸다: 오래된 것은 버린다 (브라우저는 서버 상태로 맞춘다)
  },
  // 예전 방식 (INPUT_QUEUE=off): 도착하는 대로 바로 처리 — 입력이 몰려 오면 그 자리에서 전부 계산한다
  onCmdsDirect(P, m) {
    this.refill(P);
    const list = m.c.slice(0, MAX_PER_MSG);
    for (let k = 0; k < list.length; k++) {
      const seq = m.s + k;
      if (seq <= P.lastSeq || !Array.isArray(list[k])) continue;
      P.lastSeq = seq; P.doneSeq = seq; P.meDirty = true;
      if (P.budget < 1) continue; // 시간보다 많이 보냄 → 버린다 (속도 핵)
      P.budget -= 1; P.starve = 0;
      this.runCmd(P, decodeCmd(list[k]));
    }
  },
  starveCheck(P) { // (INPUT_QUEUE=off) 예전 방식의 입력 끊김 처리
    if (!P.alive) return;
    P.starve = (P.starve || 0) + 1;
    if (P.starve <= 20) return;
    this.refill(P);
    if (P.budget < 1) return;
    P.budget -= 1; P.meDirty = true;
    this.runCmd(P, { fwd: 0, side: 0, btn: 0, yaw: P.ps.yaw, pitch: P.ps.pitch, slot: P.ps.cur, vt: this.tickN });
  },
  // 입력 큐에서 이번 tick 에 처리할 만큼 꺼내 계산한다 (속도 핵 방지: 실제 시간이 허락한 만큼만)
  consume(P) {
    this.refill(P);
    const L = P.inq.length;
    if (!L) { // 입력이 안 온다 (렉·창 내림): 0.33초 넘으면 서버가 빈 입력으로 시간을 진행한다 (부활 보호·넘어짐·낙하가 멈추지 않게)
      if (!P.alive || ++P.starve <= 20 || P.budget < 1) return;
      P.budget -= 1; P.meDirty = true;
      this.runCmd(P, { fwd: 0, side: 0, btn: 0, yaw: P.ps.yaw, pitch: P.ps.pitch, slot: P.ps.cur, vt: this.tickN });
      return;
    }
    P.starve = 0;
    for (let k = L > CATCHUP_AT ? 2 : 1; k > 0 && P.inq.length; k--) {
      const e = P.inq.shift();
      P.doneSeq = e.seq; P.meDirty = true;
      if (P.budget < 1) continue;
      P.budget -= 1;
      this.runCmd(P, e.cmd, e.at);
    }
  },
  runCmd(P, cmd, arrived = this.tickN) { // arrived = 입력이 도착한 tick (랙 보정의 기준)
    if (this.state !== 'playing') { P.ps.yaw = cmd.yaw; P.ps.pitch = cmd.pitch; return; }
    const reloadSlot = P.ps.cur, wasReloading = P.ps.w[reloadSlot].rl > 0;
    const wasStealth = P.ps.st.stealth > 0;
    noteAim(P, cmd, this.tickN);
    const ev = stepPlayer(P.ps, cmd, P.lo, this.map.layout.colliders, DT);
    if (!P.alive) return;
    const vt = P.bot ? this.tickN : clampVt(cmd.vt, arrived, this.tickN);
    if (ev.prepare) this.emit({ e: 'prep', id: P.id, w: ev.prepare.wi, t: ev.prepare.duration }, Q => Q !== P);
    if (ev.click) this.emit({ e: 'prep', id: P.id, w: P.lo[P.ps.cur].wi, t: 0 }, Q => Q !== P);
    for (const shot of ev.shots) this.resolveShot(P, shot, vt);
    if (ev.kuThrow) { const ks = kunaiSlot(P.lo); if (ks >= 0) this.wstat(P, P.lo[ks].w.id).shots += ev.kuThrow.length; this.noise(P, 'walk'); }
    if (ev.ku) this.kunaiHits(P, ev.ku, vt);
    if (wasReloading && (P.ps.cur !== reloadSlot || P.ps.w[reloadSlot].rl <= 0)) this.emit({ e: 'rc', id: P.id }, Q => Q !== P);
    if (ev.reload) { this.emit({ e: 'rl', id: P.id, w: P.lo[P.ps.cur].wi, t: r3(P.ps.w[P.ps.cur].rlT) }, Q => Q !== P); this.noise(P, 'reload'); }
    else if (ev.shell) this.emit({ e: 'rl', id: P.id, w: P.lo[P.ps.cur].wi, s: 1, t: r3(P.ps.w[P.ps.cur].rlT) }, Q => Q !== P); // 한 발씩 장전의 다음 단계 (동작·단계음 재시작)
    if (ev.skills) for (const s of ev.skills) {
      const ps = P.ps, mo = ps.mo;
      let dx = -Math.sin(ps.yaw) * Math.cos(ps.pitch), dy = Math.sin(ps.pitch), dz = -Math.cos(ps.yaw) * Math.cos(ps.pitch);
      if (mo && Number.isFinite(mo.vx)) { const len = Math.hypot(mo.vx, mo.vz) || 1; dx = mo.vx / len; dy = 0; dz = mo.vz / len; }
      else if (s.effect === 'backstep') { dx = Math.sin(ps.yaw); dy = 0; dz = Math.cos(ps.yaw); }
      this.emit({ e: 'sk', id: P.id, k: s.effect, skill: P.lo[s.slot].skill.id, p: [r2(ps.x), r2(ps.y + 1), r2(ps.z)], d: [r3(dx), r3(dy), r3(dz)], team: P.team, ...(s.on === undefined ? {} : { on: s.on ? 1 : 0 }) }, Q => Q !== P);
      this.noise(P, 'skill');
    }
    if (ev.slash) P.slashHit = { dmg: ev.slash.dmg, wi: P.lo[ev.slash.slot].wi, ids: new Set() };
    if (ev.grenade) launch(this, P, ev.grenade, P.lo[ev.grenade.slot].skill, P.lo[ev.grenade.slot].wi);
    if (ev.knife) throwKnife(this, P, ev.knife, P.lo[ev.knife.slot].skill, P.lo[ev.knife.slot].wi);
    if (ev.barrage) for (const wave of ev.barrage) this.barrageWave(P, wave, vt);
    if (ev.grapple) this.emit({ e: 'hook', id: P.id, p: [r2(ev.grapple.x), r2(ev.grapple.y), r2(ev.grapple.z)] }, Q => Q !== P);
    if (ev.swap) this.emit({ e: 'sw', id: P.id, w: P.lo[P.ps.cur].wi }, Q => Q !== P);
    if (wasStealth && P.ps.st.stealth <= 0) P.meDirty = true;
    // 발소리 등 소음 (기획 9.3)
    const mv = ev.move;
    if (mv) {
      if (mv.slideStart) this.noise(P, 'slide');
      if (mv.landed > 0.3) this.noise(P, 'land');
      if (mv.moved > 0 && !P.ps.crouch) {
        P.stepAcc += mv.moved;
        const every = P.ps.sprinting ? 2.4 : 2.0;
        if (P.stepAcc >= every) { P.stepAcc = 0; this.noise(P, P.ps.sprinting ? 'sprint' : 'walk'); }
      }
    }
  },

  // ───── 소리 탐지: 들을 수 있는 적에게 대략의 방향만 ─────
  noise(P, kind, at = null) {
    const r = NOISE[kind];
    if (!r) return;
    const x = at ? at.x : P.ps.x, z = at ? at.z : P.ps.z;
    for (const L of this.players.values()) {
      if (L.bot || !L.alive || !this.isEnemy(L, P)) continue;
      const dx = x - L.ps.x, dz = z - L.ps.z, d = Math.hypot(dx, dz);
      if (d > r || d < 1) continue;
      L.out.push({ e: 'snd', s: P.sndKey, k: kind, b: r3(quantBearing(dx, dz)), w: d < r * 0.35 ? 3 : d < r * 0.7 ? 2 : 1 });
    }
  },
};
