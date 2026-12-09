// 프로필 배너 시험: 데이터 규칙(shared/banners.js) · 지급(economy.js) · 배틀패스 보상 · 실제 서버에서 사기·달기·파티에 보이기
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { BANNERS, FREE_BANNERS, DEFAULT_BANNER, ownsBanner, equippedBanner, shopBanners } from '../shared/banners.js';
import { TIERS, SEASON, newPass, rewardName, rewardSummary } from '../shared/pass.js';

process.env.PERSIST = 'off';
process.env.PASS_ENDS = '2999-01-01T00:00:00Z';
const { buyBanner, equipBanner, claimReward, bannerOf } = await import('../server/lobby/accounts.js');
const account = (o = {}) => ({ xp: 0, level: 1, coins: 5000, owned: [], stats: { playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} }, ...o });

console.log('[배너 규칙]');
check(BANNERS.size >= 20 && FREE_BANNERS.includes(DEFAULT_BANNER), '배너가 여럿 있고 기본(무료) 배너가 있다');
check(shopBanners().length >= 10 && shopBanners().every((b, i, l) => !i || l[i - 1].price <= b.price) && shopBanners().every(b => !b.season), '상점 배너는 싼 순이고 시즌 전용이 섞이지 않는다');
check(ownsBanner([], DEFAULT_BANNER) && !ownsBanner([], 'bn_slate') && ownsBanner(['bn_slate'], 'bn_slate') && !ownsBanner(['x'], 'x') && !ownsBanner(null, 'bn_slate'), '소유: 기본은 누구나, 모르는 id 는 아니다');
check(equippedBanner(['bn_slate'], 'bn_slate') === 'bn_slate' && equippedBanner([], 'bn_slate') === DEFAULT_BANNER && equippedBanner([], '__proto__') === DEFAULT_BANNER && equippedBanner([], null) === DEFAULT_BANNER, '갖지 않은 배너는 달리지 않고 기본으로');

console.log('[지급]');
const a = account();
check(buyBanner(a, 'bn_slate') === null && a.coins === 5000 - BANNERS.get('bn_slate').price && a.banners.includes('bn_slate'), '코인으로 산다');
check(buyBanner(a, 'bn_slate') === 'owned' && buyBanner(a, 'nope') === 'not_offered' && buyBanner(a, '__proto__') === 'not_offered' && buyBanner(a, 7) === 'not_offered', '두 번 사기 · 없는 배너');
check(buyBanner(a, 'bn_s1_cadet') === 'not_offered' && !a.banners.includes('bn_s1_cadet'), '배틀패스 전용 배너는 살 수 없다');
check(buyBanner(account({ coins: 10 }), 'bn_slate') === 'coins', '코인이 모자라면 못 산다');
check(equipBanner(a, 'bn_slate') === null && bannerOf(a) === 'bn_slate' && equipBanner(a, 'bn_void') === 'notowned' && bannerOf(a) === 'bn_slate', '가진 것만 단다');
check(equipBanner(a, DEFAULT_BANNER) === null && a.banner === null && bannerOf(a) === DEFAULT_BANNER, '기본으로 되돌린다');
check(equipBanner(a, 5) === 'notowned' && equipBanner(a, null) === 'notowned', '이상한 값');

