# 통신 규약

> 기준 문서: [`GAME_DESIGN.md`](GAME_DESIGN.md). 엔진 구조는 [`ENGINE.md`](ENGINE.md).

연결 하나(WebSocket, JSON)로 로비와 경기를 모두 주고받는다. 페이지를 열면 바로 접속해 `hello` 를 보낸다.
경기 중 메시지는 그 사람의 방(`server/game/room.js`)이, 나머지는 로비(`server/lobby/hub.js`)가 처리한다.

## 빈도 제한
연결마다 메시지 수를 제한한다 (`server/ratelimit.js` 의 `LIMITS`): 전체 100/초(순간 200), `cmd` 60/초(120), `ping` 3/초(10), 로비 요청 5/초(20), 그 밖 10/초(20). 넘으면 버리고, 계속 넘으면 연결을 끊는다.
**새 로비 메시지**를 추가하면 `ratelimit.js` 의 `LOBBY` 에도 넣는다 (안 넣으면 '그 밖' 한도).

## 접속 거절
서버가 거절할 때의 닫기 코드: 4001 IP 당 접속 초과 · 4002 서버 가득 참 · 4003 새 계정 초과 (브라우저는 안내 후 5초마다 재시도) · 4004 `hello` 시간 초과 · 4005 이용 정지 (바로 앞에 `banned` `{ reason, until }`, 다시 접속하지 않는다). 재시작할 때는 1012. 한도와 설정은 [SERVER.md](SERVER.md).

## 접속 · 로비

| 보내는 쪽 | 메시지 | 내용 |
|---|---|---|
| 브라우저 | `hello` `{ token?, name?, d? }` | 토큰의 계정으로 들어온다. 토큰이 없거나 모르는(끝난) 토큰이면 새 손님 계정. `d: 1` = 내 상태를 바뀐 것만 받겠다 |
| 서버 | `hi` `{ build, token, me, loadout, outfit, skins, modes, maps, auth: { enabled, google, nonce } }` | 토큰은 브라우저가 `localStorage.fd_token` 에 저장. `me` = 프로필(아래) |
| 브라우저 | `name` `{ name }` | 이름 변경 → 서버 `profile` |
| 브라우저 | `lo` `{ loadout?, outfit?, skins? }` | 출전 무기 2개와 자리별 스킬 `[{ id, skill }, { id, skill }]`, 외형. 서버가 정리해서 `lo` 로 돌려준다 (계정에 저장). `skins` = 무기별 총기 스킨 `{ 무기id: 스킨 }`, 갖지 않은 것은 빠진다 |
| 브라우저 | `shop` | 오늘의 상점 목록을 달라 |
| 브라우저 | `buy` `{ id }` | 오늘 진열된 스킨을 산다. 값·코인은 서버가 판단 (`shared/shop.js`) |
| 서버 | `shop` | `{ day, featured, list, endsIn(ms) }` |
| 서버 | `bought` | `{ id }` (바로 앞에 `profile` 로 남은 코인·가진 스킨) |
| 브라우저 | `passbuy` · `claim` `{ level, track: 'free'\|'premium' }` · `claimall` | 배틀패스 프리미엄 해금(코인) · 보상 수령 · 받을 수 있는 보상 전체 수령(`claimedall` `{ list }`). 서버가 `profile` 로 답한다 (`shared/pass.js`) |
| 브라우저 | `want` `{ id }` · `order` `{ id }` | 상품 '관심 있어요' · 구매(지금은 개발 서버의 시험 결제뿐). 서버가 `store` (`order` 는 `profile` 도)로 답한다 (`shared/store.js`) |
| 브라우저 | `adstart` `{ kind: 'coins'\|'trial', skin? }` · `addone` `{ id }` | 보상 광고 시작 → `ad` `{ id, kind, skin, seconds }` · 다 본 뒤 `addone` → `adreward` + `profile`. 시간·하루 횟수는 서버가 확인 |
| 서버 | `store` `{ mode: 'off'\|'test', interest, bought, ads }` | `shop` 요청에도 함께 보낸다. `profile.me` 에는 `trials` `{ 스킨: 남은 ms }` · `badge` |
| 서버 | `claimed` `{ level, track }` | 보상을 지급함 |
| 브라우저 | `stats` | 서버 `profile` |
| 브라우저 | `ping` `{ c }` | 서버가 바로 `pong` `{ c, n }` 로 돌려준다 (c = 보낸 시각 그대로, n = 서버 tick). 로그인 전에도 된다. 클라이언트가 1초마다 보내 RTT 를 잰다 (F3) |
| 서버 | `profile` `{ me }` | `me = { id, name, tag, level, xp, next, stats, coins, owned, pass, link: { login, google } }` — owned: 가진 총기 스킨, pass: `{ season, curve, xp, premium, claimed: { free, premium }, boost, endsIn(ms) }`, stats: 플레이 시간·승/패/무·킬·데스·어시스트·점령·무기별 기록 |
| 브라우저 | `chat` `{ ch: 'lobby'\|'party'\|'room', text }` | 로비·파티 채팅 (경기 중에는 `room` = 방 전체) |
| 서버 | `chat` `{ ch, from(계정 id), name, text, id?(방 안 번호) }` | |
| 브라우저 | `fr+` `{ tag: '이름#1234' }` · `fra` `{ id, ok }` · `fr-` `{ id }` | 친구 요청 · 수락/거절 · 삭제 |
| 서버 | `friends` `{ list: [{ id, name, tag, level, status }], inc: [요청] }` | status: `offline` · `lobby` · `queue` · `match:<모드>` |
| 브라우저 | `pinv` `{ id }` · `pjoin` `{ party }` · `pleave` | 파티 초대(친구만) · 참가 · 나가기 |
| 서버 | `pinv` `{ party, from, name }` · `party` `{ party: { id, leader, members } \| null }` | |
| 브라우저 | `qm` `{ mode }` | 빠른 매칭 (파티면 파티장만, 파티 전원이 같은 팀) |
| 서버 | `queue` `{ mode }` → 곧 `welcome` | |
| 브라우저 | `rooms` · `rcreate` `{ name, mode, map, minutes, max, pass, bots }` · `rjoin` `{ code, pass }` | 커스텀 방 목록 · 만들기 · 코드로 입장 |
| 서버 | `rooms` `{ list }` · `denied` `{ reason: not_found\|full\|limit\|password }` | |
| 서버 | `note` `{ text }` · `kicked` | 알림 · 같은 계정으로 다른 곳에서 접속해 끊김 |
| 서버 | `lobby` `{ me }` | 경기에서 나와 로비로 |
| 브라우저 | `report` `{ id: 계정 번호, reason: cheat\|abuse\|name\|other }` | 신고 (10분에 5번). 상대의 최근 채팅이 함께 저장된다 |

