// 게임 규칙 값의 지문: 서버와 브라우저가 "지금 메모리에 든" 스킬·무기·모드 값이 같은지 비교한다 (서버·브라우저 공용).
//   서버가 옛 설정을 들고 있거나(재시작 안 됨), 열려 있던 화면이 옛 값을 들고 있으면 지문이 다르다 → server/diag.js, client/js/diagnostics.js
//   두 쪽이 같은 JSON 을 읽으므로 같은 값이면 글자도 같다. 암호용이 아니라 빠른 비교용 (FNV-1a 32비트).
import { SKILLS } from './skills.js';
import { WEAPONS } from './weapons.js';
import { MODES } from './modes.js';

export function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
// { all, skills, weapons, modes } — all 이 다르면 parts 중 어느 것이 다른지 본다
export function simFingerprint(data = { skills: SKILLS, weapons: WEAPONS, modes: MODES }) {
  const parts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fnv(JSON.stringify(v))]));
  return { all: fnv(Object.values(parts).join(',')), ...parts };
}
// 다른 부분의 이름들 (같으면 빈 목록)
export const fingerprintDiff = (a, b) => (!a || !b ? ['(지문 없음)'] : Object.keys(a).filter(k => k !== 'all' && a[k] !== b[k]));
