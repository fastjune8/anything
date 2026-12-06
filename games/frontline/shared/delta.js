// 바뀐 값만 보내기 (내 캐릭터 상태 `me`: 60개 넘는 값 중 tick 마다 바뀌는 것은 몇 개뿐). 서버가 diff, 브라우저가 apply.
//   WebSocket 은 순서대로 빠짐없이 오므로 직전에 보낸 것과의 차이만 보내면 된다. 처음 한 번은 전체를 보낸다.
//   차이의 모양: 값 = 그대로 바꿈 · [값] = 객체·배열을 통째로 바꿈 · { 키: 차이 } = 안쪽만 바꿈
const SCALE = 1e6; // 소수 6자리면 1마이크로미터 — 예측 보정에 영향이 없다
// 반올림해도 되는 값 (위치·속도·시선처럼 조금 어긋나도 티가 안 나는 것)만 줄인다. 나머지는 그대로 보낸다:
//   발사 간격·장전 같은 타이머는 "0 이하" 를 tick 경계에서 판단해서, 반올림하면 브라우저의 보정 계산이 서버와 한 tick 어긋난다
//   (연사가 점사처럼 끊겨 들리고 보였다)
const ROUNDED = new Set(['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'h', 'stepOff', 'bloom', 'adsT']);
const isTree = v => v !== null && typeof v === 'object';
const sameShape = (a, b) => {
  if (!isTree(a) || !isTree(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(x => Object.hasOwn(b, x));
};

// 보낼 모양의 복사본 (JSON 으로 옮겼을 때와 같게: 숫자는 반올림, 없는 값은 뺀다)
export function snapshot(v, key) {
  if (typeof v === 'number') return !Number.isFinite(v) ? null : ROUNDED.has(key) ? Math.round(v * SCALE) / SCALE : v;
  if (!isTree(v)) return v;
  if (Array.isArray(v)) return v.map(x => (x === undefined ? null : snapshot(x, key)));
  const out = {};
  for (const k in v) if (v[k] !== undefined && typeof v[k] !== 'function') out[k] = snapshot(v[k], k);
  return out;
}
// 같은 모양인 두 snapshot 의 차이. 같으면 null
export function diff(prev, next) {
  let out = null;
  for (const k in next) {
    const a = prev[k], b = next[k];
    if (a === b) continue;
    let d;
    if (sameShape(a, b)) { d = diff(a, b); if (!d) continue; } else d = isTree(b) ? [b] : b;
    (out || (out = {}))[k] = d;
  }
  return out;
}
export function apply(target, patch) {
  for (const k in patch) {
    const d = patch[k];
    if (Array.isArray(d)) target[k] = d[0];
    else if (isTree(d)) apply(target[k], d);
    else target[k] = d;
  }
  return target;
}
