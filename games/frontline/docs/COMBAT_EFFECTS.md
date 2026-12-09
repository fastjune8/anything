# 전투 VFX · Web Audio 구현 안내

기준: `fastjune8/anything`의 `main`, `4d9c6b705df89946b1ffd2b08326b2fd3ef5925b` (2026-12-06 확인).

## 코드 작성 전 분석

- 실제 실행 대상은 `games/frontline/`. 루트 `src/`는 Roblox Coin Clicker, `archive/`는 구버전이다.
- 클라이언트는 빌드 없는 ES 모듈과 Three.js 0.170.0. 월드 `scene`과 1인칭 `vmScene`을 별도로 렌더링하며 HUD는 HTML/CSS다. 기존 three.quarks 의존성도 있으나 이번 구현은 추가 패키지가 없다.
- 무기 9종은 `content/weapons.json`, 스킬은 `content/skills.json`. `shared/weapons.js`, `shared/skills.js`가 읽고 검사한다.
- `main.js`의 requestAnimationFrame → `predict.js`의 고정 tick 예측 → `playerfx.js`의 사건 연출 → 카메라/무기/원격 모델/효과/HUD → 렌더링 순서를 유지했다.
- 현재 서버는 **Python이 아닌 Node.js + ws**다. Python은 `tools/`의 Blender·음원 제작 도구다. 기존 Node WebSocket 프로토콜을 최소 확장했으며 서버 교체는 하지 않았다.
- 서버는 60Hz 판정, 30Hz 스냅샷, `ev.l` 사건 묶음을 전송한다. `shot`은 원격 사격, `dmg`는 확정 피해, `sk/gl/boom`은 스킬/유탄 트리거다. 자신의 사격·스킬은 예측으로 그리고 히트마커는 확정 `dmg`에서만 낸다.
- 사전 분석 당시 총성/기계음 WAV 87개가 이미 있었다. 기존 반동·탄흔·피격 비네팅·대쉬와 모델 장전 동작을 유지하고 누락된 수명/취소/공간 음향을 보완했다. 이후 7종 총기의 새 WAV 55개와 전용 재장전음을 추가한 내용은 [WEAPON_AUDIO.md](WEAPON_AUDIO.md)를 참고한다.

## 구현

| 영역 | 동작 |
|---|---|
| 총구 | 40~60ms 별 모양 ShaderMaterial, AdditiveBlending, 발사마다 크기·회전 변화, 별도 PointLight 풀. 1인칭 4개/원격 24개 |
| 탄궤적 | 64개 고정 Mesh, 시작점→끝점 이동과 개별 opacity 페이드. 너무 짧은 탄도 기존 슬롯을 안전하게 반환 |
| 충돌 | 384개 슬롯의 단일 Points 스파크, 기존 풀링 탄흔·먼지·피 연동 |
| 화면 | 기존 recoil 유지. 서버 확정 히트에 X 펄스, 기존 붉은 비네팅. 피해 숫자도 16개 DOM 풀로 바꿔 타이머/요소 누적 방지 |
| 스킬 | 32개 Mesh + 256개 Points 슬롯. UV 스크롤·프레넬·디졸브 셰이더와 피아별 청록/주황빨강. 유탄 24개 풀과 색상별 꼬리/폭발 |
| 화면 스킬 | 정적인 CSS 시전 플래시/속도선. pointer-events:none, 중앙은 비움. reduced-motion은 속도선·히트 확대 생략 |
| 오디오 | 첫 pointerdown/keydown에 생성·resume, AudioBuffer 프리로드/캐시, 8초 로드 제한. 파일 부재/404/디코딩 실패/로딩 중에는 즉시 합성 |
| 총성 | 실제 음원과 노이즈 폴백 모두 0.95~1.05 playbackRate. 필터와 피치 엔벨로프, 거리별 고역 감쇠 |
| 장전 | 기존 무기/모델 단계표 사용. 로컬 진행도, 원격 서버 장전 시간에 동기화. 교체·산탄 사격·넘어가기·사망·퇴장·연결 종료 시 그룹 중단 |
| 공간 음향 | 원격 총성/장전/시전에 HRTF PannerNode. 실제 렌더 카메라의 위치/앞/위 방향을 AudioListener에 매 프레임 반영 |

