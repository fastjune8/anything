// 3인칭·1인칭 애니메이션이 함께 쓰는 상태·섞기·왼손 IK·탄창 따라가기
import * as THREE from 'three';
import { reachGrip } from '../charik.js';
import { hasClip } from '../gunanim.js';

export const RIFLE_WEAPONS = new Set(['ar']); // 1인칭에서 팔 모델 클립이 총을 드는 무기 (지금은 기본 돌격소총만)
export const holdsGun = w => w.kind !== 'melee' && w.kind !== 'kunai'; // 3인칭: 총을 두 손으로 드는 무기 (라이플 상체 자세)
export const gunAnimated = g => !!(g && g.clips && (hasClip(g, 'reload') || hasClip(g, 'reload_shell'))); // 총 모델에 장전 동작이 있다

export const DIRS = ['f', 'r', 'b', 'l'];          // 진행 방향 순서 (각도 0, 90, 180, 270°: 앞, 오른쪽, 뒤, 왼쪽)
export const ease = (w, target, dt, tau) => w + (target - w) * (1 - Math.exp(-dt / tau));
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
export const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);

// 재장전 중 탄창이 왼손을 따라가는 구간 (클립 길이 대비, animation_spec.md RELOAD_EVENTS)
const MAG = { grab: 0.24, drop: 0.36, fresh: 0.46, seat: 0.68 };

// 매 프레임 채우는 상태
export function newCharState() {
  return {
    fwd: 0, side: 0,      // 몸 기준 수평 속도 (m/s): 앞 +, 오른쪽 +
    air: false, vy: 0,    // 공중인가, 세로 속도
    ads: 0, sprint: false,
    slide: false, crouch: false, stunned: false, // visual state from the same local/server movement flags
    rifle: false,         // 라이플 클립을 쓰는 무기를 들었나
    reloadF: null,        // 재장전 진행도 0~1 (아니면 null)
    shell: false,         // 지금 장전이 한 발씩(산탄총)인가
    endF: null,           // 한 발씩 장전이 끝난 뒤 마무리 동작 진행도 0~1
    meleeCut: 0,         // 0 horizontal, 1 vertical; supplied by the melee simulation event
    firePrep: null,       // accepted revolver preparation progress, before an actual shot
    shots: 0,             // 쏜 횟수 (늘어나면 반동을 재생)
    pitch: 0,             // 시선 위아래 (rad, 위 +)
    alive: true,
  };
}

// 4방향 가중치: 진행 각도(앞 0, 오른쪽 +)를 이웃한 두 방향으로 나눈다
export function dirWeights(fwd, side, out) {
  let a = Math.atan2(side, fwd); if (a < 0) a += Math.PI * 2;
  const s = a / (Math.PI / 2), i = Math.floor(s) % 4, t = s - Math.floor(s);
  for (const d of DIRS) out[d] = 0;
  out[DIRS[i]] = 1 - t; out[DIRS[(i + 1) % 4]] += t;
  return out;
}

export function action(mixer, clip, additive = false) {
  if (!clip) return null;
  const a = mixer.clipAction(clip);
  if (additive) a.blendMode = THREE.AdditiveAnimationBlendMode;
  a.play(); a.setEffectiveTimeScale(0); a.setEffectiveWeight(0); a.weight = 0;
  return a;
}
export function setW(a, w) { if (a) a.setEffectiveWeight(w); }
export function setT(a, t) { if (a) a.time = Math.max(0, Math.min(t, a.getClip().duration - 1e-4)); }
export function setPhase(a, ph) { if (a) a.time = (ph % 1) * a.getClip().duration; }

// 총을 오른손 그립 뼈에 붙인다 (규칙: 총의 socket_hand_r = 그립, 총 축 그대로)
export function attachGun(gun, grip) {
  grip.add(gun.group);
  gun.group.position.set(0, -(gun.gripY ?? -0.085), -(gun.gripZ ?? 0));
  gun.group.quaternion.identity();
}

// three.js PropertyMixer 는 섞인 값이 지난 프레임과 같으면 뼈에 다시 쓰지 않는다.
// post() 가 뼈를 고친 채로 남으면 다음 보정이 그 위에 겹쳐 쌓이므로, 믹서를 돌리기 전에 지난 믹서 결과로 되돌린다.
export function saveMix(st, bones) {
  if (!st.list) { st.list = [...bones.values()]; st.q = st.list.map(b => b.quaternion.clone()); }
  for (let i = 0; i < st.list.length; i++) st.q[i].copy(st.list[i].quaternion);
}
export function restoreMix(st) {
  if (!st.list) return;
  for (let i = 0; i < st.list.length; i++) st.list[i].quaternion.copy(st.q[i]);
}

// 왼손 IK 를 가중치 w 로: 클립 자세와 IK 자세를 섞는다 (재장전 시작·끝에 손이 튀지 않게)
const IK_BONES = ['LeftShoulder', 'LeftUpperArm', 'LeftForeArm', 'LeftHand'];
export function blendedLeftIK(B, gripName, gripWorld, pole, w, dt, limits = {}, slide = null) {
  if (w <= 0.001) return;
  const bones = IK_BONES.map(n => B.get(n)).filter(Boolean);
  const before = bones.map(b => b.quaternion.clone());
  reachGrip('Left', B, gripName, gripWorld, pole, slide, { ...limits, dt });
  if (w < 0.999) bones.forEach((b, i) => { b.quaternion.copy(before[i].slerp(b.quaternion, w)); b.updateMatrixWorld(true); });
}

// 탄창 따라가기: 재장전 진행도 f 에 맞춰 총의 탄창(gun.mag)을 왼손 그립으로 옮기거나 숨기거나 되돌린다
export function magFollow(st, gun, leftGrip, f) {
  const mag = gun && gun.mag;
  if (!mag || !leftGrip) return;
  if (st.magRest === undefined) { st.magRest = mag.position.clone(); st.magQ = mag.quaternion.clone(); st.magOff = null; }
  const inHand = f !== null && ((f >= MAG.grab && f < MAG.drop) || (f >= MAG.fresh && f < MAG.seat));
  const hidden = f !== null && f >= MAG.drop && f < MAG.fresh;
  if (f === null || f < MAG.grab) st.magOff = null;
  mag.visible = !hidden;
  if (!inHand) { if (gun.magRest) mag.position.copy(gun.magRest); else mag.position.copy(st.magRest); mag.quaternion.copy(st.magQ); return; }
  mag.parent.updateMatrixWorld(true); leftGrip.updateMatrixWorld(true);
  if (!st.magOff) { // 잡는 순간: 손 기준 탄창 위치를 기억한다
    if (gun.magRest) mag.position.copy(gun.magRest);
    mag.quaternion.copy(st.magQ); mag.updateMatrixWorld(true);
    st.magOff = _m.copy(leftGrip.matrixWorld).invert().multiply(mag.matrixWorld).clone();
  }
  _m.multiplyMatrices(leftGrip.matrixWorld, st.magOff);
  _m2.copy(mag.parent.matrixWorld).invert().multiply(_m);
  _m2.decompose(mag.position, mag.quaternion, _v);
}
