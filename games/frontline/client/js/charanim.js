// 캐릭터 애니메이션 컨트롤러 (3인칭 전신 · 1인칭 팔). 게임 상태 → 클립 가중치·시간.
//   구조 (docs/ARCHITECTURE.md "캐릭터 애니메이션"):
//     CharState      매 프레임 호출하는 쪽이 채우는 상태 (속도·방향·공중·조준·사격·재장전·무기)
//     TPAnimator     3인칭: 하체 층(이동·점프·낙하·착지) + 상체 층(이동 팔 흔들기 또는 라이플 클립)
//                    + 더하기 층(사격 반동) → 조준 방향 보정(골반 회전을 상체에서 되돌림 + 위아래 시선) → 왼손 IK → 총·탄창
//     FPAnimator     1인칭: 라이플 클립(허리 ↔ 정조준, 걷기, 재장전) + 더하기 반동 → 정조준 가늠자 맞춤 → 왼손 IK → 총·탄창
//   클립은 모두 시간을 직접 맞춘다 (timeScale 0): 걷기·달리기를 같은 걸음 위상으로 섞기 위해서다.
//   같은 뼈를 두 층이 쓰지 않는다: 하체 층은 하체 뼈만, 상체 층은 상체 뼈만 가진 클립 (charassets.js 에서 나눔).
//   각 층의 가중치 합은 항상 1 (모자라면 three.js 가 레스트 자세를 섞어 버린다).
export { RIFLE_WEAPONS, holdsGun, newCharState, attachGun } from './charanim/common.js';
export { TPAnimator } from './charanim/tp.js';
export { FPAnimator } from './charanim/fp.js';
