// 음원 경로 매핑. content/ 기준 상대 경로. null은 프로시저럴만 사용.
const BRIGHT = new Set(['magout', 'magin', 'bolt', 'boltback', 'boltfwd', 'cylload', 'beltin', 'shell']);
const M = k => `sounds/mech_${k}_v_${BRIGHT.has(k) ? 4 : 3}.wav`;
export const MECH_FILES = {
  magout: M('magout'), magin: M('magin'), bolt: M('bolt'), boltback: M('boltback'), boltfwd: M('boltfwd'), slide: M('slide'),
  cylopen: M('cylopen'), eject: M('eject'), cylload: M('cylload'), cylclose: M('cylclose'), hammer: M('hammer'),
  coveropen: M('coveropen'), coverclose: M('coverclose'), beltin: M('beltin'),
  shell: M('shell'), pump: 'sounds/sg_pump_v_1.wav', dry: M('dry'), draw: M('draw'),
};
// 장전 소리 순서가 없는 무기의 기본값
export const RELOAD_SOUNDS = [{ t: 0.15, k: 'magout' }, { t: 0.62, k: 'magin' }, { t: 0.88, k: 'bolt' }];

// 총성은 기존 content/weapons.json의 snd.file / snd.vars를 유지한다.
// 추가 파일을 사용하려면 아래 null을 sounds/파일명.ogg 등으로 바꾼다.
export const FEEDBACK_FILES = { hit: null, headshot: null, skill: null };
export const SKILL_FILES = { dash: null, roll: null, slash: null, backstep: null, adrenaline: null, grapple: null, grenade: null, stealth: null, shove: null, fanning: null, kunai: null };
