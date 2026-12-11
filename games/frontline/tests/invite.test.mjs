// 초대 링크와 대전 타임 시험
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { battleState, rewardMult } from '../shared/events.js';

process.env.PERSIST = 'off';
const { recordMatch, enter } = await import('../server/lobby/accounts.js');

console.log('[대전 타임]');
const kst = (h, m = 0) => Date.UTC(2026, 11, 20, h - 9, m);
check(battleState(kst(21)).on && battleState(kst(22, 59)).on && !battleState(kst(20, 59)).on && !battleState(kst(23)).on, '매일 21~23시 (한국 시간)');
check(battleState(kst(20)).ms === 3600000 && battleState(kst(22)).ms === 3600000 && battleState(kst(23)).ms === 22 * 3600000, '남은 시간');
check(rewardMult({ mode: 'dom' }, kst(22)) === 2 && rewardMult({ mode: 'tdm' }, kst(22)) === 1 && rewardMult({ mode: 'dom', custom: true }, kst(22)) === 1 && rewardMult({ mode: 'dom' }, kst(12)) === 1, '점령전 빠른 매칭만 2배');
const game = { sec: 300, result: 'win', kills: 5, deaths: 2, assists: 1, caps: 1, weapons: {}, mode: 'dom', custom: false };
const a = recordMatch(enter(null, '낮').account, game, kst(12)), b = recordMatch(enter(null, '밤').account, game, kst(22));
check(b.xp === a.xp * 2 && b.coins === a.coins * 2 && b.mult === 2 && a.mult === undefined, '경험치와 코인이 2배');

console.log('[초대 링크]');
const S = await startServer({});
try {
  const host = await connect(S.port, '초대장').ready(), guest = await connect(S.port, '손님').ready();
  host.send({ t: 'ilink' });
  const { code } = await host.waitFor('ilink');
  check(typeof code === 'string' && code.length === 8, '코드를 받는다');
  guest.send({ t: 'ijoin', code: 'nope' });
  check(!!await guest.waitFor('note', n => /만료/.test(n.text)), '틀린 코드는 거절');
  guest.send({ t: 'ijoin', code });
  const party = await guest.waitFor('party', p => p.party?.members.length === 2);
  check(party.party.leader === host.acc.id, '보낸 사람의 파티에 들어간다');
  host.send({ t: 'qm', mode: 'dom' });
  await host.waitFor('welcome'); await guest.waitFor('welcome');
  check(true, '파티장이 시작하면 같이 들어간다');
  const late = await connect(S.port, '늦은손님').ready();
  late.send({ t: 'ijoin', code });
  check(!!await late.waitFor('ifollow'), '경기 중이면 따라오라고 알린다');
  late.send({ t: 'ifollow' });
  const w = await late.waitFor('welcome');
  check(w.team === host.all('welcome')[0].team, '친구와 같은 팀으로 들어간다');
  const gone = await connect(S.port, '빈손').ready();
  host.ws.close(); await sleep(200);
  gone.send({ t: 'ijoin', code });
  check(!!await gone.waitFor('note', n => /접속해 있지 않/.test(n.text)), '보낸 사람이 없으면 알려 준다');
} finally { S.stop(); }
process.exit(failed() ? 1 : 0);
