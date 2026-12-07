// 키보드·마우스 입력. 상태(inp)에 기록만 하고, 실제 반응은 predict.js 가 1/60초마다 cmd 로 만든다.
//   이동 WASD · 달리기 Shift · 슬라이딩/앉기 C(또는 Ctrl) · 점프 Space · 사격 좌클릭 · 정조준 우클릭/T · 재장전 R
//   무기 1·2·휠 · 스킬 Q(주무기 자리)·E(보조무기 자리) · 전술 지도 M · 점수판 Tab · 채팅 Enter
//   듀얼 쿠나이: 좌클릭 왼손 · 우클릭 오른손 (던지기/회수) · R 둘 다 회수 · X 기동/설치 모드 전환 · F 핀 노드
import { canvas, camera } from './scene.js';
import { closeChat, openChat } from './chat.js';
import { sfx } from './sfx.js';
import { NEEDS_HELD, skillReady } from '/shared/sim/abilities.js';
import { me, wp, inp, game, PITCH_MAX } from './state.js';
import { $, DEG, BASE_FOV, NOLOCK, clamp, lerp, params } from './util.js';
import { setDisplay } from './dom.js';
import { lookDiag } from './lookdiag.js';
import { createMouseFilter } from './mousefilter.js';
import { settings, onSettings, translate } from './settings.js';

export const isActive = () => game.joined && game.matchState === 'playing' && !inp.chatOpen && !inp.menuOpen && (NOLOCK || document.pointerLockElement === canvas);
// Windows 의 Chrome·Edge 는 포인터 락일 때 커서를 화면 중앙으로 되돌리는 방식(warp)으로 이동량을 계산하는데, 고폴링 마우스에서 가끔 큰 값(movementX 스파이크)을 한 번씩 만든다
//   → 시점이 한 프레임에 수십 도 튄다. unadjustedMovement(원시 입력)는 이 계산을 쓰지 않고 OS 마우스 가속("포인터 정확도 향상")도 없다.
//   Mac 은 이 문제가 없고 가속을 끄면 마우스 느낌이 바뀌므로 Windows 에서만 쓴다. 주소에 ?unadj=0/1 로 강제할 수 있다. 지원하지 않는 브라우저면 예전 방식으로 대체한다
const UNADJ = params.has('unadj') ? params.get('unadj') !== '0' : /Windows/i.test(navigator.userAgent);
function lock() {
  if (!game.joined || game.matchState !== 'playing') return;
  sfx.init();
  const plain = () => { try { const q = canvas.requestPointerLock?.(); if (q && q.catch) q.catch(() => {}); } catch { /* 락을 못 걸어도 다시 클릭하면 된다 */ } };
  if (!UNADJ) { plain(); return; }
  let p;
  try { p = canvas.requestPointerLock?.({ unadjustedMovement: true }); } catch { plain(); return; } // 옵션을 모르는 브라우저
  if (p && p.catch) p.catch(e => { if (lookDiag) console.info('[debuglook] unadjustedMovement 실패 → 기본 방식', e?.name); plain(); });
  else if (!p) plain();
}

// 경기에 막 들어왔을 때: 방금 누른 "입장" 클릭의 권한이 남아 있으면 바로 마우스를 잡는다 (일시정지 창을 띄우지 않고 시작).
//   브라우저가 거절하면(오래 기다린 매칭 등) false → 호출한 쪽이 "클릭해서 시작" 안내를 띄운다
const ask = o => { try { return Promise.resolve(canvas.requestPointerLock?.(o)); } catch (e) { return Promise.reject(e); } };
export function grabPointer() {
  if (document.pointerLockElement === canvas) return Promise.resolve(true);
  return (UNADJ ? ask({ unadjustedMovement: true }).catch(() => ask()) : ask()).then(() => true, () => false);
}