효과가 꽉 차면 오래된 슬롯을 순환 재사용한다. 성능 급락을 피하도록 무한히 늘리지 않는다. AudioBufferSourceNode는 Web Audio 규격상 한 번만 재생할 수 있으므로 노드 자체를 풀링하지 않는다. 버퍼를 공유하고 최대 96개 음성 소스로 제한하며 `onended` 또는 취소 때 source/filter/gain/panner를 모두 disconnect한다.

`combatLifecycle.js`는 welcome·로비 복귀·재매치·경기 종료·연결 종료·숨김 탭에서 clear한다. 숨긴 탭의 오디오는 suspend하며 돌아와 클릭/키 입력하면 다시 resume한다. pagehide가 BFCache 저장이면 clear, 실제 종료이면 geometry/material/light/audio/fetch/timer를 dispose한다. 기존 공용 텍스처는 그 소유자가 계속 사용하므로 개별 효과에서 임의로 해제하지 않는다.

반복 전투 연출의 진입점 `fx.js`, `muzzlefx.js`, `vfx.js`는 유지했다. 총구 및 charge/adrenaline/grenade의 런타임 연출은 이제 전용 풀/프로필을 사용한다. 이 연출을 바꾸려면 `weaponVfx.js`/`skillVfx.js`를 수정한다. 기존 범용 `effects.js`와 효과 에디터는 다른 데이터 효과에 계속 사용할 수 있다.

## 스킬 연결

| 스킬 id | 실제 트리거/표현 |
|---|---|
| dash, slash, backstep, shove, fanning, grapple | Q/E 시전 → 이동 잔광·베기·충격 고리·줄. shove 피격은 맞은 위치에 추가 연출 |
| adrenaline, stealth | Q/E 시전 → 짧은 에너지 외피. 지속 상태·투명화는 모델/HUD 가 담당 |
| sprint, overheat, momentum, charge, kickback, bang, fastreload | 패시브 발동 조건(달리기·발사·강화탄·장전)에서 잔광/광선/충격. momentum 은 빠를수록 잔상 |
| bleed | 서버 출혈 발동 사건에서 피격 위치 입자/출혈 HUD |
| burst, binary, brace | 켜고 끄기(`sk.on`). brace 는 바닥 고리와 방벽, binary 는 총의 발광 |
| phase | 지나간 궤적에 잔상(상대에게도 보임), 화면 가장자리 색, 보호막 없음 |
| slug, incendiary, railgun | 장전해 두면 총이 빛나고, 쏜 순간 굵은 탄도 / 부채꼴 화염과 몸의 불길 / 나선·고리·관통 자국 |
| hookknife | `kt`/`kte` → 사슬 달린 단검, 창문을 깨고 명중 시 최대 `pull`m만큼 끌어당김(시전자 앞 1.7m에서 정지), 벽·창문·최대 사거리에서 즉시 회수 |
| roulette | 화면의 실린더(실탄 칸), 실탄은 금색 탄도, 빈 칸은 딸깍 소리 |
| barrage | `brg` 파동마다 360° 탄도와 충격 고리 |
| launcher | 유탄 모드 동안 발사 = 유탄(`gl`/`boom`), 큰 폭발 |
| thread (effect=kunai) | 스킬 시전 잔광. 기존 kunai.js 의 앵커·와이어·영역 렌더링/판정 유지 |

