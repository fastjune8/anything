// 정적인 HUD 오버레이를 다시 재생한다. 타이머·DOM 생성 없이 CSS가 끝낸다.
const cast = document.getElementById('skill-flash'), speed = document.getElementById('skill-speed');
const MOVEMENT = new Set(['dash', 'slash', 'backstep', 'kickback', 'sprint', 'phase']);
export function pulse(element, className) {
  if (!element) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}
export function skillFeedback(effect) { pulse(cast, 'cast'); if (MOVEMENT.has(effect)) pulse(speed, 'speed'); }
// 지속 상태의 화면 가장자리 (powers.js). once = 한 번 번쩍이는 것, s = { phase, brace, burn, armed(색) }
const state = document.getElementById('fx-state');
let shown = '';
export function setStateFx(once, s) {
  if (!state) return;
  if (once) pulse(state, once);
  if (!s) return;
  const key = `${+s.phase}${+s.brace}${+s.burn}${s.armed}`;
  if (key === shown) return;
  shown = key;
  for (const k of ['phase', 'brace', 'burn']) state.classList.toggle(k, s[k]);
  state.classList.toggle('armed', !!s.armed); state.style.setProperty('--armed', s.armed || 'transparent');
}
export function clearFeedback() { cast?.classList.remove('cast'); speed?.classList.remove('speed'); }
