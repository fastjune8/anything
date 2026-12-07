// 소리: 효과음 재생기와 "위치 기준 소리 크기/좌우" 계산
import { Sfx } from './audio.js';
import { MECH_FILES, WEAPON_MECH_FILES, RELOAD_SOUNDS, FEEDBACK_FILES, SKILL_FILES, HIT_FILES } from './audioAssets.js';
import { me } from './state.js';
import { clamp } from './util.js';
import { settings } from './settings.js';
import { WEAPONS } from '/shared/weapons.js';
import { register } from './diagnostics.js';

export const sfx = new Sfx();
// 첫 입력 때 파일을 프리로드한다. 로딩 중인 첫 발도 합성 폴백으로 즉시 반응한다.
const _init = sfx.init.bind(sfx);
sfx.init = () => {
  _init();
  for (const w of WEAPONS) if (w.snd && w.snd.file) sfx.preload(w.snd.file, w.snd.vars || 1);
  for (const bank of Object.values(WEAPON_MECH_FILES)) for (const f of Object.values(bank)) sfx.preload(f);
  for (const f of HIT_FILES) sfx.preload(f);
  for (const f of [...Object.values(MECH_FILES), ...Object.values(FEEDBACK_FILES), ...Object.values(SKILL_FILES)]) sfx.preload(f);
};
sfx.bindUnlock(document);
register('audio', () => sfx.stats()); // 진단(?diag · window.__diag())에 소리 상태를 보인다
// 근접 휘두르기·쿠나이 던지기: 무기의 녹음 소리, 없으면 바람 소리 합성
export function swingSound(w, vol = 1, pan = 0, whoosh = 1) {
  if (!(w && w.snd && sfx.play(w.snd.file, w.snd.vol * 1.6 * vol, pan, { vars: w.snd.vars || 1, jitter: 0.08 }))) sfx.whoosh(pan, whoosh);
}

// 소리가 난 위치 → 거리, 좌우 방향(pan), 감쇠(att)
export function audioAt(pos) {
  const dx = pos.x - me.pos.x, dz = pos.z - me.pos.z, dist = Math.hypot(dx, dz, pos.y - me.pos.y);
  const right = dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw);
  return { dist, pan: dist > 0.5 ? clamp(right / dist, -1, 1) * 0.85 : 0, att: 1 / (1 + dist / 9) };
}

// 다른 사람이 낸 소리는 거리 감쇠에 더해 이만큼 줄인다 (설정 '다른 사람 소리' 100% 기준)
const OTHERS = 0.7;
// k = 줄이는 배율 (거리 감쇠를 소리 쪽에서 하는 것에 곱한다), att = 거리 감쇠까지 곱한 크기
export function otherAt(pos) {
  const a = audioAt(pos), k = OTHERS * settings.otherVolume;
  return { ...a, k, att: a.att * k };
}

// 장전 소리: 진행도 f 까지 지난 소리를 낸다. i = 이미 낸 개수 → 새 개수를 돌려준다. total = 이번 장전 길이(초)
//   twin(아킴보): 왼손 총이 같은 동작을 조금 늦게 하므로 한 번 더 (진행도 0.035 늦게, 왼쪽에서)
export function reloadSound(w, f, i, total, vol = 1, pan = 0, group = 'reload:self') {
  const list = (w.snd && w.snd.reload) || (w.shell ? [{ t: 0.72, k: 'shell' }] : RELOAD_SOUNDS);
  while (i < list.length && f >= list[i].t) {
    const e = list[i++];
    sfx.withVoice(group, null, () => {
      sfx.mech(e.k, vol, w.snd && w.snd.twin ? pan + 0.2 : pan, 0, w.id);
      if (w.snd && w.snd.twin) sfx.mech(e.k, vol * 0.8, pan - 0.2, 0.035 * (1 - e.t) * total, w.id);
    });
  }
  return i;
}
// 다른 사람의 장전: 받은 순간에 순서 전체를 미리 예약한다 (진행도 → 시간)
export function reloadSoundAll(w, total, vol, pan, group, pos) {
  sfx.stopGroup(group);
  sfx.withVoice(group, pos, () => {
    const list = (w.snd && w.snd.reload) || (w.shell ? [{ t: 0.72, k: 'shell' }] : RELOAD_SOUNDS);
    for (const e of list) {
      sfx.mech(e.k, vol, pan, e.t * total, w.id);
      if (w.snd && w.snd.twin) sfx.mech(e.k, vol * 0.8, pan, (e.t + 0.035 * (1 - e.t)) * total, w.id);
    }
  });
}
