// 배틀패스 시험: 규칙(shared/pass.js) · 지급(accounts.js) · 실제 서버에서 해금·수령
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { SEASON, TIERS, MAX_LEVEL, XP_PER_LEVEL, TOTAL_XP, PREMIUM_PRICE, newPass, passLevel, passBar, rewardState, levelStart, migratePass } from '../shared/pass.js';
import { SHOP_SKINS, dailyOffer } from '../shared/shop.js';

process.env.PERSIST = 'off';
process.env.PASS_ENDS = '2999-01-01T00:00:00Z';
const { buyPremium, claimReward, claimAllRewards, recordMatch, passOf } = await import('../server/lobby/accounts.js');
const account = (o = {}) => ({ xp: 0, level: 1, coins: 6000, owned: [], stats: { playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} }, ...o });
const match = { sec: 600, kills: 10, assists: 2, caps: 1, deaths: 3, result: 'win', weapons: {} };

console.log('[배틀패스 규칙]');
check(MAX_LEVEL === 100 && passLevel(0) === 1 && passLevel(XP_PER_LEVEL - 1) === 1 && passLevel(XP_PER_LEVEL) === 2 && passLevel(1e9) === MAX_LEVEL && passBar(XP_PER_LEVEL + 40)[0] === 40 && passBar(0)[1] === 2000, '100단계 (최대 단계에서 멈춤)');
check(Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 1).every(l => passLevel(levelStart(l + 1) - 1) === l && passLevel(levelStart(l + 1)) === l + 1) && TOTAL_XP === 2000 * 29 + 3000 * 20 + 4000 * 20 + 5000 * 20 + 6000 * 10 && PREMIUM_PRICE === 5000, '구간마다 필요한 XP가 다르다 (30단계까지 2000, 31~50 3000, 이후 20단계마다 +1000) · 프리미엄 5000 코인');
check(passBar(levelStart(30))[1] === 3000 && passBar(levelStart(29))[1] === 2000 && passLevel(levelStart(31) - 1) === 30 && passBar(levelStart(51))[1] === 4000 && passBar(levelStart(71))[1] === 5000 && passBar(levelStart(91))[1] === 6000 && passBar(TOTAL_XP)[1] === 6000, '31단계부터 3000, 51단계부터 4000, 71단계부터 5000, 91단계부터 6000');
check(Array.from({ length: 111 }, (_, i) => i * 100).every(xp => { const p = { xp }, was = Math.min(12, 1 + Math.floor(xp / 1000)); return migratePass(p) && passLevel(p.xp) === was && !migratePass(p); }), '예전 진행(단계당 1000)은 단계를 지킨 채 한 번만 옮긴다');
check(Array.from({ length: 400 }, (_, d) => dailyOffer(d)).every(o => [o.featured, ...o.list].every(id => !SHOP_SKINS.get(id).season)), '시즌 전용 스킨은 상점에 나오지 않는다');
const p = newPass();
check(rewardState(p, 1, 'free') === 'ready' && rewardState(p, 1, 'premium') === 'premium' && rewardState(p, 2, 'free') === 'locked' && rewardState(p, 4, 'free') === 'none' && rewardState(p, 101, 'free') === 'none', '보상 상태');

