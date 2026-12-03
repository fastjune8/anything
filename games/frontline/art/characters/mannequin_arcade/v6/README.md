# Arcade mannequin v6

얼굴의 세부 요소와 의상 없이 만든 FPS용 마네킹입니다. 낮춘 소총·기관단총 견착 자세와, 총을 감싸 쥐는 왼손 그립이 반영되어 있습니다.

## 다운로드

- [전체 작업 파일 ZIP](mannequin_arcade_v6_package.zip?raw=true): **Blender 원본 `.blend`**, 전신/1인칭 GLB, 리그 패널, 안내서, 검증 결과와 미리보기 19개 파일.
- [전신 GLB](mannequin_arcade_v6.glb?raw=true)
- [1인칭 팔 GLB](mannequin_arcade_arms_v6.glb?raw=true)
- [Blender 사용 안내](Arcade_v6_사용안내.txt)

ZIP을 풀고 `Mannequin_Arcade_v6/mannequin_arcade_v6.blend`를 Blender에서 여세요. 파일을 다시 연 뒤 FPS Rig 패널이 없으면 내장된 `Arcade_FPS_Rig_Tools_v6.py`를 Text Editor에서 실행합니다.

## 포함된 작업

- 전신과 1인칭 팔을 각각 편집할 수 있는 리그 및 장면.
- 소총·기관단총·권총·리볼버·근접무기용 프리셋과 모션.
- 소총/기관단총의 준비·조준·반동·지지 손 분리/복귀에 맞춘 왼손 관절 조정.
- `.blend`에 저장소의 실제 무기 모델 8종 포함. GLB에는 캐릭터 메시, 68개 변형 관절, 모션 5개 포함.

이 폴더는 Blender 편집용 원본과 교환용 에셋을 보관합니다. 게임의 `HyperFPS_Skeleton` / `Viewmodel_Skeleton` 규칙에 연결하려면 뼈 이름·방향·클립 매핑과 카탈로그 등록 작업이 별도로 필요합니다.

## 확인 결과

- 전신·1인칭의 소총/기관단총 액션 10개에서 왼손 IK 및 손 분리/복귀 전환 검사.
- 기존 견착·무기 위치 유지 확인.
- GLB 두 파일의 메시·스킨·관절·클립과 왼손 관절 변경 확인.
- ZIP CRC와 원본 Blender 파일 일치 확인.
- 전송 파일의 바이트 크기 및 SHA-256은 [manifest.json](manifest.json)에 기록.

![왼손 수정 전후](arcade_v6_left_grip_comparison.png)

![엄지 쪽 그립](arcade_v6_left_thumb.png)

![전신과 1인칭 모션](arcade_v6_motion.gif)
