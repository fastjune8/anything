// 조준 보조 의심 감시 시험: 정상 플레이는 조용하고, 사람이 낼 수 없는 조준은 경기당 한 번 기록한다
import { check, failed } from './helpers.mjs';
import { noteAim, noteKill, CW } from '../server/game/cheatwatch.js';
import { WEAPONS, isMelee } from '../shared/weapons.js';

const gun = WEAPONS.find(w => !isMelee(w)).id;
const mk = weapons => ({ id: 1, accId: 7, name: '시험', bot: null, alive: true, ps: { yaw: 0, pitch: 0, st: { protect: 0 } }, m: { weapons } });
const cap = fn => { const logs = [], orig = console.warn; console.warn = (...a) => logs.push(a.join(' ')); try { fn(); } finally { console.warn = orig; } return logs; };

console.log('[정상 플레이]');
{
  const P = mk({ [gun]: { shots: 200, hits: 90, heads: 20 } });
  const logs = cap(() => { for (let i = 0; i < 10; i++) { noteAim(P, { yaw: 0.2, pitch: 0 }, i); noteKill(P, i); } });
  check(logs.length === 0, '큰 폭이 아닌 시선 이동 · 보통 명중률은 기록하지 않는다', logs.join('|'));
}
console.log('[순간 조준]');
{
  const P = mk({ [gun]: { shots: 10, hits: 5, heads: 1 } });
  const logs = cap(() => { for (let i = 0; i < 8; i++) { P.ps.yaw = 0; noteAim(P, { yaw: CW.SNAP_RAD + 0.5, pitch: 0 }, i * 10); noteKill(P, i * 10 + 1); } });
  check(logs.length === 1 && logs[0].includes('순간적으로'), '순간 조준 처치가 쌓이면 한 번만 기록한다', logs.join('|'));
  const Q = mk({}); const l2 = cap(() => { for (let i = 0; i < 8; i++) { noteAim(Q, { yaw: 3, pitch: 0 }, i * 10); noteKill(Q, i * 10 + 20); } });
  check(l2.length === 0, '시선을 돌린 뒤 한참 지나 처치한 것은 세지 않는다');
  const B = mk({}); B.bot = {}; const l3 = cap(() => { for (let i = 0; i < 8; i++) { noteAim(B, { yaw: 3, pitch: 0 }, i); noteKill(B, i); } });
  check(l3.length === 0, '봇은 보지 않는다');
  const R = mk({}); R.ps.st.protect = 1; noteAim(R, { yaw: 3, pitch: 0 }, 5); noteKill(R, 5);
  check(!R.cw || R.cw.snapAt < 0, '부활 보호 중의 시선 이동은 세지 않는다');
}
console.log('[통계]');
{
  const A = mk({ [gun]: { shots: 100, hits: 95, heads: 10 } });
  check(cap(() => noteKill(A, 1)).some(l => l.includes('명중률')), '명중률이 비정상이면 기록한다');
  const H = mk({ [gun]: { shots: 100, hits: 40, heads: 35 } });
  check(cap(() => noteKill(H, 1)).some(l => l.includes('머리')), '머리 비율이 비정상이면 기록한다');
  const few = mk({ [gun]: { shots: 5, hits: 5, heads: 5 } });
  check(cap(() => noteKill(few, 1)).length === 0, '표본이 적으면 판단하지 않는다');
}
process.exit(failed() ? 1 : 0);
