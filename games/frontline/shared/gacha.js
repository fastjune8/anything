// 스킨 뽑기(빠칭코식) 규칙. 서버와 클라이언트 공용 (확률 표시와 실제 뽑기가 같은 표를 쓴다). 값·확률은 content/gacha.json
//  - 코인 전용이다. 코인은 돈으로 팔지 않으므로 이 뽑기에는 현금이 들어가지 않는다
//  - 한 번 돌리면 꽝 · 코인 · 스킨 중 하나. 중복 스킨은 등급별 코인을 돌려받는다
//  - 피버: 영웅 이상이 나오면 다음 fever 번은 꽝·코인 없이 스킨만 나온다 (피버 중에 다시 걸리지는 않는다)
//  - 천장: pity.epic 번째까지 영웅 이상이 없으면 영웅 이상, pity.legendary 번째까지 전설 이상이 없으면 전설 이상이 확정된다
import data from '../content/gacha.json' with { type: 'json' };
import { SHOP_SKINS } from './shop.js';

export const GACHA = data;
const tierOf = s => (s.paint ? 'paint' : s.rarity);
// 등급별 후보. 배틀패스·유료·헌정 스킨은 나오지 않는다
export const POOLS = new Map(data.tiers.map(t => [t.id, [...SHOP_SKINS.values()].filter(s => !s.season && !s.cash && !s.tribute && tierOf(s) === t.id).map(s => s.id)]));
const RANK = Object.fromEntries(data.tiers.map((t, i) => [t.id, i]));

{
  const total = data.tiers.reduce((n, t) => n + t.rate, 0);
  if (Math.abs(total - 100) > 1e-9) throw new Error(`뽑기 데이터 오류 (content/gacha.json): 확률의 합이 ${total}`);
  for (const t of data.tiers) if (t.id !== 'miss' && t.id !== 'coin' && !POOLS.get(t.id).length) throw new Error(`뽑기 데이터 오류 (content/gacha.json): ${t.id} 에 해당하는 스킨이 없습니다`);
}

// 한 번 돌리기. state = { epic, legendary: 그 등급 이상이 안 나온 횟수, fever: 남은 피버 횟수 } (이 함수가 고친다). rand = [0, 1) 난수
export function rollGacha(state, rand) {
  const inFever = state.fever > 0;
  const floor = state.legendary + 1 >= data.pity.legendary ? RANK.legendary : state.epic + 1 >= data.pity.epic ? RANK.epic : inFever ? RANK.paint : 0;
  const tiers = data.tiers.slice(floor);
  let x = rand() * tiers.reduce((n, t) => n + t.rate, 0);
  const tier = tiers.find(t => (x -= t.rate) < 0) || tiers[tiers.length - 1];
  const big = RANK[tier.id] >= RANK.epic;
  state.epic = big ? 0 : state.epic + 1;
  state.legendary = RANK[tier.id] >= RANK.legendary ? 0 : state.legendary + 1;
  state.fever = inFever ? state.fever - 1 : big ? data.fever : 0;
  const out = { tier: tier.id, inFever, fever: state.fever };
  if (tier.id === 'coin') out.coins = tier.coins;
  else if (tier.id !== 'miss') { const pool = POOLS.get(tier.id); out.id = pool[Math.floor(rand() * pool.length)]; out.refund = tier.refund; }
  return out;
}
