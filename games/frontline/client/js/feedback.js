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
// 시그니처 스킬의 1인칭 화면 (sigfx.js 와 짝). s = { adren, stealth, heat(0~1), over, mom(0~1), sprint, charge, bleed } — null 이면 모두 끈다
//   once = 한 번 재생하는 것: vent(과열 증기) · bang(헤드샷 별) · unveil(스텔스 풀림) · snap(빠른 재장전) · slash(칼날)
const sig = document.getElementById('fx-sig');
let sigKey = '', sigHeat = -1, sigMom = -1;
const ONCE = ['vent', 'bang', 'unveil', 'snap', 'slash'];
export function sigPulse(once) { if (!sig) return; for (const k of ONCE) if (k !== once) sig.classList.remove(k); pulse(sig, once); }
export function setSigScreen(s) {
  if (!sig) return;
  s = s || {};
  const key = ['adren', 'stealth', 'over', 'sprint', 'charge', 'bleed'].map(k => +!!s[k]).join('');
  if (key !== sigKey) { sigKey = key; for (const k of ['adren', 'stealth', 'over', 'sprint', 'charge', 'bleed']) sig.classList.toggle(k, !!s[k]); }
  const heat = Math.round((s.heat || 0) * 20) / 20, mom = Math.round((s.mom || 0) * 20) / 20;
  if (heat !== sigHeat) { sigHeat = heat; sig.style.setProperty('--heat', heat); }
  if (mom !== sigMom) { sigMom = mom; sig.style.setProperty('--mom', mom); }
}
export function clearFeedback() { cast?.classList.remove('cast'); speed?.classList.remove('speed'); for (const k of ONCE) sig?.classList.remove(k); setSigScreen(null); }
