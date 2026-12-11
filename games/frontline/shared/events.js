// 대전 타임과 추천 모드 (content/events.json). 사람을 같은 시간·같은 모드에 모은다.
//   대전 타임 = 매일 같은 시각. 서머타임이 없는 시간대(한국 = UTC+9)를 숫자로 적는다. 자정을 넘겨도 된다 (23:00 ~ 01:00)
import data from '../content/events.json' with { type: 'json' };
import { MODES } from './modes.js';

const minutes = t => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
export const FEATURED_MODE = data.featuredMode;
export const BATTLE = data.battleTime;
const START = minutes(BATTLE.start), END = minutes(BATTLE.end);
if (!MODES[FEATURED_MODE] || !(START >= 0 && END >= 0 && START !== END) || !(BATTLE.mult >= 1 && BATTLE.mult <= 5) || !Number.isFinite(BATTLE.utcOffset) || !BATTLE.modes.every(id => MODES[id])) throw new Error('이벤트 데이터 오류 (content/events.json)');

const DAY = 86400000;
// { on, ms }: 지금 대전 타임인가 · 끝날 때까지(on) 또는 시작할 때까지 남은 ms
export function battleState(now = Date.now()) {
  const local = (((now + BATTLE.utcOffset * 3600000) % DAY) + DAY) % DAY, s = START * 60000, e = END * 60000;
  const on = s < e ? local >= s && local < e : local >= s || local < e;
  return { on, ms: ((on ? e : s) - local + DAY) % DAY };
}
// 경기 보상 배수. 빠른 매칭의 대상 모드만 (커스텀 방은 혼자 보상을 캘 수 있어 뺀다)
export const rewardMult = ({ mode, custom }, now = Date.now()) => (!custom && BATTLE.modes.includes(mode) && battleState(now).on ? BATTLE.mult : 1);
