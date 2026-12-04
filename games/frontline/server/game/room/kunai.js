// 방(Room)의 일부 — 듀얼 쿠나이의 서버 판정: 명중·와이어·영역·기동 공격 (docs/weapons/DUAL_KUNAI.md). room.js 가 Room 에 합친다 (this = 방)
import { WEAPONS, calcDamage } from '../../../shared/weapons.js';
import { applyImpulse, knockDown } from '../../../shared/sim/movement.js';
import { castRay } from '../../../shared/sim/hitscan.js';
import { KUNAI, KS, kunaiSlot, segSegDist, wireOn, segEnds, areaValid, areaShape, inArea, THREAD } from '../../../shared/sim/kunai.js';
import { r2, KU_IDLE } from './common.js';

export const kunaiMethods = {
  // ───── 쿠나이 (기획: docs/weapons/DUAL_KUNAI.md, 공용 동작: shared/sim/kunai.js) ─────
  // 직접 명중: 이번 tick 의 비행 구간을 쏜 사람이 보던 순간(vt)으로 되감은 적에게 검사. 처치하면 그 쿠나이가 바로 손으로, 아니면 맞은 자리에서 회수
  kunaiHits(P, segs, vt) {
    const slot = kunaiSlot(P.lo);
    if (slot < 0) return;
    const wi = P.lo[slot].wi, w = WEAPONS[wi], cs = this.map.layout.colliders;
    const targets = this.targetsAt(P, vt).filter(t => this.isEnemy(P, this.players.get(t.id)));
    if (!targets.length) return;
    for (const g of segs) {
      const k = P.ps.ku[g.h];
      if (k.s !== KS.FLY && k.s !== KS.ANCHOR) continue; // 이번 tick 에 이미 다른 걸로 끝났다
      const r = castRay(g.o, g.d, g.len, cs, targets);
      if (!r.hits.length) continue;
      const h = r.hits[0], V = this.players.get(h.id);
      if (!V || !V.alive) continue;
      const head = h.part === 'head', st = this.wstat(P, w.id); st.hits++; if (head) st.heads++;
      this.damage(P, V, calcDamage(w, h.part, h.t), { wi, how: head ? 'head' : 'normal', part: head ? 'head' : 'body' });
      const at = { x: g.o.x + g.d.x * h.t, y: g.o.y + g.d.y * h.t, z: g.o.z + g.d.z * h.t };
      if (!V.alive) { k.s = KS.READY; k.t = 0; } // 처치: 바로 손으로 (제트 궁처럼 이어 던진다)
      else { k.s = KS.RETURN; k.x = at.x; k.y = at.y; k.z = at.z; k.vx = k.vy = k.vz = 0; }
      this.emit({ e: 'kuh', id: P.id, p: [r2(at.x), r2(at.y), r2(at.z)], kill: V.alive ? 0 : 1 });
      P.meDirty = true;
    }
  },
  // 총알·칼이 지나간 선분이 적의 와이어 선분에 닿으면 그 선분만 끊는다 (와이어는 발견하고 파괴할 수 있다). 영역은 변이 빠지면 없어진다
  cutWires(P, a, b) {
    for (const Q of this.players.values()) {
      if (!Q.alive || !this.isEnemy(P, Q) || !wireOn(Q.ps)) continue;
      const ps = Q.ps;
      for (let j = ps.wires.length - 1; j >= 0; j--) {
        const [w0, w1] = segEnds(ps, ps.wires[j]), r = segSegDist(a, b, w0, w1);
        if (r.d > KUNAI.wire.cutRadius) continue;
        ps.wires.splice(j, 1); Q.meDirty = true;
        if (ps.area && !areaValid(ps)) ps.area = null;
        this.emit({ e: 'wcut', id: Q.id, by: P.id, p: [r2(w0.x + (w1.x - w0.x) * r.t), r2(w0.y + (w1.y - w0.y) * r.t), r2(w0.z + (w1.z - w0.z) * r.t)] });
      }
    }
  },
  // 와이어 감지: 적이 어느 선분에든 닿으면 설치자에게 알리고 위치를 잠깐 보여 주며, 적은 잠깐 느려진다 (같은 적은 몇 초에 한 번)
  wireTrips(P) {
    const ps = P.ps, W = KUNAI.wire, cd = P.wireCd || (P.wireCd = new Map());
    const segs = ps.wires.map(w => segEnds(ps, w));
    for (const V of this.players.values()) {
      if (!V.alive || !this.isEnemy(P, V) || this.time < (cd.get(V.id) || 0)) continue;
      const vs = V.ps, v0 = { x: vs.x, y: vs.y + 0.15, z: vs.z }, v1 = { x: vs.x, y: vs.y + vs.h - 0.1, z: vs.z };
      for (const [a, b] of segs) {
        const r = segSegDist(a, b, v0, v1);
        if (r.d > W.radius) continue;
        cd.set(V.id, this.time + W.cd);
        vs.st.slow = Math.max(vs.st.slow || 0, W.slowDur); V.meDirty = true;
        const p = [r2(vs.x), r2(vs.y), r2(vs.z)];
        if (!P.bot) P.out.push({ e: 'wtrip', id: V.id, p, t: W.reveal });
        if (!V.bot) V.out.push({ e: 'wslow', by: P.id, t: W.slowDur });
        this.emit({ e: 'wfx', id: P.id, p: [r2(a.x + (b.x - a.x) * r.s), r2(a.y + (b.y - a.y) * r.s), r2(a.z + (b.z - a.z) * r.s)] });
        break;
      }
    }
  },
  // 영역 감지 (W9-3): 적이 와이어로 둘러싼 영역에 들어오면 설치자에게 알리고 위치를 잠깐 보여 준다. 나가는 것도 알린다.
  //   안에 있는 동안 계속 알리지 않는다 (들어옴/나감만, 같은 적의 들어옴 알림은 몇 초에 한 번). 기본 효과는 정보뿐 (THREAD.area.slow 로 감속을 켤 수 있다)
  areaTrips(P) {
    const ps = P.ps, A = THREAD.area;
    const key = ps.area && areaValid(ps) ? ps.area.g.join(',') : null;
    if (key !== P.areaKey) { P.areaKey = key; P.areaIn = new Map(); }
    if (!key) return;
    const shape = areaShape(ps), cd = P.areaCd || (P.areaCd = new Map());
    for (const V of this.players.values()) {
      if (!V.alive || !this.isEnemy(P, V)) { P.areaIn.delete(V.id); continue; }
      const vs = V.ps, inside = inArea(shape, vs.x, vs.y, vs.z), was = P.areaIn.get(V.id) || false;
      if (inside === was) continue;
      P.areaIn.set(V.id, inside);
      const p = [r2(vs.x), r2(vs.y), r2(vs.z)];
      if (inside) {
        if (this.time < (cd.get(V.id) || 0)) continue;
        cd.set(V.id, this.time + A.cd);
        if (!P.bot) P.out.push({ e: 'aenter', id: V.id, p, t: A.reveal });
        if (A.slow > 0) { vs.st.slow = Math.max(vs.st.slow || 0, A.slow); V.meDirty = true; }
      } else if (!P.bot) P.out.push({ e: 'aexit', id: V.id, p });
    }
  },
  // 기동 공격: 앵커로 끌려가며 빠르게 움직이는 중 적과 부딪히면 피해 + 밀어냄·짧은 경직, 기동은 거기서 끝 (한 번의 기동에 한 번)
  kunaiDash(P) {
    const ps = P.ps, D = KUNAI.dash;
    if (!ps.mo || ps.mo.k !== 'kpull') return;
    const sp = Math.hypot(ps.vx, ps.vy, ps.vz);
    if (sp < D.minSpeed) return;
    const slot = kunaiSlot(P.lo);
    for (const V of this.players.values()) {
      if (!V.alive || !this.isEnemy(P, V)) continue;
      const vs = V.ps;
      if (Math.hypot(vs.x - ps.x, vs.z - ps.z) > D.reach || !(vs.y < ps.y + ps.h && ps.y < vs.y + vs.h)) continue;
      const dx = ps.vx / sp, dz = ps.vz / sp;
      this.damage(P, V, D.dmg, { wi: slot >= 0 ? P.lo[slot].wi : -1, how: 'melee', part: 'body' });
      if (V.alive) { applyImpulse(vs, dx * D.push, D.lift, dz * D.push, 0.4); knockDown(vs, D.stun); V.meDirty = true; V.hitBy = { id: P.id, t: this.time }; }
      ps.mo = null; ps.vx *= D.keep; ps.vy *= D.keep; ps.vz *= D.keep; P.meDirty = true;
      this.emit({ e: 'kdash', id: P.id, v: V.id, p: [r2(vs.x), r2(vs.y + 1), r2(vs.z)] });
      return;
    }
  },
  // 다른 사람에게 보이는 쿠나이 상태: 바뀔 때만 보낸다 (비행은 시작점·속도로 브라우저가 이어 그린다)
  // k = 손마다 [상태, 위치, 속도], pn = 핀 노드 [위치] 또는 0, w = 와이어 선분 [노드, 노드] (노드 0·1 = 쿠나이, 2·3 = 핀), ar = 영역 노드 순서 또는 0
  kuEvent(P) {
    const ps = P.ps;
    if (!P.alive) return { e: 'ku', id: P.id, k: null, pn: null, w: [], ar: 0 };
    return {
      e: 'ku', id: P.id, k: ps.ku.map(k => [k.s, r2(k.x), r2(k.y), r2(k.z), r2(k.vx), r2(k.vy), r2(k.vz)]),
      pn: ps.pins.map(p => (p.on ? [r2(p.x), r2(p.y), r2(p.z)] : 0)), w: ps.wires.map(w => [w.a, w.b]), ar: ps.area && areaValid(ps) ? ps.area.n : 0,
    };
  },
  syncKunai(P) {
    const ps = P.ps;
    const sig = P.alive && ps.ku ? `${ps.ku[0].s},${ps.ku[1].s}|${ps.pins.map((p, i) => (p.on ? ps.ng[2 + i] : 0)).join(',')}|${ps.wires.map(w => `${w.a}${w.b}${w.ga}.${w.gb}`).join(',')}|${ps.area ? ps.area.g.join(',') : ''}` : KU_IDLE;
    if (sig === (P.kuSig || KU_IDLE)) return;
    P.kuSig = sig;
    this.emit(this.kuEvent(P), Q => Q !== P);
  },
};