### 로그인 (`auth`)
브라우저 `auth` `{ op, … }` → 서버 `auth` `{ op, ok, error?, token?, recovery?, reconnect? }`. `reconnect` 면 브라우저는 `token` 을 저장하고(null 이면 지우고) 새로고침한다. 규칙: `server/auth/service.js`.

| op | 보내는 값 | 결과 |
|---|---|---|
| `register` | `login, password` | 지금 계정에 아이디를 붙인다 → `recovery`(복구 코드, 한 번만) |
| `login` | `login, password` | 그 계정의 새 `token` |
| `recover` | `login, recovery, password` | 비밀번호를 새로 정함. 그 계정의 모든 로그인이 풀림 → 새 `recovery`·`token` |
| `password` | `password, newPassword` | 다른 기기의 로그인이 풀림 → 새 `recovery`·`token` |
| `movePeek` · `moveTake` · `moveDone` | `token` · `token` · `old` | 옛 주소에서 넘어온 계정: 보기(`card`) → 새 열쇠(`token`) → 저장했으니 옛 열쇠 폐기 (docs/SERVER.md) |
| `google` | `credential` (구글 ID 토큰, nonce = `hi.auth.nonce`) | 연결, 또는 이미 연결된 계정으로 로그인 |
| `logout` · `logoutAll` | | 이 토큰 / 모든 토큰을 끝냄 |
| `remove` | `confirm: 'delete', password?` | 계정 삭제 |

## 경기