피아색은 `skillVfx.js`의 `SKILL_COLORS.ally/enemy`, 특수 연출의 색은 `powerfx.js`의 `POWER_COLORS`에 있다. barrage·hookknife·brace·phase·slug·railgun·incendiary·roulette 는 `powerfx.js` 만 그리고 공용 시전 효과를 겹치지 않는다(`vfx.js`의 `OWN_LOOK`). 판정은 서버(`server/game/room/combat.js`·`projectiles.js`)가 하고 연출 모듈은 판정에 관여하지 않는다. 특수 연출의 소리는 `audio.js`의 합성음이다.

특수 연출을 만들거나 고칠 때의 원칙:

- 매끈한 고리, 둥근 빛 덩어리, 화면 전체를 덮는 색 필터를 쓰지 않는다.
- 짧고 센 첫 순간(섬광·심) → 날아가는 방향으로 늘어나는 불티와 파편 → 오래 남는 연기·그을음·금.
- 모양은 `fxkit.js`의 노이즈 셰이더로 불규칙하게 만들고, 잔상은 실제 몸(`rig.soldier.root`)을 복제해 쓴다.

## 시그니처 스킬 연출 (sigfx.js)

스킬마다 한눈에 읽히는 모양과 고정 색을 준다 (발로란트 요원 스킬 참고 — 요원 색처럼 색만 봐도 어떤 스킬인지 안다). 부품은 `fxkit.js` 이고, 새 부품 `glyphPool`(GLYPH)은 노이즈로 깎이는 평면 문양이다: 충격파 고리·화살표·초승달 칼날·앵커 마름모·육각 홀로그램·별 섬광·실린더·회오리·갈라짐·할퀸 자국. 1인칭 화면은 `#fx-sig`(feedback.css)가 가장자리만 쓴다.

| 스킬 | 레퍼런스 | 월드 연출 (남도 보인다) | 1인칭 화면 |
|---|---|---|---|
| adrenaline | 레이나 "여제" | 발밑 붉은 충격파 + 솟는 화살표 셋 + 지속 시간 동안 심장 박동 고리 | 붉은 박동 비네팅 |
| sprint | 네온 "기어 올리기" | 달리기 시작에 발밑 번개, 달리는 동안 뒤로 튀는 파랑·노랑 번개 | 가장자리 번개선 |
| dash | 제트 "순풍" | 떠난 자리 회오리 + 흰 바람 연기 + 진행 방향 바람 줄기 | (dashfx) |
| burst / binary | 전술 홀로그램 | 켜면 총 앞 초록 화살표 셋 / 자홍 쌍광선, 끄면 흩어지는 육각 | — |
| overheat | 피닉스 | 열에 비례한 총구 불씨·아지랑이, 과열되면 옆으로 뿜는 증기 | 아래에서 오르는 열기(--heat), 증기 |
| momentum | 네온 "고속 질주" | 빠를수록 보랏빛 잔광 줄기 + 바닥 화살표, 사격 시 총구 전기 | 양옆 속도선(--mom) |
| phase | 네온·요루 잔상 | (powerfx.js) 시작에 밝은 잔상 한 벌과 뒤로 눕는 보랏빛 줄기, 움직인 거리마다 몸 모양 잔상(테두리 팀 색·속 보라, 부풀며 옅어짐), 끝에 빛 가루 | 숨 쉬듯 일렁이는 차가운 가장자리 |
| charge | 체임버 "헤드헌터" | 준비되면 총구 금빛 별, 강화탄은 금빛 충격파 둘 | 조준선 둘레 금빛 모서리 |
| shove | 브리치 "균열" | 시전 시 발밑 균열, 명중 시 충격파·갈라짐·돌 파편 | (다음 사격 강화선) |
| kickback | 레이즈 "폭발 팩" | 총구 폭발 고리·연기, 아래로 쏘면 발밑 먼지 | — |
| incendiary | 피닉스 "뜨거운 손" | 장전 시 총구 불길, 사격 후 바닥에 잠깐 남는 불·그을음 | (기존) |
| backstep | 체임버 "랑데부" | 떠난 자리 금빛 앵커 마름모, 두 배 탄은 금빛 마름모·탄도 | (다음 사격 강화선) |
| grapple | — | 박힌 자리 육각 집게·별 섬광·파편 | — |
| railgun | 소바 "사냥꾼의 분노" | 충전 시 사방에서 빨려 드는 푸른 불티 + 육각 | (기존) |
| stealth | 요루 | 몸이 푸른 조각으로 흩어짐, 풀리면 다시 모임, 아군에게는 희미한 반짝임 | 푸른 그늘 + 주사선 |
| slash | 제트 "칼날 폭풍" | 초승달 칼날 둘 + 칼바람 + 끝점 별 | 칼날 섬광 |
| fanning / roulette | — | 총 앞에서 도는 실린더 문양, 패닝은 매 발 연기·탄피 | — |
| bang | 헤드샷 섬광 | 이 스킬로 들어간 헤드샷에 붉은 별 섬광 | 조준선 붉은 별 |
| fastreload | 킬조이 풍 | 손에서 튀는 전기 불꽃 + 작은 육각 | 짧은 전기 섬광 |
| bleed | 레이나 "흡수" | 머리 위 붉은 할퀸 표식(2초 따라다님) + 떨어지는 핏방울 | 위에서 번지는 피 |
| launcher / slug | 레이즈 "페인트 탄" | 초록 육각·화살표 / 금빛 육각, 모여드는 불티 | (기존) |

