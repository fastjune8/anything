// 정적인 HUD 오버레이를 다시 재생한다. 타이머·DOM 생성 없이 CSS가 끝낸다.
const cast = document.getElementById('skill-flash'), speed = document.getElementById('skill-speed');
const MOVEMENT = new Set(['dash', 'roll', 'slash', 'backstep', 'kickback', 'sprint']);
export function pulse(element, className) {
  if (!element) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}
export function skillFeedback(effect) { pulse(cast, 'cast'); if (MOVEMENT.has(effect)) pulse(speed, 'speed'); }
export function clearFeedback() { cast?.classList.remove('cast'); speed?.classList.remove('speed'); }