| 보내는 쪽 | 메시지 | 내용 |
|---|---|---|
| 서버 | `welcome` | `{ id, mode, map, team, n(서버 tick), state, left(ms), ot, goal, sc[2], respawn(초), room?, players, lo, dom?, brokenConsoles: [id], brokenWindows: [id] }` — 파괴 상태를 효과음 없이 복원 |
| 서버 | `start` | 재매치: 새 경기 (`welcome` 의 경기 부분과 같다) |
| 브라우저 | `cmd` `{ s: 첫 번호, c: [입력, …] }` | 서버는 받은 입력을 **큐**에 쌓고 한 tick 에 1개(밀리면 2개)씩 처리한다 — 입력이 몰려 와도 다른 사람 화면에서 순간이동하지 않는다. 1/60초 입력. 입력 = `[앞뒤, 좌우, 버튼, yaw, pitch, 무기 자리(0/1), vt]` · 버튼 비트: 점프 1 · 앉기/슬라이딩 2 · 달리기 4 · 사격 8 · 정조준 16 · 재장전 32 · 스킬Q 64 · 스킬E 128 · `vt` = 그 순간 화면에 보이던 서버 tick (랙 보정) |
| 서버 | `me` `{ q: 처리한 마지막 입력 번호, k, n, hp, alive, ps \| d }` | 내 시뮬레이션 상태 (바뀌었을 때, 30Hz). 방에 들어와 처음은 전체 `ps`, 그 뒤는 바뀐 것만 `d` (`shared/delta.js`; `hello` 에 `d` 가 없었으면 늘 `ps`). 브라우저는 상태를 맞추고 `q` 이후 입력을 다시 계산한다 |
| 서버 | `snap` `{ n, p: [[id, x, y, z, yaw, pitch, f, 무기번호, hp, 앉음, vx, vy, vz], …] }` | 다른 사람 (30Hz, 나 제외). f = 상태 비트 (`shared/sim/config.js` 의 `PF`: 정조준·달리기·공중·슬라이딩·앉기·넘어짐·투명·부활보호·무적·재장전·그래플·돌진·등장·피해감소·위상·자세고정) |
| 서버 | `ev` `{ n, l: [사건, …] }` | 그 tick 의 사건 묶음 (아래) |
| 브라우저 | `leave` · `rematch` `{ v }` | 로비로 · 결과 화면에서 재매치 선택 |
| 서버 | `end` | `{ wt(이긴 팀, -1 무승부), top(개인전 1등 id), sc, dur(초), board: [{ id, name, team, bot, k, d, a, caps, w }], me: { result, xp, ups, profile }, victory(ms), results(ms) }` |
| 브라우저 | `tp` `{ p, y }` · `hp` `{ v }` | 개발·테스트용 (라이브 서버는 무시) |

### 사건 (`ev.l` 의 `e`)

| e | 내용 |
|---|---|
| `spawn` `{ id, p, y }` | 부활 (부활 보호·등장 연출 시작) |
| `pj` `{ p }` · `pl` `{ id }` | 들어옴(봇 포함) · 나감 |
| `prep` `{ id, w, t }` | 리볼버 비조준 발사 준비. `t=0.1`이면 내려가기 시작, `t=0`이면 취소(룰렛 빈 칸 포함). 탄 소비·판정·발사음·화염은 뒤따르는 `shot`에서만 발생한다. 자신은 공유 시뮬레이션으로 예측한다. |
| `shot` `{ id, w, o, l: [[x,y,z,면], …], c, k? }` | 다른 사람의 사격 (서버가 판정한 탄 끝점. 면 6 = 사람). `k` = 특수탄(slug·rail·flame·roulette). 소이탄(flame)은 `l` 이 비고 `d`(방향)·`r`(거리)·`a`(각도)가 온다. 쏜 사람에게는 오지 않는다 (예측으로 이미 그림) |
| `glass` `{ id, p: [x,y,z], d: [x,y,z] }` | 서버가 판정한 창문 파괴. 사격자 포함 전원에게 전송. id의 유리면·충돌을 제거하고 p에서 소리, d 방향으로 파편을 재생. 첫 탄은 유리에서 멈추며 이후 탄은 통과. 재매치의 `brokenWindows`는 빈 배열 |
| `mel` `{ id, cut }` · `rl` `{ id, w, t, s? }` · `sw` `{ id, w }` · `sk` `{ id, k, skill, p, d, team, on? }` · `hook` `{ id, p }` | 근접 공격 · 재장전 · 무기 교체 · 스킬 · 그래플 지점 |
| `rc` `{ id }` | 재장전 종료/취소 (원격 단계음 즉시 중단) |
| `gl` `{ id, by, team, o, v }` · `boom` `{ id, by, team, p, r }` | 유탄 발사 · 폭발 |
| `kt` `{ id, by, team, o, d, v }` · `kte` `{ id, by, p, hit, back }` | 단검 투척 · 끝남 (`hit` = 맞은 사람 id, 빗나가면 -1 · `back` = 손에 돌아오기까지 초; 벽·창문·최대 사거리는 0). 전원에게 |
| `brg` `{ id, p, r, team, w, last }` | 난사 파동 (다른 사람에게만. 자신은 예측으로 그림) |
| `dmg` `{ to, from, hp, d, h, k }` | 피해 (k = head·normal·melee·blast·bleed·burn·fall) |
| `blk` `{ id }` | 부활 보호·무적에 막힘 (쏜 사람에게만) |
| `kill` `{ k, v, w, how, as, sc, kd, rs }` | 처치 (k = -1 이면 스스로/환경). how = 킬피드 아이콘, as = 어시스트 id, kd = [[id, 킬, 데스, 어시], …], rs = 부활 대기(초) |
| `shove` `{ id, by }` · `bleed` `{ id, by, team }` · `burn` `{ id, by, team, t }` | 넉백에 넘어짐 · 출혈 시작 · 화상 시작(t초) |
| `dom` `{ pts: [[주인, 진행팀, 진행도, 경합, 0팀 인원, 1팀 인원], …], sc }` | 점령전 거점 상태 (바뀌었을 때 0.2초마다) |
| `cap` `{ z, team }` · `contest` `{ z }` · `ot` | 점령 · 경합 시작 · 연장전 |
| `snd` `{ s, k, b, w }` | 들린 적의 소리: s = 소리 주인 표시용 번호(목숨마다 새로), k = 종류(walk·sprint·slide·land·fire·reload·skill), b = 방향(15° 단위, 월드 기준), w = 세기 1~3. **좌표는 없다** |
| `rm` `{ id, v }` | 누가 재매치를 골랐다 |