barrage·brace·hookknife 와 레일건·슬러그·소이탄의 사격 자체는 `powerfx.js` 그대로다. 연결: 내 시전·사격 `playerfx.js`, 남의 시전·사격·피격 `net/events.js`, 매 프레임 상태(질주·모멘텀·과열·차지·스텔스·위상 잔상·슬래시) `powers.js`. 남의 과열은 발사 사건으로 서버와 같은 식을 따라 추정한다(`remoteHeat`).

스킬 시전음도 스킬마다 다르다. `audio.js`의 `power()`에 합성음이 있고(adrenaline 심장 박동 · dash 바람 · backstep 후진+착지 · slash 칼바람 · shove 충격 · stealth 흐려짐 · fanning 딸깍 연타 · grapple 발사+박힘 · sprint 가속 · fastreload 철컥 · kunai), `OWN_SOUND`에 이름이 있으면 `sfx.skill()`이 그쪽을 쓴다. `SKILL_FILES`에 녹음 파일을 넣으면 그것이 먼저다.

## 실제 음원 교체

모든 경로는 `games/frontline/content/` 기준이다. `.wav`, `.ogg`, `.mp3`를 지원한다. 브라우저가 지원하지 않는 코덱은 합성 폴백으로 처리된다.

1. **총성:** `content/weapons.json`의 해당 무기 `snd.file`을 사용한다. 기존 파일과 같은 이름으로 새 파일을 넣으면 코드 수정 없이 교체된다. 다른 이름은 `snd.file`만 바꾼다.
2. **변형:** 예를 들어 `sounds/ar_custom_{n}.ogg`, `snd.vars: 3`이면 `ar_custom_1.ogg`~`ar_custom_3.ogg` 세 파일을 프리로드한다. 하나만 있으면 `{n}`을 빼고 vars를 1로 둔다.
3. **장전:** `client/js/audioAssets.js`의 `WEAPON_MECH_FILES[weaponId][stage]` 경로를 바꾼다. 공용 효과는 `MECH_FILES`를 사용한다. 전체 장전 통파일 대신 짧은 각 단계 파일을 사용한다.
4. **타이밍:** `content/weapons.json`의 `snd.reload`는 `{t: 0~1 진행도, k: 기계음 키}` 배열이다. GLB의 authored `reloadSounds`가 있으면 기존 `reloadSoundSpec()`이 그것을 우선하므로 모델 단계표도 함께 확인한다.
5. **히트·시전:** `audioAssets.js`의 `FEEDBACK_FILES.hit/headshot/skill`, `SKILL_FILES.dash` 등의 null을 `sounds/hit.ogg` 같은 경로로 바꾸고 파일을 넣는다. null이면 합성만 사용한다.
6. 페이지를 새로고침하고 클릭/키 입력한다. 캐시는 AudioContext 수명 동안 유지한다. 실패한 파일도 같은 세션에서 반복 요청하지 않으므로 복구한 뒤에는 새로고침한다.

