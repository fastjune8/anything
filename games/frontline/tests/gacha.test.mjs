// 스킨 뽑기 시험: 확률·천장 규칙 → 서버에서 뽑기 (값 · 지급 · 중복 환급)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { GACHA, POOLS, rollGacha } from '../shared/gacha.js';
import { SHOP_SKINS, dailyOffer } from '../shared/shop.js';
import { trialable } from '../shared/store.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-gacha-'));
process.env.DATA_DIR = dir; // 아래 규칙 시험이 진짜 DB 를 건드리지 않게
const { pullGacha } = await import('../server/lobby/economy.js');

console.log('[규칙]');
const all = [...POOLS.values()].flat();
check(all.every(id => { const s = SHOP_SKINS.get(id); return !s.season && !s.cash && !s.tribute; }), '패스·유료·헌정 스킨은 나오지 않는다');
const only = [...SHOP_SKINS.values()].filter(s => s.gacha).map(s => s.id);
check(only.length > 0 && only.every(id => all.includes(id) && !trialable(id)) && Array.from({ length: 60 }, (_, d) => dailyOffer(d)).every(o => !only.includes(o.featured) && !o.list.some(id => only.includes(id))), '뽑기 전용 스킨은 뽑기에만 있다');
const worst = { epic: 0, legendary: 0, fever: 0 };
const low = Array.from({ length: GACHA.pity.epic + GACHA.fever + 1 }, () => rollGacha(worst, () => 0)); // 늘 가장 낮은 칸이 나오는 난수
check(low.slice(0, GACHA.pity.epic - 1).every(r => r.tier === 'miss' && !r.id) && low[GACHA.pity.epic - 1].tier === 'epic', '천장: 30번째는 영웅 이상');
check(low.slice(GACHA.pity.epic, -1).every(r => r.inFever && r.tier === 'paint') && low.at(-1).tier === 'miss', '영웅 이상이 나오면 피버 3번은 꽝이 없고, 끝나면 돌아온다');
const last = { epic: 0, legendary: GACHA.pity.legendary - 1, fever: 0 };
check(rollGacha(last, () => 0).tier === 'legendary' && last.legendary === 0, '천장: 120번째는 전설 이상');
let seed = 1;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const acc = { id: -1, coins: 0, owned: [] };
check(pullGacha(acc, 1, rand).fail === 'coins' && pullGacha(acc, 5, rand).fail === 'bad' && acc.owned.length === 0, '코인 부족·잘못된 횟수는 거절');
acc.coins = GACHA.price10 * 100;
let expected = acc.coins, got = 0;
for (let i = 0; i < 100; i++) { const { list } = pullGacha(acc, 10, rand); expected += list.reduce((n, r) => n + (r.refund || 0) + (r.coins || 0), 0) - GACHA.price10; got += list.filter(r => r.id && !r.dup).length; }
check(acc.coins === expected && got === acc.owned.length && new Set(acc.owned).size === acc.owned.length, '값·환급이 맞고 같은 스킨을 두 번 갖지 않는다');

console.log('[서버]');
let S = null;
try {
  S = await startServer({ PERSIST: 'on', DATA_DIR: dir });
  const a = await connect(S.port, '뽑기손님').ready(), me = () => a.all('profile').pop().me;
  a.send({ t: 'gacha', n: 1 }); await sleep(200);
  const one = a.all('gachares').pop()?.list;
  check(one?.length === 1 && me().coins === a.acc.coins - GACHA.price + (one[0].coins || 0) && (!one[0].id || me().owned.includes(one[0].id)), '1회: 값을 내고 결과대로 받는다');
  a.send({ t: 'gacha', n: 10 }); await sleep(200);
  check(a.all('gachares').length === 1 && me().coins === a.acc.coins - GACHA.price + (one[0].coins || 0) && !!a.all('note').find(n => /코인이 부족/.test(n.text)), '코인이 모자라면 못 뽑는다');
} finally {
  if (S) S.stop();
  await sleep(200);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
