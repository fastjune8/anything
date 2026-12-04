// 설정값 규칙 (client/js/settings.js 는 DOM 없이도 돈다)
import { clean, bind, translate, keyOf, DEFAULTS } from '../client/js/settings.js';
import { check, failed } from './helpers.mjs';

console.log('[설정값]');
const c = clean({ sens: 99, fov: 90, volume: 'x', quality: 'ultra', crosshairColor: 'red', invertY: 'yes', keys: { forward: 'Escape', jump: 'KeyJ', nothing: 'KeyP', back: 'KeyS' } });
check(c.sens === 5 && c.volume === DEFAULTS.volume && !('fov' in c) && c.quality === 'auto' && c.crosshairColor === '#ffffff' && c.invertY === false, '범위를 벗어난 값·깨진 값은 정리');
check(JSON.stringify(c.keys) === '{"jump":"KeyJ"}', '쓸 수 없는 키 · 없는 동작 · 기본과 같은 값은 저장하지 않는다');
let k = bind({}, 'forward', 'KeyI');
check(translate(k, 'KeyI') === 'KeyW' && translate(k, 'KeyW') === null && translate(k, 'KeyS') === 'KeyS', '바꾼 키는 원래 이름으로, 비운 키는 아무것도 아님');
k = bind({}, 'reload', 'KeyQ');
check(keyOf(k, 'reload') === 'KeyQ' && keyOf(k, 'skill1') === 'KeyR', '다른 동작이 쓰는 키는 맞바꾼다');
check(Object.keys(bind(k, 'reload', 'KeyR')).length === 0, '되돌리면 둘 다 기본값');
check(translate({}, 'ControlLeft') === 'ControlLeft' && translate({ crouch: 'ControlLeft' }, 'ControlLeft') === 'KeyC', '목록에 없는 키는 그대로, 지정하면 그 동작');
process.exit(failed() ? 1 : 0);