// 손에 들어야 쓰는 스킬은 그 무기를 꺼낸다 (다 꺼내면 시뮬레이션이 바로 발동한다)
function pressSkill(slot) {
  inp.skillPress[slot] = true;
  const sk = me.lo[slot] && me.lo[slot].skill;
  if (sk && NEEDS_HELD.has(sk.effect) && me.alive && skillReady(me.ps, me.lo, slot)) inp.wantSlot = slot;
}
const mouseFilter = createMouseFilter();
let frameAt = 0; // 마지막 화면 프레임 시각 (화면이 멈췄었는지 필터가 본다)
const noteFrame = t => { frameAt = t; requestAnimationFrame(noteFrame); };
requestAnimationFrame(noteFrame);
document.addEventListener('pointerlockchange', () => {
  const on = document.pointerLockElement === canvas;
  if (on) mouseFilter.onLock();
  if (game.joined) setDisplay($('pause'), !on && game.matchState === 'playing', 'flex');
  if (!on) { inp.keys.clear(); inp.fireHeld = inp.adsHeld = false; if (inp.chatOpen) closeChat(); }
});
$('pause').addEventListener('click', e => { if (!e.target.closest('.pinfo, button')) lock(); });
canvas.addEventListener('click', () => { if (game.joined && !isActive()) lock(); });

// 아래의 키 이름은 '기본 배치의 코드'다. 설정에서 바꾼 키는 translate 가 이 이름으로 바꿔 준다
const GAME_KEYS = ['Space', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyR', 'KeyQ', 'KeyE', 'KeyT', 'KeyM', 'KeyX', 'KeyF', 'ControlLeft'];
addEventListener('keydown', e => {
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && isActive()) { e.preventDefault(); openChat(); return; }
  if (!game.joined || inp.menuOpen) return;
  const code = translate(settings.keys, e.code);
  if (code === 'Tab') { e.preventDefault(); inp.board = true; }
  if (!isActive()) return;
  if (GAME_KEYS.includes(code) || e.code === 'Tab') e.preventDefault();
  if (e.repeat || !code) return;
  if (code === 'KeyT' && settings.adsToggle) { inp.adsHeld = !inp.adsHeld; return; }
  inp.keys.add(code);
  if (code === 'KeyR') inp.reloadPress = true;
  else if (code === 'Digit1') inp.wantSlot = 0;
  else if (code === 'Digit2') inp.wantSlot = 1;
  else if (code === 'KeyQ') pressSkill(0);
  else if (code === 'KeyE') pressSkill(1);
  else if (code === 'KeyX') inp.modePress = true; // 쿠나이 모드 전환
  else if (code === 'KeyF') inp.nodePress = true; // 쿠나이 핀 노드
  else if (code === 'KeyM') inp.tactical = !inp.tactical; // 전술 지도 (게임은 멈추지 않는다)
});
addEventListener('keyup', e => { const code = translate(settings.keys, e.code); if (code) inp.keys.delete(code); if (code === 'Tab') inp.board = false; });
addEventListener('blur', () => { inp.keys.clear(); inp.fireHeld = inp.adsHeld = false; inp.board = false; });
addEventListener('mousedown', e => {
  if (!isActive()) return;
  if (e.button === 0) inp.fireHeld = true;
  else if (e.button === 2) inp.adsHeld = !settings.adsToggle || !inp.adsHeld;
});
addEventListener('mouseup', e => { if (e.button === 0) inp.fireHeld = false; else if (e.button === 2 && !settings.adsToggle) inp.adsHeld = false; });
addEventListener('contextmenu', e => { if (game.joined) e.preventDefault(); });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas || !me.alive || inp.chatOpen) return;
  const [dx, dy, dropped] = mouseFilter.apply(e.movementX, e.movementY, e.timeStamp, performance.now() - frameAt); // 고립된 스파이크·락 직후 이벤트는 버린다 (mousefilter.js)
  // 시야가 좁아지면(정조준·스코프) 그만큼 느리게. 평소 시야각에서는 감도 값 그대로, 정조준 중에는 정조준 감도 배율
  const k = 0.0022 * settings.sens * lerp(1, settings.adsSens, wp.adsT) * Math.tan(camera.fov * DEG / 2) / Math.tan(BASE_FOV * DEG / 2);
  if (lookDiag) lookDiag.mouse(e, dx, dy, k, dropped);
  if (dropped) return;
  me.yaw -= dx * k;
  me.pitch = clamp(me.pitch - dy * k * (settings.invertY ? -1 : 1), -PITCH_MAX, PITCH_MAX);
  inp.mdx += dx; inp.mdy += dy;
});
let wheelAt = 0;
addEventListener('wheel', e => {
  if (!isActive()) return;
  const now = performance.now(); if (now - wheelAt < 120) return; wheelAt = now;
  inp.wantSlot = 1 - inp.wantSlot;
}, { passive: true });

onSettings(s => sfx.setVolume(s.volume));
