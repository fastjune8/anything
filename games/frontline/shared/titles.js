// 업적과 칭호. 업적은 계정 전적(stats)·레벨에서 그때그때 계산한다 — 따로 저장하지 않아 예전 전적도 바로 인정된다.
//   업적을 채우면 그 칭호를 달 수 있다. 저장하는 것은 단 칭호의 id(a.title) 하나뿐이고, 달 수 있는지는 서버가 다시 확인한다.
const heads = s => Object.values(s.weapons || {}).reduce((n, w) => n + (w.heads || 0), 0);
const T = (id, title, desc, goal, value) => ({ id, title, desc, goal, value });

export const TITLES = [
  T('tt_rookie', '신병', '경기 1판 마치기', 1, p => p.stats.matches),
  T('tt_regular', '단골', '경기 50판 마치기', 50, p => p.stats.matches),
  T('tt_winner', '승리자', '10번 승리', 10, p => p.stats.wins),
  T('tt_conqueror', '정복자', '100번 승리', 100, p => p.stats.wins),
  T('tt_hunter', '사냥꾼', '누적 100킬', 100, p => p.stats.kills),
  T('tt_reaper', '사신', '누적 1,000킬', 1000, p => p.stats.kills),
  T('tt_headhunter', '헤드헌터', '누적 헤드샷 100번', 100, p => heads(p.stats)),
  T('tt_support', '든든한 동료', '누적 어시스트 100번', 100, p => p.stats.assists),
  T('tt_flag', '점령 전문가', '거점 점령 50번', 50, p => p.stats.caps),
  T('tt_streak', '연승가', '5연승', 5, p => p.stats.bestStreak || 0),
  T('tt_ace', '에이스', '한 경기에서 20킬', 20, p => p.stats.bestKills || 0),
  T('tt_veteran', '베테랑', '레벨 30 달성', 30, p => p.level),
];
const BY_ID = new Map(TITLES.map(t => [t.id, t]));

// p = { stats, level } (서버의 계정, 브라우저의 내 정보 둘 다 된다)
export const progressOf = (t, p) => Math.min(t.goal, t.value(p) || 0);
export const unlocked = (id, p) => { const t = BY_ID.get(id); return !!t && progressOf(t, p) >= t.goal; };
export const titleText = id => BY_ID.get(id)?.title || '';
