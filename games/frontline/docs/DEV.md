# 개발 가이드

**로컬에서 고치고 테스트 → 가끔 한 번씩 라이브에 반영** 하는 방식이다. 오라클 서버에는 개발/스테이징 환경을 따로 두지 않는다.

## 같이 작업하는 방식 (2명 기준)

```
main ← (PR) ← feature/zone-ui, map/canal …
```
1. `main` 에서 브랜치를 딴다: 코드는 `feature/<내용>`, 맵·데이터만 고치면 `map/<맵 id>` 처럼.
2. 고치고 커밋 → GitHub 에 올리고 **PR** 을 연다.
3. PR 마다 **GitHub Actions 가 테스트를 자동으로 돌린다** (`.github/workflows/frontier.yml`, 약 5분). 초록불이어야 합친다.
   게임 화면 테스트만은 GitHub 서버(그래픽 카드 없음)에서 너무 느려 참고용이다 — 화면·조작을 바꿨으면 로컬에서 `npm run test:browser`. (라이브 배포 때는 자동으로 전부 돈다)
4. 상대가 한 번 훑어보고 `main` 에 합친다. 라이브 배포는 `main` 에서만 한다.

두 사람이 부딪히지 않게 나누는 기준:
- **코드**(`server/`, `client/`, `shared/` 의 .js)와 **콘텐츠**(`content/` 의 맵·무기·파츠 JSON)를 나눠 맡으면 거의 안 겹친다.
- 콘텐츠 JSON 은 **물체/무기 하나가 한 줄**이라 git 에서 바뀐 곳이 바로 보이고, 같은 맵을 동시에 고쳐도 서로 다른 줄이면 자동으로 합쳐진다.
- 데이터 모양(`shared/content/schema.js`)을 바꿀 때만 미리 말하고 같이 정한다.

> GitHub 저장소 설정 → Branches 에서 `main` 에 "PR 로만 합치기 + 테스트 통과 필수" 규칙을 걸어 두면 실수로 main 이 깨지지 않는다.

## 맵 순환

맵은 경기마다 **맵 풀에서 무작위**로 정해진다 (`content/modes.json` 각 모드의 `mapPool`, 지금은 골목극장·아스테르 항만·교차 동력실). 규칙은 `shared/maps/rotation.js`.
- 방이 만들어질 때 하나를 뽑고, **재매치로 새 경기가 시작될 때마다 직전과 다른 맵**을 뽑는다 (서버가 `start` 메시지에 `map` 을 실어 보내고 브라우저가 맵을 갈아 끼운다).
- 커스텀 방은 맵을 직접 고르면 그 맵 고정, "랜덤"(기본)이면 순환한다.
- 풀을 바꾸려면 `mapPool` 만 고치면 된다 (스튜디오의 모드 편집에도 입력 칸이 생긴다). 비우면 기본 맵(`map`) 하나만 쓴다.
- 개발·테스트에서 맵을 하나로 고정하려면 `FORCE_MAP=courtyard npm run dev` (테스트 서버는 기본으로 courtyard 로 고정된다).

## 콘텐츠와 스튜디오

맵·총 모델·무기·파츠·모드 수치는 코드가 아니라 **데이터**(`content/`)다. 서버가 시작할 때 `shared/content/schema.js` 로 검사하고, 틀리면 어디가 왜 틀렸는지 알려 주며 시작하지 않는다.

```
content/
  maps/index.json, maps/<id>.json   맵 (물체 목록·스폰·거점)
  guns/index.json, guns/<id>.glb    총 모델 (Blender, 규칙은 GUN_MODELING.md)
  weapons.json · parts.json · modes.json
```

