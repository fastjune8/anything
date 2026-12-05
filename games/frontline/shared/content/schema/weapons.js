// 무기·파츠·프리팹·등록 에셋의 규격
import { bool, dict, int, list, num, obj, oneOf, opt, str } from './fields.js';

// ───────── 무기 ─────────
// 코드로 모양을 만들어 둔 기본 무기 (client/js/guns.js 의 BUILD). 이 밖의 새 무기는 등록된 모델이 있어야 한다
export const BUILTIN_GUNS = ['ar', 'mp5', 'm870', 'awm', 'm249', 'revolver', 'akimbo', 'knife', 'kunai'];
// 무기 종류 (기획 3.4 의 8종 + 특수 무기 쿠나이). 1인칭·3인칭 동작, 봇 사거리가 이 값으로 정해진다
export const WEAPON_KINDS = ['ar', 'smg', 'shotgun', 'sniper', 'melee', 'revolver', 'akimbo', 'lmg', 'kunai'];
export const WEAPON_SCHEMA = obj('무기', {
  id: str('id', { pattern: '^[a-z0-9_]+$' }), name: str('이름'), cls: str('분류'),
  kind: oneOf('종류', WEAPON_KINDS, { hint: 'ar 돌격소총, smg 기관단총, shotgun 산탄총, sniper 저격, melee 근접, revolver 리볼버, akimbo 아킴보 권총, lmg 경기관총, kunai 듀얼 쿠나이 (shared/sim/kunai.js — 탄창·연사 칸은 안 쓴다)' }),
  auto: bool('연사'), rpm: num('분당 발사 수', { min: 10, max: 2000 }),
  dmg: num('피해', { min: 1, max: 300 }), head: num('머리 배율', { min: 1, max: 5, step: 0.05 }), pellets: int('산탄 수', { min: 1, max: 20 }),
  mag: int('탄창 (근접 무기는 1)', { min: 1, max: 300 }), reload: num('재장전 (초, 한 발씩 장전이면 한 발당)', { min: 0.05, max: 10, step: 0.05 }),
  shell: bool('한 발씩 장전', opt()), bolt: bool('볼트액션', opt()), scope: bool('스코프 화면', opt()),
  hip: num('지향 사격 탄퍼짐 (도)', { min: 0, max: 15, step: 0.05 }), ads: num('정조준 탄퍼짐 (도)', { min: 0, max: 10, step: 0.01 }),
  bloom: num('연사 중 탄퍼짐 증가', { min: 0, max: 3, step: 0.01 }), bloomMax: num('탄퍼짐 증가 최대', { min: 0, max: 10, step: 0.05 }),
  recoilV: num('수직 반동', { min: 0, max: 10, step: 0.05 }), recoilH: num('수평 반동', { min: 0, max: 5, step: 0.05 }),
  adsFov: num('정조준 시야각', { min: 3, max: 90 }), adsTime: num('정조준 시간 (초)', { min: 0.05, max: 2, step: 0.01 }),
  falloff: list('거리 감쇠 [시작 m, 끝 m, 최소 배율] (없으면 null)', num('값'), opt({ nullable: true, minLen: 3, maxLen: 3 })),
  range: num('사거리 (m, 근접 무기는 닿는 거리)', { min: 1, max: 500, step: 0.1 }),
  move: num('이동 속도 배율 (기획 2.3: SMG 1.1 · 산탄 1.05 · AR 1 · 저격 0.9 · LMG 0.85)', { min: 0.5, max: 1.5, step: 0.01 }),
  draw: num('꺼내는 시간 (초) — 이 시간 동안 쏠 수 없다', { min: 0.05, max: 3, step: 0.05 }),
  sprintFire: bool('달리면서 사격 가능'), slideFire: bool('슬라이딩 중 사격 가능'),
  snd: obj('총소리', { f: num('주파수'), dur: num('길이'), vol: num('크기'), thump: num('저음'), file: str('녹음 소리 파일 (content/ 기준, 있으면 합성 대신 재생. {n} = 변형 번호)', opt()), vars: num('변형 수 ({n} 을 1..vars 로)', opt({ min: 1, max: 8, step: 1 })), pump: bool('파일에 펌프 소리가 들어 있음 (따로 내지 않는다)', opt()), reload: list('장전 소리 순서 (한 발씩 장전은 한 발마다)', obj('소리', { t: num('진행도 0~1', { min: 0, max: 1, step: 0.01 }), k: str('기계음 이름 (audio.js MECH_FILES)') }), opt()), twin: bool('두 손 무기: 장전 소리를 왼손 몫으로 조금 늦게 한 번 더', opt()) }),
  model: str('모델 (등록된 모델 id, 없으면 코드로 만든 모양)', opt({ pattern: '^[a-z0-9_]+$' })),
  skills: obj('스킬 (고를 수 있는 것)', {
    primary: list('주무기(1번)일 때', str('스킬 id'), opt()), secondary: list('보조무기(2번)일 때', str('스킬 id'), opt()),
  }, opt()),
});

