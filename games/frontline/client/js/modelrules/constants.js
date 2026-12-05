// 총 모델 규칙의 이름표: 소켓·파츠·색 칸·기본 스킨

// 부착 지점 (Blender 의 빈 물체(Empty) 이름: socket_<이름>)
export const SOCKETS = {
  ads: { required: true, label: '가늠자 (정조준 때 눈이 보는 선)', color: 0xffd23a },
  muzzle: { required: true, label: '총구 끝 (총구 화염·소음기)', color: 0xff5a48 },
  hand_r: { required: true, label: '오른손 (손잡이)', color: 0x5aa9ff },
  hand_l: { required: true, label: '왼손 (총열 덮개 / 권총은 받치는 손)', color: 0x7fe0a0 },
  optic: { required: false, label: '조준경 받침 (레일 윗면)', color: 0xd18cff },
  grip: { required: false, label: '앞 손잡이 (총열 덮개 아랫면)', color: 0xffa04a },
};
// 근접 무기(칼 등)의 부착 지점. socket_tip 이 있고 socket_muzzle 이 없으면 근접 무기로 본다
export const MELEE_SOCKETS = {
  hand_r: { required: true, label: '오른손 (손잡이 — 쥐는 곳)', color: 0x5aa9ff },
  tip: { required: true, label: '날 끝 (찌르는 곳 · 공격 판정)', color: 0xff5a48 },
  hand_l: { required: false, label: '왼손 (양손 무기만)', color: 0x7fe0a0 },
};
// 모델 종류: 'gun' | 'melee'
export const modelType = scan => (scan.sockets.tip && !scan.sockets.muzzle ? 'melee' : 'gun');
export const socketsFor = type => (type === 'melee' ? MELEE_SOCKETS : SOCKETS);
export const MELEE_LEN = { min: 0.1, max: 1.6 };

// 따로 움직이거나 바뀌는 부품 (물체 이름: part_<이름>)
export const PARTS = {
  mag: '탄창 (재장전 때 빠짐, 원점 = 탄창 윗면)',
  stock: '개머리판 (파츠에 따라 크기가 바뀜, 원점 = 몸통과 붙는 곳)',
  irons: '가늠자·가늠쇠 (조준경을 달면 숨김, part_irons_앞 / part_irons_뒤 처럼 여러 개)',
  scope: '붙박이 스코프 (저격총)',
  bolt: '노리쇠·슬라이드 (나중에 동작용)',
};
// 색 칸 (Blender 재질 이름). 스킨은 이 칸들의 색만 바꾼다
export const SLOTS = {
  body: '주 색',
  body2: '보조 색 (주 색보다 조금 어둡게)',
  dark: '어두운 부분 (손잡이·레일·탄창)',
  metal: '금속 (총열·볼트)',
  accent: '포인트 (작은 표시)',
  core: '스킬 코어 (빛나는 부분)',
};
// 미리 보기용 스킨 (색 칸 → 색). 기본 = 모델에 칠한 색
export const SKINS = {
  기본: null,
  사막: { body: '#c8a878', body2: '#a88a5c', dark: '#4a4234', metal: '#5a5a55', accent: '#e8e0c8', core: '#ffb43a' },
  야간: { body: '#2c3138', body2: '#23272d', dark: '#121417', metal: '#3a3f47', accent: '#5aa9ff', core: '#5aa9ff' },
  숲: { body: '#5b6b3a', body2: '#48552e', dark: '#22261b', metal: '#3a3f37', accent: '#d8c070', core: '#9cff5a' },
  네온: { body: '#ff3fa4', body2: '#c42a7e', dark: '#1a1030', metal: '#40305a', accent: '#3af0ff', core: '#3af0ff' },
};

export const EYE = { rifle: 0.12, pistol: 0.4 }; // 정조준 때 눈과 가늠자 사이 거리 (m). socket_ads 에 eye 속성을 넣으면 그 값
export const PISTOL_LEN = 0.35;                  // 이보다 짧으면 권총으로 본다 (한 손 들기, 파츠 작게)
export const TRI = { good: 6000, max: 12000 };

export const slotOf = name => String(name || '').toLowerCase().replace(/[._]\d+$/, ''); // body.001 → body
export const keyOf = (name, prefix) => { const n = String(name || '').toLowerCase(); return n.startsWith(prefix) ? n.slice(prefix.length).replace(/[._]?\d+$/, '') : null; };
