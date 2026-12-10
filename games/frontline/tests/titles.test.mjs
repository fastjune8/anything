// 업적·칭호 시험: 규칙(shared/titles.js) · 전적 기록(progress.js) · 달기(accounts.js)
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { TITLES, unlocked, titleText, progressOf } from '../shared/titles.js';

process.env.PERSIST = 'off';
const { equipTitle, profile, recordMatch, enter } = await import('../server/lobby/accounts.js');

console.log('[칭호 규칙]');
check(new Set(TITLES.map(t => t.id)).size === TITLES.length && TITLES.every(t => t.goal > 0), 'id 는 겹치지 않고 목표가 있다');
const { account: a } = enter(null, '칭호');
check(TITLES.every(t => progressOf(t, a) < t.goal) && !unlocked('tt_rookie', a) && !unlocked('__proto__', a) && titleText('nope') === '', '새 계정은 아무것도 없다');

console.log('[전적 · 달기]');
const game = (result, kills) => recordMatch(a, { sec: 300, result, kills, deaths: 2, assists: 1, caps: 0, weapons: {} });
check(equipTitle(a, 'tt_rookie') === 'locked' && profile(a).title === null, '못 채운 칭호는 못 단다');
for (const [r, k] of [['win', 3], ['win', 21], ['loss', 1], ['win', 2]]) game(r, k);
const s = a.stats;
check(s.streak === 1 && s.bestStreak === 2 && s.bestKills === 21 && s.recent.length === 4 && s.recent[0].kills === 2, '연승·최다 킬·최근 경기');
for (let i = 0; i < 12; i++) game('draw', 0);
check(s.recent.length === 10 && s.streak === 0, '최근 경기는 10판까지');
check(equipTitle(a, 'tt_ace') === null && profile(a).title === 'tt_ace', '채운 칭호를 단다');
check(equipTitle(a, 'tt_reaper') === 'locked' && profile(a).title === 'tt_ace', '못 채운 것으로 바꾸지 못한다');
check(equipTitle(a, null) === null && profile(a).title === null, '뗀다');
console.log('[서버]');
const S = await startServer({});
try {
  const c = await connect(S.port, '칭호서버').ready();
  c.send({ t: 'tequip', id: 'tt_reaper' });
  check(!!await c.waitFor('note', n => /아직 달 수 없는/.test(n.text)), '서버: 못 채운 칭호는 거절');
  await sleep(100);
  check(c.all('profile').pop().me.title === null, '서버: 칭호는 그대로');
} finally { S.stop(); }
process.exit(failed() ? 1 : 0);
