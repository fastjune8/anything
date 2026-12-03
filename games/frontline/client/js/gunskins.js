// 총기 스킨 색: 모두가 쓰는 기본 프리셋(modelrules.js SKINS) + 상점 스킨(content/shop.json)
import { SKINS } from './modelrules.js';
import { SHOP_SKINS } from '/shared/shop.js';

export const skinPalette = key => (SHOP_SKINS.has(key) ? SHOP_SKINS.get(key).colors : Object.hasOwn(SKINS, key) ? SKINS[key] : null);
