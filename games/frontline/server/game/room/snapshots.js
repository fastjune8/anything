// 방(Room)의 일부 — 보내기: 위치 스냅샷(30Hz)·내 상태·사건 묶음. room.js 가 Room 에 합친다 (this = 방)
import { hSpeed, snapshotVelocity, ROPE_MOTIONS } from '../../../shared/sim/movement.js';
import { PF } from '../../../shared/sim/config.js';
import { crouchOf } from '../lagcomp.js';
import { bracing } from '../../../shared/sim/firemodes.js';
import { snapshot, diff } from '../../../shared/delta.js';
import { r3, r2 } from './common.js';

export const snapshotsMethods = {
  // ───── 스냅샷 (30Hz) ─────
  flagsOf(P) {
    const ps = P.ps, st = ps.st;
    return ((ps.adsT > 0.5 ? PF.ads : 0) | (ps.sprinting && hSpeed(ps) > 1 ? PF.sprint : 0) | (!ps.ground && !ps.vault ? PF.air : 0) | (ps.slide > 0 ? PF.slide : 0)
      | (ps.crouch && ps.slide <= 0 ? PF.crouch : 0) | (ps.stun > 0 ? PF.stun : 0) | (st.stealth > 0 ? PF.stealth : 0) | (st.protect > 0 ? PF.protect : 0)
      | (st.invuln > 0 ? PF.invuln : 0) | (ps.w[ps.cur].rl > 0 ? PF.reload : 0) | (ps.mo && ROPE_MOTIONS.has(ps.mo.k) ? PF.grapple : 0)
      | (ps.mo && !ROPE_MOTIONS.has(ps.mo.k) ? PF.dash : 0) | (st.intro > 0 ? PF.intro : 0) | (st.dr > 0 ? PF.dr : 0) | (st.phase > 0 ? PF.phase : 0) | (bracing(ps, P.lo) ? PF.brace : 0));
  },
  sendSnapshots() {
    const rows = [];
    for (const P of this.players.values()) {
      if (!P.alive) continue;
      const ps = P.ps, v = snapshotVelocity(ps);
      rows.push([P.id, r3(ps.x), r3(ps.y), r3(ps.z), r3(ps.yaw), r3(ps.pitch), this.flagsOf(P), P.lo[ps.cur].wi, Math.ceil(P.hp), r3(crouchOf(ps)), r2(v.vx), r2(v.vy), r2(v.vz)]);
    }
    // 행은 한 번만 문자열로 만들고, 받는 사람마다 자기 행만 빼고 이어 붙인다 (사람 수의 제곱으로 늘던 JSON 변환을 없앤다)
    const strs = rows.map(r => JSON.stringify(r)), head = `{"t":"snap","n":${this.tickN},"p":[`;
    for (const P of this.players.values()) {
      if (P.bot) continue;
      let body = '';
      for (let i = 0; i < rows.length; i++) if (rows[i][0] !== P.id) body += (body ? ',' : '') + strs[i];
      this.sendRaw(P, head + body + ']}', true);
      if (P.meDirty) { P.meDirty = false; this.send(P, { t: 'me', q: P.doneSeq, k: P.tpn, n: this.tickN, hp: Math.ceil(P.hp), alive: P.alive, ...this.stateOf(P) }); }
    }
  },
  // 내 상태: 바뀐 것만 (shared/delta.js). 그 방식을 모르는 예전 화면(hello 에 d 가 없음)에는 전체
  stateOf(P) {
    if (!P.sess?.delta) return { ps: P.ps };
    const next = snapshot(P.ps), prev = P.sentPs;
    P.sentPs = next;
    return prev ? { d: diff(prev, next) || {} } : { ps: next };
  },
  flush() {
    for (const P of this.players.values()) {
      if (P.bot || !P.out.length) continue;
      this.send(P, { t: 'ev', n: this.tickN, l: P.out });
      P.out = [];
    }
  },
};
