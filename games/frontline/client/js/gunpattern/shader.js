// 총 스킨 무늬 셰이더 조립 (THREE 없이: 테스트에서도 읽는다)
//   무늬를 늘리면: TYPES 에 번호를 더하고 nature · sky · craft 중 한 곳에 갈래를 더한 뒤, shared/shop.js 의 PATTERNS 에도 이름을 더한다
import common from './common.js';
import nature from './nature.js';
import sky from './sky.js';
import craft from './craft.js';
import season from './season.js';
import critters from './critters.js';

export const TYPES = { petals: 1, grid: 2, shards: 3, waves: 4, magma: 5, aurora: 6, royal: 7, frost: 8, embers: 9, nightbloom: 10, polar: 11, circuit: 12, ink: 13, galaxy: 14, expedition: 15, sunset: 16, storm: 17, banana: 18 };
const BODIES = { ...nature, ...sky, ...craft, ...season, ...critters };
const branches = Object.entries(TYPES).map(([name, n], i) => `${i ? '\n    } else if' : '    if'} (uSkType == ${n}) {${BODIES[name]}`).join('');
export const GLSL = `${common}${branches}\n    }\n  }`;
