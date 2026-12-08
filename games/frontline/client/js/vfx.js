// 게임의 효과 재생: content/effects.json 의 효과를 전장 장면에 그린다 (실행기는 effects.js — 스튜디오 효과 에디터와 같다).
//   쓰는 곳(EFFECT_HOOKS, shared/content/schema.js)의 id 와 같은 효과가 있으면 그 순간에 재생하고, 없으면 false (부르는 쪽은 예전 코드 효과)
import list from '/content/effects.json' with { type: 'json' };
import { createEffects } from './effects.js';
import { createSkillVfx } from './skillVfx.js';
import { createPowerVfx } from './powerfx.js';
import { createSigVfx } from './sigfx.js';
import { isAlly } from './state.js';
import { scene } from './scene.js';

const byId = new Map(list.map(e => [e.id, e]));
export const vfx = createEffects(scene);
// id 효과를 pos(Vector3)에서. o = { dir, scale }. 반환: 재생했는가
export function playFx(id, pos, o) { const d = byId.get(id); if (!d) return false; vfx.play(d, pos, o); return true; }

// 스킬은 고정 풀: 피아 색은 로컬 팀을 기준으로 결정 (개인전의 다른 사람은 적).
export const skillVfx = createSkillVfx(scene);
// 큰 스킬(레일건·화염·난사·단검·잔상…)의 연출
export const powerVfx = createPowerVfx(scene);
const OWN_LOOK = new Set(['barrage', 'hookknife', 'brace', 'phase', 'slug', 'railgun', 'incendiary', 'roulette']); // 연출이 powerfx.js 에 따로 있다
export function playSkillFx(effect, pos, dir, team, self = false, scale = 1, length = 3) {
  if (OWN_LOOK.has(effect)) return false;
  return skillVfx.play(effect, pos, dir, self || isAlly(team), scale, length);
}
// 스킬마다 다른 시그니처 연출 (sigfx.js — 발로란트 요원 스킬 참고). 전용 연출이 없는 스킬(쿠나이)은 공용 연출로.
export const sigVfx = createSigVfx(scene, powerVfx);
// o = { pos(가슴), dir, team, self, id, on, dur, dist, at(out) → 발 위치 }
export function castSkillFx(effect, o) {
  if (sigVfx.cast(effect, o)) return true;
  return playSkillFx(effect, o.pos, o.dir, o.team, o.self);
}
