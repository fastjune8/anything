// 설정 창: 조작 · 화면 · 소리 · 계정. 값은 settings.js 가 저장하고, 바꾸는 즉시 적용된다.
import { settings, setSettings, resetSettings, onSettings, RANGES, ACTIONS, QUALITIES, keyOf, keyName, bind, bindable } from '../settings.js';
import { inp } from '../state.js';
import { $ } from '../util.js';
import { el, button } from './dom.js';
import { showAccount, leaveAccount, holdingRecovery } from './account.js';

const modal = $('settings'), body = $('setBody'), tabs = $('setTabs');
let tab = 'control', capturing = null;

function slider(label, key, step, fmt = v => v.toFixed(2)) {
  const [min, max] = RANGES[key], out = el('output', { text: fmt(settings[key]) });
  const input = el('input', { type: 'range', min, max, step, id: `set_${key}`, 'aria-label': label });
  input.value = String(settings[key]);
  input.oninput = () => { setSettings({ [key]: Number(input.value) }); out.textContent = fmt(settings[key]); };
  return el('div', { class: 'srow' }, el('span', { text: label }), input, out);
}
function check(label, key) {
  const input = el('input', { type: 'checkbox', id: `set_${key}` });
  input.checked = settings[key];
  input.onchange = () => setSettings({ [key]: input.checked });
  return el('label', { class: 'srow chk' }, el('span', { text: label }), input);
}
function keyList() {
  const list = el('div', { class: 'keybinds' });
  for (const [id, , label] of ACTIONS) {
    const b = button(capturing === id ? '키를 누르세요…' : keyName(keyOf(settings.keys, id)), () => { capturing = capturing === id ? null : id; render(); }, `kb${capturing === id ? ' on' : ''}`);
    b.dataset.action = id;
    list.append(el('div', {}, el('span', { text: label }), b));
  }
  return list;
}
const QUALITY_NAMES = { auto: '자동 (느리면 낮춤)', high: '높음', medium: '중간', low: '낮음 (그림자 끔)' };
const PAGES = {
  control: () => [
    slider('마우스 감도', 'sens', 0.05), slider('정조준 감도 배율', 'adsSens', 0.05), check('마우스 위아래 반전', 'invertY'), check('정조준을 누를 때마다 켜고 끄기', 'adsToggle'),
    el('h4', { text: '키 설정' }), el('p', { class: 'dim', text: '버튼을 누른 뒤 새 키를 누르세요 (Esc 취소). 다른 동작이 쓰는 키를 고르면 서로 바뀝니다. 마우스 버튼과 Enter(채팅)는 고정입니다.' }), keyList(),
  ],
  video: () => {
    const q = el('select', { id: 'set_quality', 'aria-label': '화질' }, ...QUALITIES.map(v => el('option', { value: v, text: QUALITY_NAMES[v] })));
    q.value = settings.quality; q.onchange = () => setSettings({ quality: q.value });
    const color = el('input', { type: 'color', id: 'set_crosshairColor', 'aria-label': '조준선 색' });
    color.value = settings.crosshairColor; color.oninput = () => setSettings({ crosshairColor: color.value });
    return [el('div', { class: 'srow' }, el('span', { text: '화질' }), q),
      el('div', { class: 'srow' }, el('span', { text: '조준선 색' }), color), slider('조준선 크기', 'crosshairSize', 0.1, v => `×${v.toFixed(1)}`), check('프레임(FPS)·지연 시간 표시', 'showStats')];
  },
  audio: () => [slider('전체 음량', 'volume', 0.05, v => `${Math.round(v * 100)}%`), slider('다른 사람 소리', 'otherVolume', 0.05, v => `${Math.round(v * 100)}%`)],
};

function render() {
  for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === tab);
  if (tab === 'account') { showAccount(body); return; }
  leaveAccount();
  const scroll = body.scrollTop;
  body.replaceChildren(...PAGES[tab](), button('이 창의 설정을 처음 값으로', () => { resetSettings(); render(); }, 'link'));
  body.scrollTop = scroll;
}
export function openSettings(which) {
  if (which) tab = which;
  inp.menuOpen = true; inp.keys.clear(); inp.fireHeld = inp.adsHeld = inp.board = false;
  modal.hidden = false; render();
}
export function closeSettings() {
  if (holdingRecovery()) return; // 복구 코드를 확인하기 전에는 닫지 않는다
  capturing = null; inp.menuOpen = false; modal.hidden = true; leaveAccount();
}
for (const b of tabs.children) b.onclick = () => { if (holdingRecovery()) return; tab = b.dataset.tab; capturing = null; render(); };
$('setClose').onclick = closeSettings;
modal.addEventListener('click', e => { if (e.target === modal) closeSettings(); });
$('meSettings').onclick = () => openSettings();
$('pauseSettings').onclick = () => openSettings();
$('meLogin').onclick = () => openSettings('account');

// 창이 열려 있는 동안의 키는 게임·로비에 넘기지 않는다 (capture 단계에서 먼저 받는다)
addEventListener('keydown', e => {
  if (modal.hidden) return;
  if (capturing) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code !== 'Escape' && bindable(e.code)) setSettings({ keys: bind(settings.keys, capturing, e.code) });
    capturing = null; render(); return;
  }
  if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeSettings(); return; }
  if (!modal.contains(e.target)) { e.stopImmediatePropagation(); if (e.code === 'Tab') return; e.preventDefault(); }
}, true);
modal.addEventListener('keydown', e => e.stopPropagation());

// 화면에 바로 반영되는 값
onSettings(s => {
  const root = document.documentElement.style;
  root.setProperty('--ch-color', s.crosshairColor); root.setProperty('--ch-size', String(s.crosshairSize));
});
