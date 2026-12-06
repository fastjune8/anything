// 사격 방식을 바꾸는 스킬의 상태 (서버·브라우저 공용, 결정적): 켜고 끄는 방식(점사·바이너리 트리거·자세고정),
//   유탄 모드, 러시안 룰렛의 탄창, 난사의 남은 파동. 발동은 abilities.js, 사격은 player.js.
//   무기마다 스킬은 하나라서 "이 자리의 스킬"만 보면 그 방식이 정해진다.
import { mulberry32, shotSeed } from './rng.js';

// 이 자리에 이 효과의 스킬을 달았나 (있으면 그 스킬)
export const skillAt = (lo, slot, effect) => { const s = lo[slot] && lo[slot].skill; return s && s.effect === effect ? s : null; };
// 켜고 끄는 스킬이 켜져 있나
export const modeOn = (ps, lo, slot, effect) => (ps.w[slot] && ps.w[slot].mode ? skillAt(lo, slot, effect) : null);
export const bracing = (ps, lo) => modeOn(ps, lo, ps.cur, 'brace');
// 지금 탄창 크기 (자세고정 = 2배)
export const magOf = (ps, lo, slot) => { const b = modeOn(ps, lo, slot, 'brace'); return Math.round(lo[slot].w.mag * (b ? b.mul : 1)); };
// 유탄 모드가 켜진 총을 들고 있나
export const launching = (ps, lo) => (ps.st.nade > 0 ? skillAt(lo, ps.cur, 'launcher') : null);
export const barraging = ps => ps.w.some(w => w.brg > 0);

// 자세고정: 탄도 같은 비율로 늘고 줄어, 켰다 끄는 것만으로 총알이 늘지 않는다. 자리 잡는 시간 동안은 못 쏜다
export function setBrace(ps, lo, slot, on) {
  const w = ps.w[slot], sk = skillAt(lo, slot, 'brace');
  if (!sk || w.mode === on) return false;
  w.mode = on; w.rl = 0; w.burst = 0;
  w.ammo = on ? Math.round(w.ammo * sk.mul) : Math.ceil(w.ammo / sk.mul);
  if (slot === ps.cur) ps.drawT = Math.max(ps.drawT, on ? 0.45 : 0.3);
  return true;
}

// 러시안 룰렛: n 칸 중 live 칸에 실탄 (비트 = 몇 번째 방아쇠). (id, 몇 번째 사격) 씨앗이라 서버와 브라우저가 같다
export function rouletteMask(ps, n, live) {
  const rnd = mulberry32(shotSeed(ps.id, ps.fireN++) ^ 0x5eed), order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return order.slice(0, live).reduce((m, i) => m | (1 << i), 0);
}

// 난사: 남은 파동에 남은 탄을 고르게 나눠 쓴다. 파동마다 ev.barrage (피해는 서버)
export function stepBarrage(ps, slot, dt, ev) {
  const w = ps.w[slot];
  if (w.brg <= 0) return;
  if (ps.stun > 0 || w.ammo <= 0) { w.brg = 0; return; }
  w.brgT -= dt;
  if (w.brgT > 0) return;
  const n = Math.ceil(w.ammo / w.brg), wave = w.brg;
  w.ammo -= n; w.brg--; w.brgT += w.brgGap; w.idle = 0; ps.st.protect = 0; ps.fireN++;
  if (w.ammo <= 0) w.brg = 0;
  (ev.barrage || (ev.barrage = [])).push({ slot, n, wave, last: w.brg === 0 });
}
