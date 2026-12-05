// 게임 모드의 규격
import { int, list, num, obj, oneOf, opt, str } from './fields.js';

// ───────── 모드 ─────────
export const RULES = ['domination', 'deathmatch']; // server/game/modes/ 에 있는 규칙
export const MODE_SCHEMA = obj('모드', {
  id: str('id', { pattern: '^[a-z0-9_]+$' }), name: str('이름 (로비 카드)'), desc: str('설명 (로비 카드)'),
  map: str('기본 맵 id'), mapPool: list('맵 풀 (경기마다 이 중 무작위로 하나, 직전 맵은 제외. 비우면 기본 맵만)', str('맵 id'), opt({ minLen: 1 })), rules: oneOf('점수·승리 규칙', RULES, { hint: 'domination = 거점 점령전, deathmatch = 킬이 점수' }),
  max: int('방 최대 인원 (사람 + 봇)', { min: 2, max: 16 }), fill: int('봇으로 채울 인원', { min: 0, max: 16 }),
  teams: oneOf('팀 수', [0, 2], { hint: '0 = 개인전' }), goal: int('승리 점수 (킬 또는 거점 점수)', { min: 1, max: 1000 }),
  minutes: num('제한 시간 (분)', { min: 1, max: 30, step: 0.5 }),
  respawn: num('부활 대기 (초)', { min: 0.5, max: 30, step: 0.5 }),
  spawn: oneOf('리스폰 방식', ['team', 'dynamic'], { hint: 'team = 팀별 고정 스폰, dynamic = 적·아군·목표를 보고 고른다' }),
  dom: obj('점령전 설정', {
    capture: num('혼자 점령하는 시간 (초)', { min: 1, max: 60, step: 0.5 }),
    speedup: list('인원별 점령 속도 배율 [1명, 2명, 3명, …]', num('배율', { min: 0.1, max: 5, step: 0.05 }), { minLen: 1, maxLen: 8 }),
    scoreRate: num('거점 하나가 1초에 만드는 점수', { min: 0.01, max: 10, step: 0.01 }),
    height: num('거점 바닥에서 이 높이까지 안으로 친다 (m)', { min: 1, max: 20, step: 0.5 }),
    overtimeMax: num('연장전 최대 (초, 넘으면 무승부)', { min: 10, max: 900, step: 10 }),
  }, opt()),
});
