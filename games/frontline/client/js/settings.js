// 설정값: 이 브라우저에 저장한다 (계정이 아니라 기기의 취향). 순수 모듈 — 화면(settingsmenu.js)과 쓰는 쪽(입력·화질·소리)이 함께 읽는다
const KEY = 'fd_settings';

export const DEFAULTS = Object.freeze({
  sens: 1, adsSens: 1, invertY: false, adsToggle: false,
  quality: 'auto', crosshairColor: '#ffffff', crosshairSize: 1, showStats: false,
  volume: 0.6, otherVolume: 1, keys: {},
});
export const RANGES = { sens: [0.1, 5], adsSens: [0.2, 2], crosshairSize: [0.5, 2.5], volume: [0, 1], otherVolume: [0, 1.5] };
export const QUALITIES = ['auto', 'high', 'medium', 'low'];

// 바꿀 수 있는 키. 가운데 값(코드)은 게임 코드가 읽는 '정해진 이름'이기도 하다: 다른 키로 바꾸면 input.js 가 그 이름으로 번역한다
export const ACTIONS = [
  ['forward', 'KeyW', '앞으로'], ['back', 'KeyS', '뒤로'], ['left', 'KeyA', '왼쪽'], ['right', 'KeyD', '오른쪽'],
  ['sprint', 'ShiftLeft', '달리기'], ['jump', 'Space', '점프'], ['crouch', 'KeyC', '앉기 / 슬라이딩'], ['reload', 'KeyR', '재장전'],
  ['ads', 'KeyT', '정조준 (키)'], ['skill1', 'KeyQ', '스킬 1'], ['skill2', 'KeyE', '스킬 2'], ['slot1', 'Digit1', '주무기'], ['slot2', 'Digit2', '보조무기'],
  ['mode', 'KeyX', '쿠나이 모드'], ['node', 'KeyF', '쿠나이 핀 노드'], ['map', 'KeyM', '전술 지도'], ['view', 'KeyV', '3인칭 보기'], ['board', 'Tab', '점수판'],
];
const RESERVED = /^(Escape|Enter|NumpadEnter|F\d+|Meta(Left|Right)|ContextMenu)$/;
export const bindable = code => typeof code === 'string' && code !== '' && code.length < 24 && !RESERVED.test(code);

const clampNum = (v, [lo, hi], d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
export function clean(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, out = { ...DEFAULTS, keys: {} };
  for (const k of Object.keys(RANGES)) out[k] = clampNum(r[k], RANGES[k], DEFAULTS[k]);
  for (const k of ['invertY', 'adsToggle', 'showStats']) out[k] = r[k] === true;
  if (QUALITIES.includes(r.quality)) out.quality = r.quality;
  if (/^#[0-9a-f]{6}$/i.test(r.crosshairColor)) out.crosshairColor = r.crosshairColor;
  for (const [id, def] of ACTIONS) { const c = r.keys?.[id]; if (bindable(c) && c !== def) out.keys[id] = c; }
  return out;
}

export const keyOf = (keys, id) => keys[id] || ACTIONS.find(a => a[0] === id)[1];
// id 에 code 를 정한다. 다른 동작이 쓰던 키면 서로 맞바꾼다
export function bind(keys, id, code) {
  const next = { ...keys }, old = keyOf(keys, id);
  const other = ACTIONS.find(([o]) => o !== id && keyOf(keys, o) === code);
  next[id] = code;
  if (other) next[other[0]] = old;
  for (const [a, def] of ACTIONS) if (next[a] === def) delete next[a];
  return next;
}
// 누른 키 → 게임이 읽는 이름. null = 지금은 아무 동작도 아닌 키 (기본 자리를 다른 키에 넘겨준 경우)
export function translate(keys, code) {
  for (const [id, def] of ACTIONS) if (keyOf(keys, id) === code) return def;
  return ACTIONS.some(a => a[1] === code) ? null : code;
}
const NAMES = { Space: 'Space', ShiftLeft: '왼쪽 Shift', ShiftRight: '오른쪽 Shift', ControlLeft: '왼쪽 Ctrl', ControlRight: '오른쪽 Ctrl', AltLeft: '왼쪽 Alt', AltRight: '오른쪽 Alt', Tab: 'Tab', CapsLock: 'Caps Lock', Backquote: '`', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export const keyName = code => NAMES[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, '숫자판 ');

// ───── 저장 ─────
const store = typeof localStorage !== 'undefined' ? localStorage : null;
function load() {
  let saved = null;
  try { saved = JSON.parse(store?.getItem(KEY)); } catch { /* 깨진 값 */ }
  if (!saved && store) { // 설정 창이 생기기 전의 감도·음량
    const sens = Number(store.getItem('fd_sens')), volume = store.getItem('fd_vol');
    saved = { ...(sens ? { sens } : {}), ...(volume !== null ? { volume: Number(volume) } : {}) };
  }
  return clean(saved);
}
export const settings = load();
const listeners = [];
// fn 은 등록하자마자 한 번, 그 뒤로는 바뀔 때마다 불린다
export function onSettings(fn) { listeners.push(fn); fn(settings); }
export function setSettings(patch) {
  Object.assign(settings, clean({ ...settings, ...patch }));
  try { store?.setItem(KEY, JSON.stringify(settings)); } catch { /* 저장 불가면 이번 접속만 */ }
  for (const fn of listeners) fn(settings);
}
export const resetSettings = () => setSettings({ ...DEFAULTS, keys: {} });