외부 URL/HTML audio 요소는 사용하지 않는다. 기본 기계음 목록의 모든 키는 파일이 없어도 합성 폴백이 난다.

## 로컬 실행과 수동 확인

Node.js 22.13 이상이 필요하다. 저장소 루트에서:

```sh
cd games/frontline
npm ci
npm run dev
```

브라우저에서 `http://localhost:3002`를 열고 클릭/키 입력으로 소리를 시작한다. 로비 보관함에서 무기/스킬을 선택한 뒤 봇 방 또는 빠른 매칭으로 입장한다.

1. **발사:** AR을 들고 좌클릭/길게 누르기. 벽에 주황 스파크와 탄흔, 빠른 궤적, 짧은 총구 빛과 반동을 확인한다. 다른 무기·조준·아킴보 양손에서도 확인한다.
2. **장전:** 몇 발 쏘고 R. 탄창 분리→장착→노리쇠(무기에 맞춘 순서)를 듣는다. 중간에 2/휠로 무기를 바꾸면 뒤 단계가 없어야 한다. 산탄총은 장전 중 사격, 넘어가기/사망으로도 취소를 확인한다.
3. **확정 명중/피격:** 봇을 맞히면 X 히트마커·짧은 톤, 헤드샷은 강조. 봇에게 맞으면 붉은 비네팅·방향 표시가 나온다. 부활 보호에 막힌 탄은 명중 X를 띄우지 않는다.
4. **스킬:** AR 대쉬 Q, 보조 저격총 레일건 E 로 시험한다. 로비로 돌아가 다른 스킬로 바꾸어 위 표의 연출을 확인한다. 패시브는 Q/E가 아니라 표의 발동 조건으로 시험한다.
5. **멀티플레이/피아색:** 일반 창과 시크릿 창(다른 손님 계정)에서 같은 커스텀 방 코드로 입장한다. 팀전에서 아군/적군 색을 확인하고, 상대를 좌우·앞뒤·멀리 두어 사격 방향/거리에 따른 소리를 확인한다. 상대 장전 중 교체·사망 시 원격 단계음도 끊겨야 한다.
6. **폴백:** DevTools Network request blocking에 `*/content/sounds/*`를 넣고 새로고침한다. 클릭 후 발사/장전/명중/Q를 수행한다. 차단 상태에서도 소리가 나야 한다. 차단 해제 후 새로고침하면 실제 음원으로 돌아온다.
7. **정리:** 연사·스킬 후 로비 복귀, 재입장/재매치 반복, 창 숨김/복귀를 확인한다. 잔여 총성·장전·속도선이 남으면 안 된다. F3의 렌더 통계와 아래 stats를 비교한다.

게임 DevTools 콘솔에서 (top-level await):

```js
const { sfx } = await import('/js/sfx.js');
const { weaponVfx } = await import('/js/fx.js');
const { skillVfx } = await import('/js/vfx.js');
const { muzzleStats } = await import('/js/muzzlefx.js');
console.log(sfx.stats(), weaponVfx.stats(), skillVfx.stats(), muzzleStats());
```

로비 복귀 직후 `voices`, `tracers`, `active`, `following`은 0이다. `samples`와 `capacity`는 재사용을 위해 유지하는 고정 캐시/예산이며 활성 효과 수가 아니다.

## 검증

```sh
# games/frontline 안에서
node tests/run.mjs combatfx combat-events arch engine skills reload
node tests/server.test.mjs
node tests/browser.test.mjs
node tests/combatfx.browser.test.mjs
```

