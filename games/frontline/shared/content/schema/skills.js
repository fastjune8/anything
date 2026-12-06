// 스킬(content/skills.json)의 규격
import { int, num, obj, oneOf, opt, str } from './fields.js';

// ───────── 스킬 (content/skills.json) ─────────
// effect = 코드(shared/sim/abilities.js)에 있는 동작. type: active = Q/E 로 쓴다, passive = 그 무기를 든 동안 늘 켜짐
export const SKILL_EFFECTS = {
  adrenaline: '공격 속도 증가', sprint: '달리며 사격', dash: '대쉬', burst: '점사 (켜고 끄기)',
  overheat: '과열', momentum: '이동 속도 → 연사 속도', phase: '위상 질주 (무적 질주)', binary: '두 발 동시 발사 (켜고 끄기)',
  charge: '차지 샷', shove: '넉백 (다음 사격)', kickback: '반동 이동', slug: '슬러그 (다음 사격)', incendiary: '화염 부채꼴 (다음 사격)',
  backstep: '백스텝', grapple: '그래플', railgun: '벽·사람 관통 (다음 사격)', stealth: '투명화', slash: '돌진 베기', hookknife: '단검 투척 (끌어오기)',
  fanning: '패닝 (연속 발사)', bang: '헤드샷 강화', roulette: '러시안 룰렛', fastreload: '빠른 재장전', bleed: '출혈', barrage: '난사 (360도)',
  brace: '자세고정 (켜고 끄기)', launcher: '유탄 모드',
  kunai: '쿠나이 모드 능력 (기동: 앵커로 끌려감 · 설치: 와이어)',
};
export const SKILL_NUMS = {
  cd: num('쿨타임 (초)', opt({ min: 0.5, max: 120, step: 0.5 })), dur: num('지속 시간 (초)', opt({ min: 0.05, max: 30, step: 0.05 })),
  rate: num('공격 속도 증가 (0.4 = +40%)', opt({ min: 0, max: 3, step: 0.05 })),
  heat: num('한 발에 오르는 열 (0~1)', opt({ min: 0.001, max: 1, step: 0.005 })), cool: num('초당 식는 열', opt({ min: 0.05, max: 5, step: 0.05 })),
  coolDelay: num('쏘기를 멈추고 식기 시작할 때까지 (초)', opt({ min: 0, max: 5, step: 0.05 })),
  bonus: num('피해 증가 (0.4 = +40%)', opt({ min: 0, max: 3, step: 0.05 })), mul: num('배율', opt({ min: 0.05, max: 5, step: 0.05 })),
  live: int('실탄 칸 수', opt({ min: 1, max: 20 })), dmg: num('피해', opt({ min: 1, max: 300, step: 1 })),
  radius: num('폭발 반경 (m)', opt({ min: 0.5, max: 20, step: 0.5 })), speed: num('속도 (m/s)', opt({ min: 5, max: 120, step: 1 })),
  dist: num('이동 거리 (m)', opt({ min: 0.5, max: 30, step: 0.5 })), range: num('거리 (m)', opt({ min: 0.5, max: 250, step: 0.5 })),
  wait: num('기다리는 시간 (초)', opt({ min: 0.5, max: 60, step: 0.5 })), angle: num('부채꼴 반각 (도)', opt({ min: 5, max: 90, step: 1 })),
  pause: num('점사 사이 쉬는 시간 (초)', opt({ min: 0.05, max: 2, step: 0.01 })), burn: num('불타는 시간 (초)', opt({ min: 0.1, max: 10, step: 0.1 })),
  steady: num('탄퍼짐 배율', opt({ min: 0.05, max: 1, step: 0.05 })), recoil: num('반동 배율', opt({ min: 0, max: 1, step: 0.05 })),
  force: num('세기 (m/s)', opt({ min: 0.5, max: 40, step: 0.5 })), stun: num('넘어지는 시간 (초)', opt({ min: 0.05, max: 5, step: 0.05 })),
  pull: num('끌어오는 최대 거리 (m)', opt({ min: 1, max: 30, step: 0.5 })),
  shots: int('발사 수', opt({ min: 1, max: 20 })), gap: num('발사 간격 (초)', opt({ min: 0.02, max: 1, step: 0.01 })),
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
  adrenaline: ['cd', 'dur', 'rate'], sprint: [], dash: ['cd', 'dist', 'dur'], burst: ['cd', 'shots', 'gap', 'pause'],
  overheat: ['heat', 'cool', 'coolDelay', 'bonus'], momentum: ['bonus', 'speed'], phase: ['cd', 'dur', 'mul'], binary: ['cd', 'shots', 'spread'],
  charge: ['wait', 'bonus'], shove: ['cd', 'dur', 'force', 'stun'], kickback: ['force'], slug: ['cd', 'dur', 'dmg', 'range', 'spread'],
  incendiary: ['cd', 'dur', 'dmg', 'range', 'angle', 'dps', 'burn'], backstep: ['cd', 'dur', 'force', 'mul'], grapple: ['cd', 'range', 'dur', 'speed'],
  railgun: ['cd', 'dur', 'range'], stealth: ['cd', 'dur', 'range'], slash: ['cd', 'dist', 'dur', 'dmg', 'mul'],
  hookknife: ['cd', 'dmg', 'speed', 'range', 'pull', 'wait', 'stun'], fanning: ['cd', 'shots', 'gap', 'spread'], bang: ['mul'], roulette: ['cd', 'live', 'bonus'],
  fastreload: ['mul'], bleed: ['hits', 'wait', 'dur', 'dps'], barrage: ['cd', 'dur', 'radius', 'dmg', 'shots'], brace: ['cd', 'mul', 'steady', 'recoil'],
  launcher: ['cd', 'dur', 'dmg', 'radius', 'speed', 'gap'], kunai: ['cd'],
};
export const PASSIVE_EFFECTS = ['sprint', 'overheat', 'momentum', 'charge', 'kickback', 'bang', 'fastreload', 'bleed'];