**FRONTIER Studio** (`npm run dev` → http://localhost:3002/studio/) 에서 모두 고친다. 사용법·팀원 설치는 [STUDIO.md](STUDIO.md).
- 저장한 파일을 커밋해서 PR 로 올린다. 스튜디오는 라이브 서버에는 없다 (배포 대상에서도 빠진다).
- 맵 물체 종류를 늘리려면: `shared/maps/build.js` 의 `OBJECT_TYPES` (모양) + `shared/content/schema.js` 의 `OBJECT_SCHEMAS` (입력 칸). 스튜디오 도구와 입력 칸은 자동으로 생긴다.
- 새 데이터 종류를 스튜디오에서 고치게 하려면: 스키마 추가 → `studio/docs/data.js` 의 `DATA_DOCS` + `server/devtools.js` 의 `DATA_CHECKS`.

## 매일 하는 작업

```bash
cd games/frontline
npm install          # 처음 한 번
npm run dev          # http://localhost:3002  (서버 코드를 고치면 자동 재시작)
```
- 서버 코드(`server/`, `shared/`)나 `content/` 의 무기·파츠·모드를 고치면 서버가 알아서 재시작된다. (맵은 스튜디오가 저장할 때 서버가 바로 반영해서 재시작하지 않는다)
- 화면 코드(`client/`)는 브라우저 새로고침(Cmd+Shift+R)만 하면 반영된다.
- 같은 네트워크의 다른 기기에서 테스트하려면 `npm run dev` 가 출력하는 `같은 네트워크` 주소로 접속.
- 화면 아래에 `DEV · v2.0.0` 표시가 떠서 라이브와 헷갈리지 않는다. (라이브에는 표시가 없다.)
- 혼자서도 봇이 채워 주므로 바로 해 볼 수 있다. 사람이 둘 필요하면 브라우저 탭을 두 개 연다.

## 테스트

```bash
npm run lint         # 정의되지 않은 이름·안 쓰는 변수 같은 실수 (1초)
npm run test:unit    # 엔진: 이동 물리·무기·스킬·결정성·점령 규칙·스폰 (1초)
npm test             # 엔진 + 옷 + 서버 통합(계정·친구·파티·매칭·커스텀 방·서버 판정·랙 보정·봇·점령전 결과·재매치) (약 1분)
npm run test:browser # 실제 Chrome 으로 게임(로비·매칭·예측 이동·슬라이딩·사격·스킬·HUD)과 스튜디오 확인 (약 4분)
npm run test:all     # 위 전부
```
- **새 테스트는 `tests/이름.test.mjs` 파일만 넣으면 된다** (`tests/run.mjs` 가 찾는다). Chrome 이 필요하면 이름을 `이름.browser.test.mjs` 로. 몇 개만 돌리기: `node tests/run.mjs engine server`.
- 서버/브라우저 테스트는 매번 **무작위 포트에 임시 서버**를 따로 띄우므로 dev 서버나 라이브와 겹치지 않는다.
- Chrome 경로가 다르면 `CHROME_PATH=/경로 npm run test:browser`.
- **라이브에 올리기 전에는 `npm run test:all`.**
- 브라우저 테스트가 쓰는 `window.__g` 는 디버그용 훅이다(`client/js/main.js`).
- 계정·전적은 서버의 `data/frontier.db`(SQLite) 에 저장된다 (git 에 올리지 않는다). 테스트 서버는 메모리에만 둔다(`PERSIST=off`).
- Node 22.13 이상이 필요하다 (내장 SQLite).

## 라이브 반영

설정: `deploy/targets.env` (git 에 올라가지 않음. 형식은 `deploy/targets.example.env`)

```bash
./deploy/deploy.sh prod --status    # 접속자 수·버전 확인 (아무것도 바꾸지 않음)
npm run deploy:prod                 # 라이브에 배포
npm run rollback:prod               # 직전 버전으로 되돌리기
```

**배포하면 서버가 재시작되어 접속 중인 모든 유저의 연결이 끊긴다** (주소는 그대로, 새로고침하면 바로 재접속). 그래서:
1. 테스트가 먼저 돌고, 실패하면 배포하지 않는다.
2. **접속자가 있으면 중단**한다. 유저가 적은 시간에 하거나, 감수하려면 `--even-if-users`.
3. `deploy prod` 라고 직접 입력해야 진행된다.
4. 직전 버전을 서버의 `~/frontline-duel.prev` 에 백업한다.
5. 새 버전이 응답하지 않으면 **자동으로 직전 버전으로 복구**한다.

서버 주소(IP/포트)는 배포로 바뀌지 않는다. 같은 서비스(`frontline-duel`)의 코드만 교체하고 재시작한다.

## 알아둘 점
- 게임 상태(방, 점수)는 서버 메모리에만 있다. 재시작하면 모든 방이 사라진다. 계정은 DB 에 남는다. 열려 있던 화면은 다시 접속할 때 스스로 새로고침해 새 코드를 받는다.
- `/status` 는 누구나 볼 수 있다 (환경, 버전, 방 수, 접속자 수만 나온다).
- 테스트용 환경변수: `MATCH_SECONDS`, `RESTART_SECONDS`, `GOAL`, `BOT_FILL`, `PORT`, `APP_ENV` (`server/config.js`). 접속 보호·압축·프록시 설정과 계정 백업은 [SERVER.md](SERVER.md).
