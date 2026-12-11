// 우편 보상의 종류. 보내기(server/admin.js)·지급(server/lobby/mail.js)·화면(client/js/lobby/mail.js)이 같은 규칙을 쓴다
import { BANNERS } from './banners.js';
import { SHOP_SKINS, skinName } from './shop.js';

export const TITLE_MAX = 60, BODY_MAX = 1000, COINS_MAX = 100000;
export function validReward(r) {
  if (r?.type === 'coins') return Number.isInteger(r.amount) && r.amount > 0 && r.amount <= COINS_MAX;
  if (r?.type === 'banner') return BANNERS.has(r.id) && !BANNERS.get(r.id).free;
  return r?.type === 'skin' && SHOP_SKINS.has(r.id);
}
export const mailRewardName = r => (r.type === 'coins' ? `◆ ${r.amount.toLocaleString('ko-KR')} 코인` : r.type === 'banner' ? `${BANNERS.get(r.id)?.name || r.id} 배너` : `${skinName(r.id)} 스킨`);