// ───────── 파츠 ─────────
const STATS = ['recoilV', 'recoilH', 'hip', 'ads', 'bloom', 'adsTime', 'reload', 'draw', 'move', 'mag', 'range', 'adsFov'];
const STAT_LABELS = { recoilV: '수직 반동', recoilH: '수평 반동', hip: '지향 사격 탄퍼짐', ads: '정조준 탄퍼짐', bloom: '연사 중 탄퍼짐 증가', adsTime: '정조준 시간', reload: '재장전 시간', draw: '꺼내는 시간', move: '이동 속도', mag: '탄창 용량', range: '유효 사거리', adsFov: '정조준 시야각' };
export const PART_SCHEMA = obj('파츠', {
  id: str('id', { pattern: '^[a-z0-9_]+$' }), name: str('이름'),
  mul: dict('성능 배율 (1 보다 크면 값이 커진다)', num('배율', { min: 0.1, max: 5, step: 0.01 }), { keys: STATS, keyLabels: STAT_LABELS }),
  only: list('이 무기에만', str('무기 id'), opt()), not: list('이 무기에는 안 됨', str('무기 id'), opt()),
  quiet: bool('소음 (미니맵에 안 보임)', opt()),
});
export const PARTS_SCHEMA = obj('파츠 목록', {
  slots: list('자리', obj('자리', { id: str('id'), name: str('이름') })),
  parts: dict('자리별 파츠', list('파츠', PART_SCHEMA)),
});

// ───────── 프리팹 (맵 에디터에서 만든 물체 묶음, 클릭 한 번으로 찍는다) ─────────
// objects 는 맵의 물체와 같은 모양이고, 좌표는 묶음 가운데가 (0, 0) 이 되도록 저장한다
export const PREFAB_SCHEMA = obj('프리팹', {
  id: str('id', { pattern: '^[a-z][a-z0-9_]*$' }), name: str('이름'),
  objects: list('물체', obj('물체', {}), { custom: 'object', minLen: 1 }),
});

// ───────── 등록된 에셋 ─────────
// 스튜디오에서 검증을 통과한 것만 "데이터로 등록" 해서 게임 데이터가 참조할 수 있게 한다.
// 지금은 모델(content/models.json). 효과 에디터가 생기면 같은 모양으로 content/effects.json 을 더한다.
export const MODEL_SCHEMA = obj('등록된 모델', {
  id: str('id', { pattern: '^[a-z0-9_]+$' }), name: str('이름'),
  kind: oneOf('종류', ['gun', 'melee', 'prop'], { hint: 'gun = 총, melee = 근접 무기(칼 등), prop = 맵 물체' }),
  file: str('파일 (content/ 기준)', { pattern: '^(guns|props)/[a-z0-9_]+\\.glb$' }),
  tris: int('삼각형 수', { min: 1 }), bytes: int('파일 크기 (바이트)', { min: 1 }),
  warnings: int('등록할 때 남아 있던 확인 사항 수', { min: 0 }),
  registered: str('등록한 날 (YYYY-MM-DD)', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
});
