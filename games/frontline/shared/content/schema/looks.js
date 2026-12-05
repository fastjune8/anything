// 분위기(content/looks.json)의 규격
import { color, dict, int, list, num, obj, oneOf, opt, str } from './fields.js';
import { MATERIALS } from './map.js';

// ───────── 분위기 (content/looks.json): 빛·하늘·안개 + 재질(맵 물체 겉모습) 묶음. 맵마다 하나를 고른다 ─────────
export const MAT_STYLES = ['classic', 'plain', 'cleanPanel', 'panel', 'blocks', 'corrugated', 'crate', 'planks', 'plate', 'stripe', 'ground', 'bag'];
export const LOOK_MATERIALS = ['ground', ...MATERIALS];
export const MAT_PRESET_IDS = ['concrete', 'metal', 'paintedMetal', 'wood', 'fabric', 'glass', 'plastic', 'ground'];
const MAT_LOOK = obj('재질', {
  style: oneOf('무늬', MAT_STYLES, { hint: 'classic = 예전 사실적 무늬, panel = 칠한 패널, blocks = 큰 블록, corrugated = 골판 금속, crate = 상자, planks = 판자, plate = 금속판, stripe = 띠, bag = 모래주머니 한 개, ground = 땅' }),
  base: color('바탕 색', opt()), line: color('선·이음새 색', opt()), accent: color('포인트 색', opt()), trim: color('아래 띠 색 (패널)', opt()),
  cells: int('패널 칸 수 (한 장 안에)', opt({ min: 1, max: 8 })), rows: int('블록 줄 수', opt({ min: 1, max: 16 })), cols: int('블록 칸 수', opt({ min: 1, max: 8 })),
  grime: num('때·얼룩 (0~1)', opt({ min: 0, max: 1, step: 0.05 })),
  tile: num('무늬 한 장 크기 (m, 0 = 면마다 한 장)', { min: 0, max: 40, step: 0.1 }),
  rough: num('거칠기 (0 = 매끈, 1 = 거침)', { min: 0, max: 1, step: 0.01 }), metal: num('금속성', opt({ min: 0, max: 1, step: 0.01 })),
  bump: num('요철', { min: 0, max: 2, step: 0.05 }),
  preset: oneOf('물성 프리셋 (없으면 재질 이름으로)', MAT_PRESET_IDS, opt({ hint: 'concrete, metal, paintedMetal, wood, fabric, glass, plastic, ground' })),
});
export const LOOK_SCHEMA = obj('분위기', {
  id: str('id', { pattern: '^[a-z0-9_]+$' }), name: str('이름'),
  exposure: num('밝기 (노출)', { min: 0.2, max: 2, step: 0.01 }),
  sun: obj('해', { elev: num('높이 (도)', { min: 2, max: 90, step: 1 }), azim: num('방위 (도)', { min: 0, max: 360, step: 1 }), color: color('색'), intensity: num('세기', { min: 0, max: 10, step: 0.1 }) }),
  sky: obj('하늘', { turbidity: num('뿌연 정도', { min: 0, max: 20, step: 0.1 }), rayleigh: num('푸른 정도', { min: 0, max: 4, step: 0.05 }), mie: num('햇무리 크기', { min: 0, max: 0.1, step: 0.001 }), mieG: num('햇무리 집중', { min: 0, max: 0.999, step: 0.01 }) }),
  fill: obj('그늘 빛 (하늘·땅 반사)', { sky: color('위쪽 (그늘 색)'), ground: color('아래쪽 (땅 반사)'), intensity: num('세기', { min: 0, max: 5, step: 0.05 }) }),
  fog: obj('안개', { color: color('색'), density: num('짙기', { min: 0, max: 0.03, step: 0.0005 }) }),
  env: num('주변 반사 세기', { min: 0, max: 3, step: 0.05 }),
  envGround: num('주변 반사의 아래쪽 (땅빛) 세기, 0 = 하늘 셰이더 그대로', opt({ min: 0, max: 10, step: 0.05 })),
  tone: oneOf('톤 매핑', ['aces', 'agx', 'neutral'], opt({ hint: 'aces = 기본(대비 강함), agx = 부드러운 하이라이트, neutral = 재질 색을 가장 그대로' })),
  indoor: obj('실내 (지붕 있는 시각 모델 안)', { ambient: num('그늘 빛 남기는 비율', { min: 0, max: 1, step: 0.05 }), color: color('등 색'), intensity: num('등 세기', { min: 0, max: 5, step: 0.05 }) }, opt()),
  hills: color('먼 산 색'), leaves: list('나뭇잎 색', color('색'), { minLen: 1, maxLen: 6 }),
  materials: dict('재질', MAT_LOOK, { keys: LOOK_MATERIALS }),
});
