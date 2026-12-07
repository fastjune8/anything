// 무기 스킬의 동작 (서버·브라우저 공용, 결정적). 수치는 content/skills.json.
//   액티브(Q/E): 쿨타임은 플레이어 상태(ps.sk)에 있어 브라우저가 예측하고 서버가 같은 계산으로 확정한다.
//   이동 스킬(대쉬·백스텝·그래플·슬래시)은 shared/sim/movement.js 의 스킬 이동으로, 상태 효과(무적·투명·피해 감소·공격 속도·다음 사격 강화)는 ps.st 로,
//   사격 방식을 바꾸는 것(점사·바이너리 트리거·자세고정·유탄·룰렛·난사)은 firemodes.js 의 상태로.
//   서버만 할 수 있는 일(유탄·단검 비행, 슬래시 경로 피해, 난사·화염 피해, 넉백, 출혈)은 사건(ev)으로 넘긴다.
import { startMotion, applyImpulse, wishDir, eyeY, ropeTarget, findLedge } from './movement.js';
import { rayWorld } from '../collision.js';
import { MOVE } from './config.js';
import { kunaiAbility } from './kunai.js';
import { setBrace, barraging, bracing } from './firemodes.js';

// 그 무기를 손에 들고 있어야 쓰는 스킬 (안 들고 있으면 꺼내고, 다 꺼내면 바로 발동)
export const NEEDS_HELD = new Set(['slash', 'fanning', 'shove', 'kunai', 'burst', 'binary', 'brace', 'launcher', 'slug', 'incendiary', 'railgun', 'hookknife', 'roulette', 'barrage']);
// 켜고 끄는 스킬
export const TOGGLES = new Set(['burst', 'binary', 'brace']);
// 다음 한 발을 바꾸는 스킬 → ps.st 의 칸 (남은 시간)
export const ARMED = { slug: 'slug', incendiary: 'flame', railgun: 'rail' };
// 자세고정 중에는 쓸 수 없는 이동 스킬
const MOBILITY = new Set(['dash', 'backstep', 'grapple', 'slash', 'phase', 'kunai']);

export const aimDir = (yaw, pitch) => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });

// 처치하면 쿨타임이 초기화되는 스킬: 단검 투척 · 슬래시(단검 돌진). 서버가 처치를 확정할 때 부른다 (예측 보정으로 브라우저에도 전해진다)
export const KILL_RESET = new Set(['hookknife', 'slash']);
export function resetOnKill(ps, lo) {
  let any = false;
  lo.forEach((l, slot) => { if (l.skill && KILL_RESET.has(l.skill.effect) && ps.sk[slot] && ps.sk[slot].cd > 0) { ps.sk[slot].cd = 0; any = true; } });
  return any;
}
// 자리별 스킬 상태 처음으로
export function resetSkillState(ps, lo) { ps.sk = lo.map(() => ({ cd: 0 })); }
// 쿨타임 진행
export function tickSkills(ps, lo, dt) { for (const s of ps.sk) s.cd = Math.max(0, s.cd - dt); }
export function skillReady(ps, lo, slot) {
  const sk = lo[slot] && lo[slot].skill, s = ps.sk[slot];
  return !!(sk && sk.type === 'active' && s && s.cd <= 0);
}