## 새 메시지를 추가할 때
1. 위 표에 적는다. 2. 서버: 로비면 `hub.js` 의 `LOBBY`, 경기면 `room.js` 의 `handle`. 3. 브라우저: `client/js/net.js` 의 `onMessage`/`onEvent`. 4. `tests/server.test.mjs` 에 확인을 더한다.

`welcome`·`pj` 의 players 항목에는 그 사람의 총기 스킨 `gs = { 무기id: 스킨 }` 이 들어 있고, `end` 의 `me` 에는 이번 경기에서 번 `coins` 와 배틀패스 `passXp`·`passUps`·`boosted` 가 있다.

## 전투 효과 트리거 (2026-12)

- `rl.t`: 서버가 적용한 실제 재장전 시간(초). 빠른 재장전 패시브를 반영한다. `s: 1`은 산탄 한 발의 다음 단계다.
- `rc { id }`: 재장전 종료/취소. 완료·무기 교체·산탄총 사격·넘어가기에서 서버 상태가 전이할 때 보낸다. `kill`·`pl`도 클라이언트가 해당 예약음을 중단한다.
- `sk.k`는 기존 effect, `skill`은 content/skills.json의 id, `p`는 시전 위치, `d`는 이동/조준 방향, `team`은 시전자 팀이다. 자신에게는 보내지 않아 예측 연출과 중복되지 않는다.
- `gl`·`boom`·`bleed`의 `by/team`은 시전자의 색을 고르는 데 쓴다. 탄약·피해·이동·쿨타임 판정은 바꾸지 않는다.
- `mel.cut`: 나이프 베기 순서 (0 = 가로, 1 = 올려 베기). 그림만 다르고 판정은 같다.
- `sk.on`: 켜고 끄는 스킬(점사·바이너리 트리거·자세고정)의 켜짐 여부(1/0).
- 색·파티클·셰이더·오디오 노드/볼륨은 전송하지 않는다. 기존 `snd` 미니맵 소음 메시지도 그대로다.
- 새 클라이언트는 구버전의 `rl`에 t가 없으면 기본 장전 시간, `sk`에 p/d/team이 없으면 원격 상태를 쓴다. 즉시 취소와 스킬 좌표를 모두 쓰려면 클라이언트와 서버를 함께 업데이트한다.

구현과 시험 방법: [COMBAT_EFFECTS.md](COMBAT_EFFECTS.md).

리볼버의 자기 예측 상태 `ps.w[slot].prep`은 남은 발사 준비 시간(비활성 `-1`), `prepT`는 전체 준비 시간이다. 스냅샷/차이 갱신에서 타이머 정밀도를 보존해 재예측 시 같은 tick에 발사한다. 완전히 조준한 상태와 패닝은 준비 지연 없이 기존 발사 간격을 사용한다.
