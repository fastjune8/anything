// 맵·거점의 규격
import { bool, color, list, num, obj, oneOf, opt, point, str } from './fields.js';

// ───────── 맵 ─────────
export const MATERIALS = ['concrete', 'concreteDark', 'brick', 'container', 'crate', 'wood', 'sandbag', 'metal', 'barrel'];
const X = num('x (m)', { step: 0.1 }), Z = num('z (m)', { step: 0.1 });
const AXIS = oneOf('방향', ['x', 'z'], { hint: 'x = 동서로 길게, z = 남북으로 길게' });
const OPENING = obj('구멍', { at: num('위치 (벽을 따라 절대 좌표)', { step: 0.1 }), w: num('너비', { min: 0.5, max: 10, step: 0.1 }), type: oneOf('종류', ['door', 'window']) });
const OPENINGS = list('문·창문', OPENING, opt());
const Y = num('바닥 높이 (m, 공중·2층에 놓기)', opt({ min: -2, max: 60, step: 0.1 }));
const DIR = oneOf('오르는 방향', ['n', 's', 'e', 'w'], { hint: 'n = 북 z+, s = 남 z−, e = 동 x+, w = 서 x−' });
const sideOpenings = label => list(label, OPENING, opt());

// 모든 물체에 공통인 칸
export const COMMON_FIELDS = {
  rot: oneOf('회전 (도)', [0, 90, 180, 270], opt()),
  sym: bool('반대편에도 배치 (맵 중심 대칭)', opt()),
  replacedBy: str('눈에 보이는 모양을 대신할 시각 모델 id', opt({ hint: '충돌은 이 물체 그대로. 이 물체의 박스들이 그 모델의 선택 상자(asset 의 w·d) 안에 있어야 한다. 모델을 못 불러오면 박스가 보인다' })),
};

