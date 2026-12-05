// 스킬(content/skills.json)의 규격
import { int, num, obj, oneOf, opt, str } from './fields.js';

// ───────── 스킬 (content/skills.json) ─────────
// effect = 코드(shared/sim/abilities.js)에 있는 동작. type: active = Q/E 로 쓴다, passive = 그 무기를 든 동안 늘 켜짐
export const SKILL_EFFECTS = {
  adrenaline: '공격 속도 증가', sprint: '달리며 사격', grenade: '유탄', dash: '대쉬', overheat: '과열', charge: '차지 샷', shove: '넉백 (다음 사격)',
  kickback: '반동 이동', backstep: '백스텝', grapple: '그래플', caliber: '관통', stealth: '투명화', slash: '돌진 베기', quickdraw: '퀵드로우',
  fanning: '패닝 (연속 발사)', roll: '구르기 (무적)', bang: '헤드샷 강화', fastreload: '빠른 재장전', bleed: '출혈',
  kunai: '쿠나이 모드 능력 (기동: 앵커로 끌려감 · 설치: 와이어)',
};
export const SKILL_NUMS = {
  cd: num('쿨타임 (초)', opt({ min: 0.5, max: 120, step: 0.5 })), dur: num('지속 시간 (초)', opt({ min: 0.05, max: 30, step: 0.05 })),
  rate: num('공격 속도 증가 (0.4 = +40%)', opt({ min: 0, max: 3, step: 0.05 })),
  heat: num('한 발에 오르는 열 (0~1)', opt({ min: 0.001, max: 1, step: 0.005 })), cool: num('초당 식는 열', opt({ min: 0.05, max: 5, step: 0.05 })),
  coolDelay: num('쏘기를 멈추고 식기 시작할 때까지 (초)', opt({ min: 0, max: 5, step: 0.05 })),
  bonus: num('피해 증가 (0.4 = +40%)', opt({ min: 0, max: 3, step: 0.05 })), mul: num('배율', opt({ min: 0.05, max: 5, step: 0.05 })),
  charges: int('충전 수', opt({ min: 1, max: 10 })), dmg: num('피해', opt({ min: 1, max: 300, step: 1 })),
  radius: num('폭발 반경 (m)', opt({ min: 0.5, max: 20, step: 0.5 })), speed: num('속도 (m/s)', opt({ min: 5, max: 120, step: 1 })),
  dist: num('이동 거리 (m)', opt({ min: 0.5, max: 30, step: 0.5 })), range: num('거리 (m)', opt({ min: 0.5, max: 100, step: 0.5 })),
  wait: num('기다리는 시간 (초)', opt({ min: 0.5, max: 60, step: 0.5 })), close: num('가까운 거리 (m)', opt({ min: 0.5, max: 50, step: 0.5 })),
  force: num('세기 (m/s)', opt({ min: 0.5, max: 40, step: 0.5 })), stun: num('넘어지는 시간 (초)', opt({ min: 0.05, max: 5, step: 0.05 })),
  pierce: int('관통 수', opt({ min: 1, max: 10 })), shots: int('발사 수', opt({ min: 1, max: 20 })), gap: num('발사 간격 (초)', opt({ min: 0.02, max: 1, step: 0.01 })),
  spread: num('추가 탄퍼짐 (도)', opt({ min: 0, max: 20, step: 0.1 })), hits: int('명중 횟수', opt({ min: 1, max: 20 })), dps: num('초당 피해', opt({ min: 1, max: 100, step: 1 })),
};
export const SKILL_SCHEMA = obj('스킬', {
  id: str('id', { pattern: '^[a-z][a-z0-9_]*$' }), name: str('이름'),
  type: oneOf('종류', ['active', 'passive'], { hint: 'active = Q/E 로 사용, passive = 늘 켜짐' }),
  effect: oneOf('효과 (코드에 있는 것)', Object.keys(SKILL_EFFECTS)),
  desc: str('설명 (로비에 보인다)'),
  ...SKILL_NUMS,
  secondary: obj('보조무기(2번) 자리일 때 바뀌는 값', SKILL_NUMS, opt()),
});
// 효과마다 꼭 있어야 하는 수치
export const SKILL_NEEDS = {
  adrenaline: ['cd', 'dur', 'rate'], sprint: [], grenade: ['cd', 'charges', 'dmg', 'radius', 'speed'], dash: ['cd', 'dist', 'dur'],
  overheat: ['heat', 'cool', 'coolDelay', 'bonus'], charge: ['wait', 'bonus'], shove: ['cd', 'dur', 'force', 'stun'], kickback: ['force'],
  backstep: ['cd', 'dur', 'force', 'mul'], grapple: ['cd', 'range', 'dur', 'speed'], caliber: ['pierce', 'mul'], stealth: ['cd', 'dur', 'range'],
  slash: ['cd', 'dist', 'dur', 'dmg', 'mul'], quickdraw: ['wait', 'bonus', 'close', 'mul'], fanning: ['cd', 'shots', 'gap', 'spread'],
  roll: ['cd', 'dist', 'dur'], bang: ['mul'], fastreload: ['mul'], bleed: ['hits', 'wait', 'dur', 'dps'], kunai: ['cd'],
};
export const PASSIVE_EFFECTS = ['sprint', 'overheat', 'charge', 'kickback', 'caliber', 'quickdraw', 'bang', 'fastreload', 'bleed'];
