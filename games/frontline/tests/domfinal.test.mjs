// 점령전: 이긴 순간의 점수(목표 점수)가 마지막 점수 사건으로 반드시 나간다.
// 점수 사건은 0.2초(12 tick)마다 모아 보내므로, 목표에 닿는 tick 이 그 주기의 어디에 걸리는지 12가지를 모두 시험한다
import { check, failed } from './helpers.mjs';
import { createDomination } from '../server/game/modes/domination.js';
import { MODES } from '../shared/modes.js';

function run(idleTicks) {
  const events = [], zone = { id: 'A', name: 'A', x: 0, z: 0, r: 6 };
  const room = { cfg: MODES.dom, map: { zones: [zone] }, players: new Map(), scores: [0, 0], goal: 100, overtime: false, emit: e => events.push(JSON.parse(JSON.stringify(e))) };
  const rules = createDomination(room);
  for (let i = 0; i < idleTicks; i++) rules.tick(1 / 60, false, false); // 아무도 거점에 없는 동안 (전송 주기만 흐른다)
  room.players.set(0, { team: 0, alive: true, caps: 0, ps: { x: 0, y: 0, z: 0 } });
  let over = null;
  for (let t = 0; !over && t < 60 * 900; t++) { const r = rules.tick(1 / 60, false, false); if (r.over) over = r; }
  const last = [...events].reverse().find(e => e.e === 'dom');
  return { over, final: room.scores[0], sent: last ? last.sc[0] : null };
}
const bad = [];
for (let k = 0; k < 12; k++) { const r = run(k); if (!r.over || r.final < 100 || r.sent !== r.final) bad.push(`k=${k}: 끝 ${r.final} / 보낸 ${r.sent}`); }
check(bad.length === 0, '어느 시점에 목표에 닿아도 마지막 점수 사건이 최종 점수(100)를 담는다', bad.join(' | '));
process.exit(failed() ? 1 : 0);
