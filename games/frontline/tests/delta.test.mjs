// 바뀐 값만 보내기: 규칙(shared/delta.js)과 실제 서버에서 전체 상태와의 일치·전송량
import { snapshot, diff, apply } from '../shared/delta.js';
import { BTN } from '../shared/sim/config.js';
import { startServer, connect, check, failed, sleep } from './helpers.mjs';

const wire = v => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
console.log('[차이 규칙]');
const states = [
  { x: 1.23456789, mo: null, w: [{ ammo: 30, cd: 0 }, { ammo: 6, cd: 0 }], wires: [], st: { protect: 2 } },
  { x: 2, mo: { k: 'roll', t: 0.1 }, w: [{ ammo: 29, cd: 0.1 }, { ammo: 6, cd: 0 }], wires: [{ a: 0, b: 1 }], st: { protect: 0 } },
  { x: 2, mo: { k: 'kpull' }, w: [{ ammo: 29, cd: 0 }, { ammo: 6, cd: 0 }], wires: [], st: { protect: 0 } },
  { x: 2, mo: null, w: [{ ammo: 30, cd: 0 }, { ammo: 6, cd: 0 }], wires: [], st: { protect: 0 } },
];
let base = wire(snapshot(states[0])), prev = snapshot(states[0]), ok = true;
for (const s of states.slice(1)) {
  const next = snapshot(s), d = diff(prev, next);
  apply(base, wire(d || {})); prev = next;
  ok &&= same(base, snapshot(s));
}
check(ok, '객체가 생기고 사라지고 배열 길이가 바뀌어도 같아진다');
check(diff(prev, snapshot(states[3])) === null, '같으면 보낼 것이 없다');
check(snapshot({ a: 0.123456789 }).a === 0.123457, '소수 6자리');

console.log('[실제 서버]');
const srv = await startServer({ BOT_FILL: '0' });
try {
  const c = await connect(srv.port, '차이', undefined).ready();
  c.ws.close(); await sleep(200);
  const d = await connect(srv.port, '차이', c.find('hi').token).ready();
  d.send({ t: 'qm', mode: 'tdm' }); await d.waitFor('welcome'); await sleep(500);
  check(d.all('me').every(m => m.ps), '요청하지 않으면 예전처럼 전체 상태');
  d.close();
  const e = await connect(srv.port, '차이2', undefined, { d: 1 }).ready();
  let state = null, full = 0, parts = 0, partBytes = 0, broken = 0;
  e.ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.t !== 'me') return;
    if (m.ps) { full++; state = m.ps; return; }
    if (!state) { broken++; return; }
    apply(state, m.d); parts++; partBytes += raw.length;
  });
  e.send({ t: 'qm', mode: 'tdm' }); await e.waitFor('welcome'); await sleep(300);
  for (let i = 0; i < 90; i++) { e.cmds([[1, 0, i % 20 < 8 ? BTN.fire : 0, i * 0.03, 0, 0, 0], [1, 0, i === 40 ? BTN.jump : 0, i * 0.03, 0, 0, 0]]); await sleep(33); }
  await sleep(500);
  check(full === 1 && parts > 60 && broken === 0, '처음만 전체, 그 뒤는 차이', `${full}/${parts}`);
  check(partBytes / parts < 450, '평균 크기가 전체(1.3KB)의 1/3 아래', `${Math.round(partBytes / parts)}B`);
  check(state.w[0].ammo < 30 && state.z !== undefined && state.id === e.me, '차이를 쌓은 상태가 맞다');
  e.close();
} finally { srv.stop(); }
process.exit(failed() ? 1 : 0);