Chrome 경로가 기본 macOS 위치와 다르면 `CHROME_PATH=/path/to/chrome node tests/combatfx.browser.test.mjs`를 사용한다. 일반 `tests/run.mjs browser`는 **전체 브라우저 테스트 묶음**이므로 위 개별 파일 명령이 빠르다.

확인 완료:

- 효과 10,000회 반복: THREE 객체·재질·기하 참조 재사용, 용량 상한, 만료 후 활성 0, 청록/빨강 색 분리, clear/dispose.
- Audio 대역 테스트: 실패 요청 캐시, 실제 버퍼/합성 분기, 0.95~1.05 속도, 96 소스 상한, 예약 장전 취소/자연 종료의 disconnect, fetch/타이머/컨텍스트 정리.
- 서버 실제 공유 시뮬레이션: rl.t, 교체/완료 rc, sk의 id/위치/방향/팀, 시전자 echo 제외.
- 기존 arch/engine/reload 테스트, 실제 WebSocket 서버 통합 테스트, Chrome 기본 게임 흐름 통과.
- 새 Chrome 테스트: 실제 WAV 디코딩, 키 입력 활성화, 실제 발사/Q/장전 취소, PannerNode·폴백, 확정 피해 HUD·스킬 셰이더, 로비 정리, 브라우저 오류 0.
- 변경 JS 구문 검사 및 git diff --check 통과.

Chrome 검증은 SwiftShader 기반이다. 실제 헤드폰으로 음색/거리감 청취, 실기기 GPU 장시간 성능 계측, 전체 저장소 테스트 전부를 완료했다고 주장하지 않는다. 게임의 실제 피해·이동·탄약·쿨타임 계산은 수정하지 않았다.

## 변경 파일

모든 경로는 `games/frontline/` 기준이다.

새 파일:

- `client/js/weaponVfx.js` — 총구·탄궤적·Points 고정 풀
- `client/js/skillVfx.js` — 스킬 프로필·피아색·셰이더/입자 풀
- `client/js/audioManager.js` — AudioContext·버퍼·노드·Panner·취소 그룹 수명
- `client/js/audioAssets.js` — 음원 경로와 단계 기본값
- `client/js/feedback.js`, `client/css/feedback.css` — CSS 오버레이/히트 펄스
- `client/js/combatLifecycle.js` — 경기/페이지 정리 경계
- `tests/combatfx.test.mjs`, `tests/combat-events.test.mjs`, `tests/combatfx.browser.test.mjs` — 반복/자원·서버·브라우저 회귀 검증
- `docs/COMBAT_EFFECTS.md` — 이 문서

수정 파일:

- `client/js/fx.js`, `client/js/muzzlefx.js`, `client/js/vfx.js` — 기존 진입점에 전용 풀 연결, 유탄 풀
- `client/js/audio.js`, `client/js/sfx.js` — 실제/합성 음원, 공간 음향·장전 그룹
- `client/js/playerfx.js`, `client/js/net/events.js`, `client/js/remotes.js` — 로컬 예측/서버 사건 연결
- `client/js/main.js`, `client/js/net.js` — 프레임 업데이트·청취자·수명 경계
- `client/js/hud.js`, `client/js/hud/combat.js`, `client/index.html` — 히트/피해 숫자 풀·오버레이
- `client/js/dashfx.js`, `client/js/effects.js` — 기존 효과 clear/dispose 보완
- `server/game/room/input.js`, `server/game/room/combat.js`, `server/game/projectiles.js` — 최소 트리거 필드/종료 이벤트
- `server/http.js` — MP3/OGG MIME 지원
- `docs/ARCHITECTURE.md`, `docs/PROTOCOL.md` — 책임/수명·필드 규약

초기 효과 시스템 구현에서는 `package.json`, lockfile, 무기 밸런스/스킬 정의, Python 제작 도구를 변경하지 않았다. 후속 음원 교체는 `snd`의 파일 매핑과 별도 Python 제작 도구를 추가하며, 자세한 변경 목록은 [WEAPON_AUDIO.md](WEAPON_AUDIO.md)에 있다.
