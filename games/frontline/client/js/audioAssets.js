// 음원 경로 매핑. content/ 기준 상대 경로. null은 프로시저럴만 사용.
const BRIGHT = new Set(['magout', 'magin', 'bolt', 'boltback', 'boltfwd', 'cylload', 'beltin', 'shell']);
const M = k => `sounds/mech_${k}_v_${BRIGHT.has(k) ? 4 : 3}.wav`;
export const MECH_FILES = {
  magout: M('magout'), magin: M('magin'), bolt: M('bolt'), boltback: M('boltback'), boltfwd: M('boltfwd'), slide: M('slide'),
  cylopen: M('cylopen'), eject: M('eject'), cylload: M('cylload'), cylclose: M('cylclose'), hammer: M('hammer'),
  coveropen: M('coveropen'), coverclose: M('coverclose'), beltin: M('beltin'),
  shell: M('shell'), pump: 'sounds/sg_pump_v_1.wav', dry: M('dry'), draw: M('draw'),
};
// 총기별 단계음. 기존 스킨의 reloadSounds 타이밍도 같은 무기 id로 선택한다.
const bank = (id, kinds) => Object.fromEntries(kinds.split(' ').map(k => [k, `sounds/arsenal_v3/${id}_${k}.wav`]));
export const WEAPON_MECH_FILES = {
  ar: bank('ar', 'magout magin boltback boltfwd'),
  mp5: bank('mp5', 'magout magin boltback boltfwd'),
  m870: bank('m870', 'shell pump'),
  awm: bank('awm', 'magout magin boltback boltfwd bolt'),
  revolver: bank('revolver', 'cylopen eject cylload cylclose hammer magout magin boltback boltfwd'),
  akimbo: bank('akimbo', 'magout magin slide'),
  m249: bank('m249', 'coveropen magout magin beltin coverclose boltback boltfwd'),
};
// 장전 소리 순서가 없는 무기의 기본값
export const RELOAD_SOUNDS = [{ t: 0.15, k: 'magout' }, { t: 0.62, k: 'magin' }, { t: 0.88, k: 'bolt' }];

// 총성은 content/weapons.json의 snd.file / snd.vars에서 선택한다.
// 추가 파일을 사용하려면 아래 null을 sounds/파일명.ogg 등으로 바꾼다.
export const FEEDBACK_FILES = { hit: null, headshot: null, skill: null };
export const SKILL_FILES = { dash: null, phase: null, rail: null, flame: null, slash: null, backstep: null, adrenaline: null, grapple: null, stealth: null, shove: null, fanning: null, kunai: null };
