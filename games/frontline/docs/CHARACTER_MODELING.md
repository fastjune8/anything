# 캐릭터 모델 규칙 (요약)

자세한 리깅 명세는 `모델링/character/rigging_specification.md` (리그 생성 스크립트 `build_character_rig.py` 와 같이 있다).
스튜디오 **모델 에디터**가 이 규칙으로 검사한다 — `.glb` 를 열면 리깅된 캐릭터는 자동으로 **캐릭터 보기**가 된다.

## 두 가지 파일
| | 뼈대 | 원점 · 방향 (glTF) |
|---|---|---|
| 3인칭 전신 | `HyperFPS_Skeleton` (Root, Hips …) | 두 발 사이 바닥, 정면 **+Z**, 위 +Y, 키 약 1.6~1.9m |
| 1인칭 팔 (뷰모델) | `Viewmodel_Skeleton` (ViewmodelRoot …) | 원점 = 눈(카메라), 정면 **−Z** — `camera.add()` 하면 그대로 |

## 검사하는 것
- **필수 뼈**: 3인칭 `Root Hips Spine Spine1 Chest Neck Head` + 양쪽 `Shoulder UpperArm ForeArm Hand UpperLeg LowerLeg Foot Toe`, 1인칭 `ViewmodelRoot ViewmodelChest` + 양팔
- **손가락**(없으면 확인 사항): `<Left|Right><Thumb|Index|Middle|Ring|Little><1|2|3>`
- **부착 지점**: 3인칭 `RightHandGrip LeftHandGrip WeaponRoot LeftHandIK BackWeaponSocket HipWeaponSocket`, 1인칭 `ViewmodelRightGrip ViewmodelLeftGrip ViewmodelWeaponRoot ViewmodelLeftHandIK`
- **웨이트**: 웨이트 없는 정점 ✕, 합이 1 이 아닌 정점 !, 한 정점에 뼈 4개까지
- **크기**: 3인칭 키 1.4~2.2m, 발바닥 y = 0, 정면 +Z. 크기가 1 이 아닌 뼈 !
- **삼각형**: 3인칭 권장 20,000 / 최대 40,000, 1인칭 권장 12,000 / 최대 20,000. 파일 최대 4MB
- **클립 이름**: 3인칭 `TP_<동작>[_<방향|무기종류>]`, 1인칭 `FP_<동작>_<무기종류>` — 단어마다 대문자로 시작 (예: `TP_Idle`, `TP_Walk_Left`, `TP_Run_Back`, `FP_Reload_Rifle`; 방향: Back Left Right, 무기 종류: Rifle Smg Shotgun Sniper Pistol Melee). 크기(scale) 키 !
- **이동 클립은 제자리(in-place)**: `Root` 에 키 없음. 게임이 캡슐을 움직이고 재생 속도 = 실제 속도 ÷ 클립 기준 속도 (기준 속도는 `모델링/character/animation_spec.md`)

## 무기 쥐기 (게임과 같은 규칙)
- 무기는 오른손 그립(`RightHandGrip` / `ViewmodelRightGrip`)에: 무기의 `socket_hand_r` 이 그 자리에 온다
- 왼손: 무기의 `socket_hand_l` 에 왼손 그립이 오도록 2-본 IK (`client/js/charik.js`)
- **팔이 닿지 않으면** 왼손을 총열을 따라 손잡이 쪽으로 당겨 닿는 데서 쥔다 — 모델 에디터가 몇 cm 당겼는지 알려 준다 (총의 `socket_hand_l` 을 옮기거나 크기를 맞출 때 참고)

## 애니메이션
- 파일 안의 클립, 또는 **같은 뼈대로 만든 애니메이션만 담은 .glb** 를 "애니메이션 불러오기" 로 붙여 본다 (뼈 이름으로 맞춘다)
- **상체 덧씌우기**: 하체 클립(걷기·달리기) 위에 상체 클립(조준·재장전)을 겹쳐 본다. 하체 = `Root Hips` + 양다리 8개, 나머지 = 상체

## 관절 변형 보조 뼈 (TP v_9 / FP v_8)

양쪽에 선택적 보조 뼈 3개씩 추가했다. 이전 뼈대도 로드할 수 있지만 현재 체형의 웨이트는 이 보조 뼈를 사용한다.

| 이름 (`Left` / `Right` 접두사) | 부모·피벗 | 회전 기준 |
|---|---|---|
| `ShoulderSupport` | `UpperArm`, 어깨 관절 위치 | Shoulder와 UpperArm 중간 |
| `ElbowSupport` | `ForeArm`, 팔꿈치 위치 | UpperArm과 ForeArm 중간 |
| `WristSupport` | `Hand`, 손목 위치 | ForeArmTwist와 Hand 중간 |

보조 뼈의 레스트 로컬 변환은 항등이고 바인드 행렬은 부모 관절과 같다. `client/js/charik.js`의 `driveJointSupports`가 레스트 회전을 고려한 두 기준 사이의 중간 월드 회전을 적용한다. 어깨·팔꿈치·손목 양쪽으로 겹치는 웨이트를 보조 뼈로 옮기며 정점당 최대 4개 영향과 합 1을 유지한다. 팔꿈치 IK는 상박·아래팔의 로컬 X 힌지 축을 일치시킨다.

재생 순서는 클립/IK → 손가락 → 아래팔 꼬임 → 관절 보조 뼈다. 보조 뼈가 포함된 메시를 외부에서 재생할 때도 같은 구동을 적용하거나 최종 회전을 베이크해야 한다. 원래 클립만 재생하면 런타임과 같은 관절 보정이 적용되지 않는다.

Blender MCP 제작 스크립트는 `tools/blender/build_joint_supports.py`, 검수 파일은 `art/animations/reloads_v3/joint_support_rig.blend`다. 재장전 베이크와 검증 절차는 `CHARACTER_ANIMATION.md` 12절을 따른다.

## 손가락 변형과 접촉 (현재 TP v_10 / FP v_9)

기존 손가락 관절 3개씩은 유지하고 양쪽 `Thumb/Index/Middle/Ring/Little`의 1·2번 관절에 `Support` 보조 뼈를 추가했다(총 20개). 부모와 피벗은 해당 손가락 관절이고, 레스트 로컬 변환은 항등이다. 런타임은 원래 부모의 레스트 기준 회전과 관절 회전 사이의 중간 회전을 적용한다. 뿌리 관절은 Hand/WristSupport, 중간 관절은 1번 관절/1Support의 겹치는 웨이트를 나눠 받는다. 최대 4개 영향과 합 1은 유지한다.

손가락 키는 `reloadrig.js reloadFingerPose`에서 레스트 기준 quaternion delta로 적용한다. 엄지 대립과 좌우 반전은 단일 curl 값으로 대체하면 안 된다. 산탄 접촉은 `reloadContact`에서 실제 엄지·검지 끝의 중점을 계산하고, `reachGrip`의 선택적 `effectorOffset`으로 기존 손바닥 소켓과 부드럽게 전환한다. 클립 → 손가락 포즈 → 접촉 IK → 꼬임/보조 뼈 순서가 필요하다.

제작 스크립트는 `build_reload_fingers.py`와 `build_finger_supports.py`, 편집·검수 파일은 `art/animations/reloads_v4/reload_fingers.blend`다. 자세한 재생성 순서는 `CHARACTER_ANIMATION.md` 13절을 따른다.
