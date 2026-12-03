// 명중 판정 시험: 랙 보정의 되감기 한도, 입력 큐에서 기다린 시간, 화면에 보이던 시각
import { check, failed } from './helpers.mjs';
import { clampVt } from '../server/game/lagcomp.js';
import { Room } from '../server/game/room.js';
import { NetClock } from '../client/js/interp.js';
import { MAX_REWIND_TICKS, HISTORY_TICKS } from '../shared/sim/config.js';

console.log('[랙 보정]');
check(clampVt(980, 1000) === 980 && clampVt(900, 1000) === 1000 - MAX_REWIND_TICKS && clampVt(2000, 1000) === 1000 && clampVt(0, 1000) === 1000, '되감기 한도 · 미래와 빈 값은 지금');
check(clampVt(975, 1000, 1012) === 975, '큐에서 12 tick 기다린 입력도 보던 순간으로 되감는다');
check(clampVt(1, 1000, 1036) === Math.max(1000 - MAX_REWIND_TICKS, 1036 - HISTORY_TICKS + 1), '아무리 기다려도 남아 있는 기록보다 옛날로는 가지 않는다');
{
  const seen = [], room = { tickN: 1000, refill() {}, runCmd: (P, cmd, at) => seen.push(at) };
  const P = { inq: [], lastSeq: -1, budget: 30, alive: true };
  Room.prototype.onCmds.call(room, P, { s: 0, c: [[0, 0, 0, 0, 0, 0, 990], [0, 0, 0, 0, 0, 0, 990]] });
  room.tickN = 1009; Room.prototype.consume.call(room, P);
  check(seen[0] === 1000, '서버는 입력이 도착한 tick 을 기억해 판정 기준으로 넘긴다', JSON.stringify(seen));
}

console.log('[화면에 보이던 시각]');
{
  let t = 0; const c = new NetClock(() => t);
  for (let n = 0; n <= 60; n += 2) { t = n * 1000 / 60; c.onTick(n); c.update(1 / 30); }
  const before = c.render(); t += 33; c.update(1 / 30);
  check(c.seen() === before && c.render() > before, '입력에 붙는 시각 = 다음 프레임을 그리기 전, 화면에 보이던 tick');
}

process.exit(failed() ? 1 : 0);