console.log('[배틀패스 보상]');
const tiers = TIERS.flatMap((t, i) => ['free', 'premium'].map(track => ({ level: i + 1, track, r: t[track] }))).filter(x => x.r?.type === 'banner');
check(tiers.length >= 6 && tiers.every(x => BANNERS.get(x.r.id).season === SEASON.id) && tiers.some(x => x.track === 'free') && tiers.some(x => x.track === 'premium'), '패스에 무료·프리미엄 배너 보상이 있고 모두 이 시즌 전용');
check(new Set(tiers.map(x => x.r.id)).size === tiers.length && [...BANNERS.values()].filter(b => b.season === SEASON.id).every(b => tiers.some(x => x.r.id === b.id)), '시즌 배너는 하나씩 패스 어딘가에 있다');
check(rewardName(tiers[0].r) === `${BANNERS.get(tiers[0].r.id).name} 배너` && rewardSummary([{ level: tiers[0].level, track: tiers[0].track }]).includes('배너'), '보상 이름');
const free = tiers.find(x => x.track === 'free'), g = account({ pass: { ...newPass(), xp: 1e9 } });
check(claimReward(g, free.level, 'free') === null && g.banners.includes(free.r.id) && !g.owned.includes(free.r.id) && claimReward(g, free.level, 'free') === 'claimed', '받으면 배너가 가진 목록에 들어간다 (한 번만)');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-banner-'));
let S = null;
try {
  console.log('[서버]');
  const stats = account().stats;
  const old = n => ({ id: n, token: `bn-token-${n}`, name: `배너${n}`, tag: `300${n}`, created: 1, xp: 0, level: 1, stats, friends: [3 - n], requests: [], loadout: null, outfit: null, coins: 1000, owned: [], skins: {}, pass: { ...newPass(), xp: 1e9 } });
  fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify([old(1), old(2)])); // 배너 필드가 없는 예전 계정
  S = await startServer({ PERSIST: 'on', DATA_DIR: dir, PASS_ENDS: '2999-01-01T00:00:00Z' });
  const c = await connect(S.port, 'x', 'bn-token-1').ready();
  const last = () => c.all('profile').pop().me;
  check(Array.isArray(c.acc.banners) && c.acc.banner === DEFAULT_BANNER, '예전 계정도 접속하면 기본 배너');
  c.send({ t: 'bbuy', id: 'bn_s1_cadet' });
  check(!!await c.waitFor('note', n => /살 수 없는 배너/.test(n.text)), '서버: 패스 전용 배너는 못 산다');
  c.send({ t: 'bequip', id: 'bn_slate' });
  check(!!await c.waitFor('note', n => /갖지 않은/.test(n.text)), '서버: 갖지 않은 배너는 못 단다');
  c.send({ t: 'bbuy', id: 'bn_slate' });
  await c.waitFor('bannerbought');
  check(last().coins === 1000 - BANNERS.get('bn_slate').price && last().banners.includes('bn_slate') && last().banner === 'bn_slate', '서버: 사면 코인이 줄고 바로 달린다');
  c.send({ t: 'bbuy', id: 'bn_void' });
  check(!!await c.waitFor('note', n => /코인이 부족/.test(n.text)), '서버: 코인이 모자라면 못 산다');
  c.send({ t: 'claim', level: free.level, track: 'free' });
  await c.waitFor('claimed');
  check(last().banners.includes(free.r.id), '서버: 패스 보상으로 받는다');
  c.send({ t: 'bequip', id: free.r.id });
  await sleep(150);
  check(last().banner === free.r.id, '서버: 받은 배너를 단다');
  // 파티원에게 내 배너가 보인다
  const d = await connect(S.port, 'x', 'bn-token-2').ready();
  c.send({ t: 'pinv', id: d.acc.id });
  const inv = await d.waitFor('pinv').catch(() => null);
  if (inv) {
    d.send({ t: 'pjoin', party: inv.party });
    const party = await d.waitFor('party', p => p.party.members.length === 2);
    check(party.party.members.find(m => m.id === c.acc.id)?.banner === free.r.id, '서버: 파티원에게 내 배너가 전해진다');
    c.send({ t: 'bequip', id: 'bn_slate' });
    const again = await d.waitFor('party', p => p.party.members.find(m => m.id === c.acc.id)?.banner === 'bn_slate').catch(() => null);
    check(!!again, '서버: 배너를 바꾸면 파티원 화면도 바뀐다');
  } else check(false, '서버: 파티 초대를 받지 못했다 (메시지 이름 확인)');
} finally {
  if (S) S.stop();
  await sleep(200);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