// 액티브 스킬 발동. 반환: 발동했나 (조건이 안 맞으면 쿨타임을 쓰지 않는다)
export function activate(ps, lo, slot, cs, ev, inp) {
  const sk = lo[slot].skill, s = ps.sk[slot], w = ps.w[slot];
  const fwd = inp.fwd, side = inp.side;
  if (ps.st.phase > 0 || barraging(ps)) return false; // 위상 질주·난사 중에는 다른 스킬을 못 쓴다
  if (MOBILITY.has(sk.effect) && bracing(ps, lo)) return false;
  let ok = true, on;
  switch (sk.effect) {
    case 'adrenaline': ps.st.adren = sk.dur; ps.adrenRate = sk.rate; break;
    case 'dash': startMotion(ps, 'dash', { dir: wishDir(ps, fwd, side), dist: sk.dist, dur: sk.dur, end: MOVE.sprint }); break;
    case 'slash': {
      startMotion(ps, 'slash', { dir: { x: -Math.sin(ps.yaw), z: -Math.cos(ps.yaw) }, dist: sk.dist, dur: sk.dur, end: MOVE.walk });
      ps.st.dr = sk.dur; ps.drMul = sk.mul;
      ev.slash = { slot, dmg: sk.dmg };
      break;
    }
    case 'backstep': {
      const bx = Math.sin(ps.yaw), bz = Math.cos(ps.yaw); // 뒤
      ps.vx = bx * sk.force; ps.vz = bz * sk.force; ps.vy = Math.max(ps.vy, 3);
      applyImpulse(ps, 0, 0, 0, 0.35);
      ps.st.bs = sk.dur; ps.bsMul = sk.mul;
      break;
    }
    case 'grapple': {
      const d = aimDir(ps.yaw, ps.pitch), o = { x: ps.x, y: eyeY(ps), z: ps.z };
      const h = rayWorld(o, d, cs, sk.range);
      if (h.t >= sk.range || h.t < 2) { ok = false; ev.grappleMiss = true; break; }
      const hit = { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t }, tg = ropeTarget(hit, h.n);
      // 위도우메이커식: 탁 당겨져 곧게 날아가고, 박힌 곳 위에 올라설 자리가 있으면 끝에서 턱을 넘겨 준다
      startMotion(ps, 'grapple', { tx: tg.x, ty: tg.y, tz: tg.z, dur: sk.dur, max: sk.speed, snap: 9, steer: 3, grav: 0.12, arrive: 1.2, kick: 0.6, ledge: findLedge(cs, hit, h.n) });
      ev.grapple = { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t };
      break;
    }
    case 'stealth': ps.st.stealth = sk.dur; break;
    case 'shove': ps.st.shove = sk.dur; ps.shove = { force: sk.force, stun: sk.stun }; break;
    case 'fanning': {
      if (w.ammo <= 0 || w.rl > 0) { ok = false; break; }
      w.burst = Math.min(sk.shots, w.ammo); w.burstCd = 0; ps.fanSpread = sk.spread; ps.fanGap = sk.gap;
      break;
    }
    case 'phase': ps.st.phase = sk.dur; ps.st.invuln = Math.max(ps.st.invuln, sk.dur); ps.phaseMul = sk.mul; break;
    case 'burst': case 'binary': w.mode = !w.mode; w.burst = 0; on = w.mode; break;
    case 'brace':
      if (!w.mode && !ps.ground) { ok = false; break; } // 땅에 발을 붙여야 자리를 잡는다
      setBrace(ps, lo, slot, !w.mode); on = w.mode; break;
    case 'slug': case 'incendiary': case 'railgun': ps.st[ARMED[sk.effect]] = sk.dur; break;
    case 'hookknife':
      if (ps.st.noKnife > 0) { ok = false; break; }
      ps.st.noKnife = sk.range / sk.speed * 2; // 일단 갔다 오는 시간 — 맞음·빗나감은 서버가 고쳐 준다
      ev.knife = { slot, o: { x: ps.x, y: eyeY(ps) - 0.1, z: ps.z }, d: aimDir(ps.yaw, ps.pitch) };
      break;
    case 'roulette': // 다시 장전: 끝나면 6칸 중 live 칸에만 실탄 (player.js)
      w.burst = 0; w.rl = lo[slot].w.reload; w.rlT = w.rl; w.rouLoad = true; w.rouOn = false; w.rou = 0; ev.reload = true;
      break;
    case 'barrage':
      if (w.ammo <= 0) { ok = false; break; }
      w.rl = 0; w.brg = sk.shots; w.brgT = 0.12; w.brgGap = sk.dur / sk.shots;
      break;
    case 'launcher': ps.st.nade = sk.dur; w.rl = 0; break;
    case 'kunai': ok = kunaiAbility(ps, ev, cs); break; // 쿠나이: 기동 모드 = 앵커로 끌려가기, 설치 모드 = 와이어 (shared/sim/kunai.js)
    default: ok = false;
  }
  if (!ok) return false;
  s.cd = sk.cd;
  ps.st.protect = 0; // 부활 보호: 액티브 스킬을 쓰면 풀린다 (기획 5.3)
  (ev.skills || (ev.skills = [])).push(on === undefined ? { slot, effect: sk.effect } : { slot, effect: sk.effect, on });
  return true;
}