// 물체 종류별 칸. 순서 = 에디터에 보이는 순서. label = 에디터 목록에 보일 이름
export const OBJECT_SCHEMAS = {
  box: { label: '박스', fields: {
    x: X, z: Z, y: num('바닥 높이', opt({ min: 0, step: 0.1 })),
    w: num('너비 (x)', { min: 0.05, max: 300, step: 0.1 }), h: num('높이', { min: 0.05, max: 40, step: 0.1 }), d: num('깊이 (z)', { min: 0.05, max: 300, step: 0.1 }),
    mat: oneOf('재질', MATERIALS), tint: color('색', opt()), fit: bool('텍스처를 면 하나에 맞춤', opt()),
    shape: oneOf('모양', ['cyl','beam'], opt({ hint: 'cyl = 원기둥, beam = 경사진 원형 가로대' })), noCollide: bool('충돌 없음', opt()), invisible: bool('안 보임 (충돌만)', opt()), noImpact: bool('피격 흔적 없음', opt()),
    noRaycast: bool('광선 통과 (이동 충돌 유지)', opt()),
    rayOnly: bool('피격 판정만 (이동 통과)', opt()),
    glass: bool('파괴 가능한 유리창', opt()),
    beam: obj('원형 가로대', {dx:num('양 끝 x 차이'),dy:num('양 끝 y 차이'),dz:num('양 끝 z 차이'),r:num('반지름',{min:.001}),scaleXZ:num('수평 배율',{min:.001})},opt()),
  } },
  wall: { label: '벽', fields: {
    axis: AXIS, at: num('고정 좌표 (axis 가 x 면 z 값)', { step: 0.1 }), from: num('시작', { step: 0.1 }), to: num('끝', { step: 0.1 }),
    h: num('높이', { min: 0.3, max: 20, step: 0.1 }), t: num('두께', opt({ min: 0.1, max: 3, step: 0.05 })), mat: oneOf('재질', MATERIALS), ops: OPENINGS, y: Y,
    plain: bool('건축 장식 없음 (틀·기단·머리돌·기둥)', opt()), face: oneOf('장식 면 (비우면 양쪽)', ['+', '-'], opt({ hint: '+ = axis 가 x 면 z+ 쪽, z 면 x+ 쪽. 한쪽만 보이는 바깥 벽에 쓴다' })),
  } },
  asset: { label: '시각 모델 (.glb)', fields: {
    id: str('모델 id (content/assets/<id>.glb)'), x: X, z: Z, y: Y,
    w: num('선택 상자 너비 (x) — 에디터에서 집는 용도', opt({ min: 0.5, max: 300, step: 0.1 })), d: num('선택 상자 깊이 (z)', opt({ min: 0.5, max: 300, step: 0.1 })), h: num('선택 상자 높이', opt({ min: 0.5, max: 60, step: 0.1 })),
    s: num('크기 배율', opt({ min: 0.1, max: 10, step: 0.05 })), shadow: oneOf('그림자', ['all', 'none'], opt({ hint: 'none = 이 모델은 그림자를 던지지 않는다 (받기는 한다). 모델 안의 NS_ 로 시작하는 메쉬는 항상 던지지 않는다' })),
  } },
  building: { label: '건물', fields: {
    x: X, z: Z, w: num('너비 (x)', { min: 2, max: 100, step: 0.1 }), d: num('깊이 (z)', { min: 2, max: 100, step: 0.1 }), h: num('높이', { min: 1, max: 20, step: 0.1 }),
    mat: oneOf('재질', MATERIALS), roof: bool('지붕', opt()), y: Y, plain: bool('건축 장식 없음 (틀·기단·모서리·지붕 띠)', opt()),
    ops: obj('문·창문 (위치 = 벽을 따라가는 절대 좌표)', { n: sideOpenings('북쪽 벽 (z+)'), s: sideOpenings('남쪽 벽 (z−)'), e: sideOpenings('동쪽 벽 (x+)'), w: sideOpenings('서쪽 벽 (x−)') }, opt()),
  } },
  container: { label: '컨테이너', fields: { x: X, z: Z, axis: AXIS, tint: color('색', opt()), y: num('바닥 높이 (2단 = 2.59)', opt({ min: 0, step: 0.01 })) } },
  crate: { label: '상자', fields: { x: X, z: Z, s: num('크기', opt({ min: 0.3, max: 4, step: 0.1 })), y: num('바닥 높이', opt({ min: 0, step: 0.1 })) } },
  sandbags: { label: '모래주머니', fields: { x: X, z: Z, axis: AXIS, len: num('길이', opt({ min: 0.5, max: 20, step: 0.1 })), h: num('높이', opt({ min: 0.3, max: 2, step: 0.05 })), y: Y } },
  barrier: { label: '콘크리트 방벽', fields: { x: X, z: Z, axis: AXIS, y: Y } },
  barrel: { label: '드럼통', fields: { x: X, z: Z, tint: color('색', opt()), y: Y } },
  tower: { label: '감시탑', fields: { x: X, z: Z, y: Y } },
  tree: { label: '나무', fields: { x: X, z: Z, s: num('크기', opt({ min: 0.3, max: 3, step: 0.05 })) } },
  // 높이 요소
  ramp: { label: '경사로', fields: {
    x: X, z: Z, y: Y, dir: DIR, len: num('길이 (오르는 방향)', { min: 1, max: 60, step: 0.5 }), w: num('폭', { min: 0.5, max: 30, step: 0.5 }),
    h: num('오르는 높이', { min: 0.2, max: 20, step: 0.1 }), mat: oneOf('재질', MATERIALS),
  } },
  stairs: { label: '계단', fields: {
    x: X, z: Z, y: Y, dir: DIR, len: num('길이 (오르는 방향)', { min: 0.5, max: 40, step: 0.5 }), w: num('폭', { min: 0.5, max: 20, step: 0.5 }),
    h: num('오르는 높이 (한 단 0.3m 이하로 나눈다)', { min: 0.2, max: 20, step: 0.1 }), mat: oneOf('재질', MATERIALS),
  } },
  platform: { label: '발판', fields: {
    x: X, z: Z, y: num('윗면 높이 (m)', { min: 0.2, max: 60, step: 0.1 }), w: num('너비 (x)', { min: 0.5, max: 100, step: 0.5 }), d: num('깊이 (z)', { min: 0.5, max: 100, step: 0.5 }),
    t: num('두께', opt({ min: 0.1, max: 2, step: 0.05 })), mat: oneOf('재질', MATERIALS), pillars: bool('기둥', opt()), base: num('기둥 바닥 높이', opt({ min: 0, max: 60, step: 0.1 })),
  } },
};

export const ZONE = obj('거점', { height: num('점령 유효 높이', opt({ min: 1, max: 20 })), below: num('바닥 아래 허용 높이', opt({ min: 0, max: 1 })), id: str('id'), name: str('이름', opt()), x: X, z: Z, r: num('반지름', { min: 1, max: 30, step: 0.5 }), y: num('바닥 높이 (m)', opt({ min: 0, max: 40, step: 0.1 })) });

export const MAP_SCHEMA = obj('맵', {
  id: str('id', { pattern: '^[a-z0-9_]+$', hint: '영문 소문자·숫자·_ (파일 이름이 된다)' }),
  name: str('이름'),
  presentation: obj('환경 연출', { enclosed: bool('밀폐 실내', opt()), theme: oneOf('테마', ['courtyard', 'aster', 'shiftcore']), revision: num('건축 버전', opt({ min: 1, max: 2 })), scale: num('원본 대비 수평 크기', { min: 0.7, max: 1 }) }, opt()),
  half: num('맵 절반 크기 (m)', { min: 10, max: 250 }),
  spawns: obj('스폰 지점', {
    ffa: list('개인전 스폰', point('지점'), { minLen: 2 }),
    team: list('팀 스폰 [0팀, 1팀]', list('팀', point('지점'), { minLen: 1 }), opt({ minLen: 2, maxLen: 2 })),
  }),
  zones: list('거점', ZONE, opt()),
  look: str('분위기 (content/looks.json 의 id, 비우면 첫 번째)', opt()),
  objects: list('물체', obj('물체', {}), { custom: 'object' }),
});
