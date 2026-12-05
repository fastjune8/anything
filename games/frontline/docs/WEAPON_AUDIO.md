# 총기 사운드 뱅크 — arsenal_v3

7종 총기의 발사음을 각각 3개씩 새로 제작하고, 공용 재장전음 대신 총기별 단계음을 연결했다. **발사 21개 + 기계음 34개 = WAV 55개, 약 1.48 MB**다. 샘플을 복제하거나 기존 녹음의 볼륨만 올린 것이 아니라 `tools/synth_weapon_bank.py`에서 노이즈 연소음·압력 펄스·재질 공진·마찰·기계 접촉을 층별로 합성한 오리지널 음원이다.

| 무기 | 발사음 방향 | 전용 재장전·작동음 |
|---|---|---|
| 랜서 AR | 선명한 파열음과 단단한 중저음, 짧은 연사 잔향 | 탄창 해제·삽입, 노리쇠 후퇴·전진 |
| 호넷 SMG | 짧고 높은 파열음, 가벼운 고속 작동음 | 작고 가벼운 탄창·노리쇠 |
| 램 산탄총 | 여러 폭발 입자와 깊은 저음, 넓게 퍼지는 꼬리 | 탄피 삽입, 두 단계 펌프 |
| 롱보우 저격소총 | 강한 순간 파열음과 긴 저역 잔향 | 무거운 탄창, 장전 노리쇠, 발사 후 볼트 왕복 |
| 바이퍼 리볼버 | 건조한 폭발과 짧은 금속성 울림 | 실린더 개방·탄피 배출·장착·폐쇄·해머, High Noon 스킨용 탄창·노리쇠 |
| 트윈 아킴보 권총 | 밝고 짧은 권총 파열음과 슬라이드 타격 | 경량 탄창·슬라이드, 기존 양손 시간차/좌우 재생 |
| 버팔로 LMG | 낮고 무거운 타격음과 급탄 부품의 덜컥임 | 덮개 개폐·탄통 교체·탄띠·노리쇠 |

총성 길이는 자동화기 0.20~0.37초, 단발 중화기 0.48~0.95초다. 44.1 kHz/16-bit/모노로 저장해 PannerNode의 방향감을 유지한다. 총성 샘플 피크는 0.84, 기계음은 0.48(펌프 0.62)로 제한하고 DC 제거와 앞뒤 페이드를 적용했다. 기존 게임 볼륨과 마스터 컴프레서는 유지했다. 최종 체감 음색은 재생 장치와 사용자 설정에 따라 달라지므로 실제 헤드폰 청취를 자동 검증했다고 보지는 않는다.

## 런타임 연결

- `content/weapons.json`의 `snd.file`/`snd.vars`가 새 발사음 3개를 선택한다. 매 발사 0.95~1.05 playbackRate 변화를 유지한다.
- `client/js/audioAssets.js`의 `WEAPON_MECH_FILES[weaponId][stage]`가 전용 재장전 파일을 선택한다. 스킬·무기 꺼내기 등 공용 효과는 `MECH_FILES`를 계속 사용한다.
- `sfx.js`가 첫 입력 때 새 샘플을 프리로드하고 로컬/원격 단계음에 무기 id를 전달한다. 파일 누락·로드 실패 시 기존 Web Audio 실시간 합성 폴백을 사용한다.
- 단계 시점은 기존 `snd.reload` 또는 GLB의 `reloadSounds`를 따른다. 사격·재장전 시간·피해량·탄약·스킨 애니메이션은 그대로다.
- 산탄총의 `snd.pump`는 false다. 새 발사 WAV에는 펌프가 없으며 발사 0.28초 뒤 별도로 재생한다. 저격총은 0.5초 뒤 전용 볼트 왕복음을 낸다. 원격 플레이어의 두 작동음에도 HRTF PannerNode를 적용한다.
- 재장전 단계음은 기존 취소 그룹에 속한다. 무기 교체·사망·퇴장 등에서 재생 중인 소리와 예약된 다음 단계를 함께 정리한다.

## 실제 파일 교체 / 재제작

모든 경로는 `games/frontline/` 기준이다.

1. 발사음: `content/sounds/arsenal_v3/<weaponId>_shot_1.wav`~`_3.wav`를 교체한다. 다른 경로나 확장자를 쓰려면 `content/weapons.json`의 `snd.file`/`snd.vars`를 바꾼다.
2. 재장전: 해당 `<weaponId>_<stage>.wav`만 교체하거나 `audioAssets.js`의 `WEAPON_MECH_FILES` 경로를 바꾼다. 예: `ar_magout.wav`, `revolver_cylclose.wav`, `m249_beltin.wav`.
3. 같은 이름으로 교체한 뒤에는 브라우저를 강력 새로고침한다. 버전 폴더를 새로 만들면 HTTP 캐시와 기존 AudioBuffer 캐시 혼동을 피할 수 있다.

오프라인 재제작(기존 제작 환경과 동일한 numpy/scipy 필요):

```sh
python3 tools/synth_weapon_bank.py
# 선택: 별도 출력 폴더와 총기별 단발/연사/장전 미리듣기
python3 tools/synth_weapon_bank.py --out /tmp/frontier-bank --preview /tmp/frontier-preview
```

난수 seed가 고정되어 같은 도구 버전에서 재생성 결과가 재현된다. 게임 실행·배포에는 Python이나 추가 라이브러리가 필요 없다. 기존 WAV는 다른 효과·롤백을 위해 남겨 두었으며, 7종 총기의 발사와 장전 경로는 새 뱅크를 사용한다.

## 검증과 직접 테스트

```sh
npm ci
npm run lint
npm test
node tests/combatfx.browser.test.mjs
npm run dev
```

Chrome 기본 경로가 다르면 브라우저 테스트에 `CHROME_PATH=/path/to/chrome`을 지정한다.

`http://localhost:3002`에서 클릭/키 입력 후 로비에서 무기를 바꾸며 방에 들어간다. 좌클릭 단발·길게 누르기 연사, 몇 발 사용 후 R로 장전한다. 산탄총의 탄피별 삽입/펌프, 저격총 볼트, 리볼버 실린더, LMG 탄띠, 아킴보 양손 소리를 확인한다. 장전 도중 1/2 또는 휠로 교체하면 다음 단계가 멈춰야 한다. 두 브라우저에서 같은 방에 접속하면 상대의 발사·장전 방향감도 확인할 수 있다.

- `weapon-audio.test.mjs`: 55개 파일의 경로·PCM 형식·피크·DC·시작/끝 경계·중복 여부, 7종 전용 매핑, High Noon, 피치 범위.
- `combatfx.browser.test.mjs`: 실제 Chrome에서 55개 WAV 디코딩, 7종 실제 AudioBuffer 선택, 양손·스킨 단계음, 원격 PannerNode, 로컬/원격 취소. 기존 실제 게임 입력·효과·정리 검사도 실행한다.
- 기존 `combatfx.test.mjs`: 실패 파일 폴백, 노드 상한, 예약 중단·종료·dispose 연결 해제.

## 변경 파일

- 새 에셋: `content/sounds/arsenal_v3/*.wav` 55개
- 새 제작 도구/검증/문서: `tools/synth_weapon_bank.py`, `tests/weapon-audio.test.mjs`, `docs/WEAPON_AUDIO.md`
- 수정: `content/weapons.json`, `client/js/audioAssets.js`, `client/js/audio.js`, `client/js/sfx.js`, `client/js/playerfx.js`, `client/js/viewmodel.js`, `client/js/net/events.js`, `tests/combatfx.browser.test.mjs`, `docs/COMBAT_EFFECTS.md`