console.log('[지급]');
const a = account();
check(claimReward(a, 1, 'free') === null && a.coins === 6000 + TIERS[0].free.amount && claimReward(a, 1, 'free') === 'claimed', '보상은 한 번만');
check(claimReward(a, 2, 'free') === 'locked' && claimReward(a, 1, 'premium') === 'premium' && claimReward(a, '1', 'free') === 'none' && claimReward(a, 1, '__proto__') === 'none', '못 받는 경우·이상한 값');
const m = recordMatch(a, match);
check(m.passXp === m.xp && passOf(a).xp === m.xp && !m.boosted, '경기 경험치가 패스에도 쌓인다');
check(recordMatch(a, { ...match, sec: 30 }).passXp === 0, '1분 미만 참여는 패스 경험치 없음');
passOf(a).xp = levelStart(2); claimReward(a, 2, 'free');
const boosted = recordMatch(a, match);
check(boosted.boosted && boosted.passXp === Math.round(boosted.xp * 1.5) && passOf(a).boost === 0, '부스트: 다음 경기 패스 경험치 +50%, 한 번 쓰면 줄어든다');
check(buyPremium(a) === null && buyPremium(a) === 'owned' && claimReward(a, 2, 'premium') === null && a.owned.includes('s1_steel'), '프리미엄 해금 → 지난 단계 보상도 받는다 (시즌 스킨)');
check(buyPremium(account({ coins: PREMIUM_PRICE - 1 })) === 'coins', '코인이 모자라면 해금 불가');
passOf(a).xp = 1e6; check(recordMatch(a, match).passXp === 0, '마지막 단계 뒤에는 더 쌓지 않는다');
const all = account({ pass: { ...newPass(), xp: levelStart(4) } });
claimReward(all, 1, 'free');
const free = claimAllRewards(all).got;
check(free.length > 0 && free.every(r => r.track === 'free' && r.level > 1 && r.level <= 4) && claimAllRewards(all).fail === 'none', '전체 수령: 이른 단계의 안 받은 것만, 해금 전에는 무료만');
all.pass.premium = true;
const paid = claimAllRewards(all).got, coins = TIERS.slice(0, 4).flatMap(t => [t.free, t.premium]).reduce((n, r) => n + (r?.type === 'coins' ? r.amount : 0), 0);
check(paid.every(r => r.track === 'premium') && all.coins === 6000 + coins && rewardState(all.pass, 4, 'premium') !== 'ready', '해금하면 지난 프리미엄 보상까지, 두 번 주지 않는다');
check(claimAllRewards(account(), Date.parse('3000-01-01')).fail === 'ended', '시즌이 끝나면 전체 수령 불가');
const old = account({ pass: { ...newPass(), season: 's0', xp: 9000, premium: true }, owned: ['s1_steel'] });
check(passOf(old).season === SEASON.id && passOf(old).xp === 0 && !passOf(old).premium && old.owned.length === 1, '시즌이 바뀌면 진행은 처음부터, 가진 것은 남는다');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-pass-'));
let S = null;
try {
  console.log('[서버]');
  const stats = account().stats;
  fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify([{ id: 1, token: 'pass-token', name: '패스', tag: '2222', created: 1, xp: 0, level: 1, stats, friends: [], requests: [], loadout: null, outfit: null, coins: 6000, owned: [], skins: {}, pass: { ...newPass(), xp: TOTAL_XP } }]));
  S = await startServer({ PERSIST: 'on', DATA_DIR: dir, PASS_ENDS: '2999-01-01T00:00:00Z' });
  const c = await connect(S.port, 'x', 'pass-token').ready();
  check(c.acc.pass.season === SEASON.id && c.acc.pass.endsIn > 0, '접속하면 패스 진행과 남은 시간을 받는다');
  const last = () => c.all('profile').pop().me;
  c.send({ t: 'claim', level: MAX_LEVEL, track: 'premium' });
  check(!!await c.waitFor('note', n => /프리미엄을 해금/.test(n.text)), '해금 전에는 프리미엄 보상을 받을 수 없다');
  c.send({ t: 'passbuy' });
  await c.waitFor('note', n => /해금했습니다/.test(n.text));
  check(last().coins === 6000 - PREMIUM_PRICE && last().pass.premium, '해금: 코인이 줄고 프리미엄');
  const SKIN_LV = TIERS.findLastIndex(t => t.premium?.type === 'skin') + 1, SKIN = TIERS[SKIN_LV - 1].premium.id;
  c.send({ t: 'claim', level: SKIN_LV, track: 'premium' });
  await c.waitFor('claimed');
  check(last().owned.includes(SKIN), '마지막 시즌 스킨 단계의 보상을 받는다');
  c.send({ t: 'lo', skins: { ar: SKIN } });
  check((await c.waitFor('lo', x => x.skins)).skins.ar === SKIN, '받은 시즌 스킨을 입을 수 있다');
  // 100단계 프리미엄 = 신화 스킨 교환권
  check(TIERS[MAX_LEVEL - 1].premium.type === 'voucher', '마지막 보상은 신화 스킨 교환권');
  c.send({ t: 'redeem', id: 'desperado' });
  check(!!await c.waitFor('note', n => /교환권이 없/.test(n.text)), '교환권이 없으면 바꿀 수 없다');
  c.send({ t: 'claim', level: MAX_LEVEL, track: 'premium' });
  await c.waitFor('claimed', x => x.level === MAX_LEVEL);
  check(last().vouchers === 1, '교환권을 받는다');
  c.send({ t: 'redeem', id: 's1_aurora' });
  check(!!await c.waitFor('note', n => /바꿀 수 없/.test(n.text)) && last().vouchers === 1, '신화가 아닌 스킨(시즌 스킨)으로는 못 바꾼다');
  c.send({ t: 'redeem', id: 'desperado' });
  await c.waitFor('note', n => /신화 스킨을 받았/.test(n.text));
  check(last().owned.includes('desperado') && last().vouchers === 0, '교환권으로 신화 스킨을 받고 교환권은 줄어든다');
  c.send({ t: 'claimall' });
  const got = await c.waitFor('claimedall');
  check(got.list.length > 20 && last().pass.claimed.free.length > 1 && last().owned.includes('s1_steel'), '서버: 전체 수령');
  S.stop(); await sleep(300);
  S = await startServer({ PERSIST: 'on', DATA_DIR: dir, PASS_ENDS: '2000-01-01T00:00:00Z' });
  const d = await connect(S.port, 'x', 'pass-token').ready();
  d.send({ t: 'claim', level: 1, track: 'free' });
  check(!!await d.waitFor('note', n => /끝났/.test(n.text)) && d.acc.pass.endsIn === 0, '시즌이 끝나면 받을 수 없다');
} finally {
  if (S) S.stop();
  await sleep(200);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
