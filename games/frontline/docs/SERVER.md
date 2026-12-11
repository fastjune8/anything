# 서버 운영 · 보호

## 접속 보호
| 보호 | 기본값 | 바꾸는 곳 |
|---|---|---|
| 서버 전체 동시 접속 | 200 | `MAX_CONNECTIONS` |
| IP 당 동시 접속 | 16 | `MAX_CONN_PER_IP` |
| IP 당 1시간에 만드는 새 계정 | 60 | `MAX_NEW_ACCOUNTS` |
| 접속 후 `hello` 를 기다리는 시간 | 15000ms | `HELLO_TIMEOUT_MS` |
| 연결당 메시지 빈도 | `server/ratelimit.js` `LIMITS` | 코드 |
| 메시지 크기 | 32KB | `server/net.js` |
| 보내기가 밀린 연결 | 128KB 넘으면 위치 생략, 4MB 넘으면 끊음 | 코드 |
| IP 당 HTTP 요청 | 1초 100 (한꺼번에 3000) | `HTTP_RATE` · `HTTP_BURST` |
| IP 당 로그인·가입 시도 | 10분에 30 | `MAX_AUTH_TRIES` |
| IP 당 아이디 만들기 | 1시간에 10 | `MAX_REGISTRATIONS` |
| 비밀번호 틀림 | 5분에 5번(아이디+IP), 30번(아이디) | `server/auth/service.js` |
| 콘텐츠 보안 정책(CSP) 등 보호 헤더 | 게임 화면 | `server/headers.js` |
| 다른 웹사이트에서의 WebSocket 접속 | 거절 (Origin 확인) | `ALLOWED_ORIGINS` (쉼표로 구분) |
| 커스텀 방 비밀번호 | 1분에 5번 틀리면 잠시 막음 | `server/lobby/hub.js` |
| `/perf` · `/status` 의 성능 수치 | 라이브에서는 서버 안에서만 | |
| 스튜디오 저장 API | 개발 서버에서도 이 컴퓨터에서만 | `DEV_REMOTE=1` |

숫자 설정은 `0` 이면 끈다(`HELLO_TIMEOUT_MS` 제외). IP 제한은 이 컴퓨터(127.0.0.1)에서 온 접속은 세지 않는다.

## 서버에서 설정 바꾸기
라이브 서버의 `/etc/frontier.env` 에 `이름=값` 을 한 줄씩 쓰고 `sudo systemctl restart frontline-duel`. 파일이 없으면 기본값. 배포해도 지워지지 않는다.

## 전송량
내 캐릭터 상태(`me`)는 바뀐 값만 보낸다. 로컬 측정 (점령전 봇전, 사람 1명이 받는 양):

| | 압축 끔 | 압축 켬(`WS_COMPRESS=1`) |
|---|---|---|
| 상태 전체를 매번 | 56KB/s | 14KB/s |
| 바뀐 것만 (지금) | 21KB/s | 8.6KB/s |

대신 서버가 차이를 계산한다: 개발용 맥에서 한 사람·한 번에 약 12µs (전체를 보낼 때 1µs). 100명 × 30Hz 면 맥 코어의 약 4%. **Oracle 서버의 CPU(1/8 OCPU)로는 재지 않았다** → 켠 뒤 `curl -s localhost:3000/perf` 의 `cpu`·`late` 를 본다.
압축은 CPU·메모리를 더 쓴다 (예전 측정: 사람 100명에 CPU 37% → 48%, 개발용 맥 VM).

## 계정 저장 (SQLite)
- `data/frontier.db` (Node 내장 SQLite, 22.13 이상). 계정·전적·코인·스킨·배틀패스·친구, 로그인(해시), 신고, 정지. 바뀐 계정만 1.5초 모아 저장, 종료(SIGTERM) 때 남은 것을 저장한다.
- 비밀번호·복구 코드는 scrypt 해시, 로그인 토큰은 SHA-256 해시만 저장한다.
- **처음 켤 때** 예전 `data/accounts.json` 이 있으면 한 번 가져온다. 원본은 그대로 둔다.
- ⚠ **되돌리기(`--rollback`) 주의**: 예전 코드는 `accounts.json` 을 읽는다. 되돌리면 DB 로 옮긴 뒤의 진행(새 계정·코인·전적)은 보이지 않는다.
- `data/backups/frontier-날짜.db`: 하루 한 번, 최근 7일. **같은 서버 디스크**이므로 `./deploy/deploy.sh prod --backup` 으로 내 컴퓨터(`data/remote-backups/`, git 에 올리지 않음)에 가끔 받아 둔다.
- DB 가 손상되면 서버가 켜지지 않는다(빈 DB 로 덮어쓰지 않는다). 되살리기: 서비스를 끄고 백업을 `data/frontier.db` 로 복사, `frontier.db-wal`·`-shm` 을 지우고 켠다.

## 로그인
- 라이브(`APP_ENV=prod`)는 **HTTPS 프록시 뒤(`TRUST_PROXY=1`)일 때만** 로그인 기능이 켜진다. 암호화 없이 비밀번호가 오가지 않게 하기 위해서다. `AUTH=on|off` 로 강제할 수 있다.
- 구글 로그인: [Google Cloud 콘솔](https://console.cloud.google.com/apis/credentials)에서 'OAuth 클라이언트 ID(웹)'를 만들고, 승인된 JavaScript 원본에 게임의 https 주소를 넣은 뒤 `/etc/frontier.env` 에 `GOOGLE_CLIENT_ID=…`. 비워 두면 버튼이 없다. **실제 구글 계정으로는 아직 확인하지 않았다** (가짜 키 서버로만 시험).

## 운영 도구 (서버에 접속해서)
```bash
cd ~/frontline-duel
node server/admin.js stats
node server/admin.js find 이름#1234
node server/admin.js reports 30
node server/admin.js ban <계정 번호> <일수> <이유>     # 접속 중이면 30초 안에 끊긴다
node server/admin.js unban <계정 번호>
node server/admin.js interest              # 상품별 '관심 있어요' 수
node server/admin.js orders 30             # 구매 기록
node server/admin.js refund <구매 번호>     # 지급 회수 (돈은 결제사에서 따로)
# 우편함: 모두에게 또는 한 계정에게. 접속 중이면 30초 안에 도착
node server/admin.js mail all "점검 안내" "내용…\n다음 줄" coins=500 days=14
node server/admin.js mail 12 "보상" "불편을 드려 죄송합니다" banner=bn_slate
node server/admin.js mails
node server/admin.js unmail <우편 번호>    # 거두기 (이미 받은 보상은 그대로)
```
- 우편 보상은 `coins=`(최대 100000) · `banner=` · `skin=`. `all` 우편은 보낼 때 이미 있던 계정만 받는다. 새 계정에게도 주려면 `newcomers=1`.

## 유료 상품 · 보상 광고 (아직 실제 결제·광고 없음)
- 목록과 값: `content/store.json`. 규칙: `server/lobby/billing.js`.
- **라이브(`APP_ENV=prod`)는 항상 꺼져 있다**: '출시 예정'과 관심 받기만. 시험 방식은 `MONETIZE=test`(`npm run dev` 가 켠다)이며 prod 에서는 무시한다. `APP_ENV` 를 빼고 공개 서버를 켜면서 `MONETIZE=test` 를 주지 않는다.
- 산 것은 `orders` 표에서 계산한다. 계정을 지워도 구매 기록은 남긴다.
- 실제 결제를 붙일 때: 결제사의 서버 알림(웹훅)의 서명·금액을 확인한 뒤 `completeOrder`. 환불 알림은 `orders.status = 'refunded'`. CSP(`server/headers.js`)에 결제사·광고사 주소를 추가한다.
- ⚠ 이 기능이 들어간 버전은 DB 판이 올라간다. 그 전 버전으로 `--rollback` 하면 서버가 켜지지 않는다 → 배포 직전에 `--backup`.

## HTTPS (라이브: https://frontiers.run)
Caddy 가 80·443 을 받아 게임 서버(127.0.0.1:3000)로 넘긴다. 새 서버에 다시 만들 때의 순서:
1. 도메인이 서버 IP 를 가리키게 한다.
2. 서버에 Caddy 를 설치하고 `deploy/Caddyfile.example` 을 `/etc/caddy/Caddyfile` 로 옮겨 도메인을 바꾼다.
3. 오라클 콘솔(Security List)과 서버 방화벽에서 80·443 을 연다.
4. `/etc/frontier.env` 에 `TRUST_PROXY=1` 과 `BIND_HOST=127.0.0.1` (**둘 다**. `TRUST_PROXY` 가 없으면 모든 접속이 같은 IP 로 보이고 `/perf` 가 밖에 열린다). 로그인 기능은 이때 켜진다.
5. `deploy/targets.env` 에 `PROD_STATUS_URL=https://도메인`.
6. 구글 로그인: 구글 클라우드 콘솔에서 OAuth 클라이언트 ID(웹)를 만들고 승인된 JavaScript 원본에 `https://도메인` 을 넣은 뒤 `/etc/frontier.env` 에 `GOOGLE_CLIENT_ID=…`.

### 옛 주소에서 계정 옮기기
브라우저의 계정 열쇠는 주소별로 저장되어 새 도메인에서는 보이지 않는다. `/etc/frontier.env` 에 `MOVE_TO=https://도메인` 을 넣으면 서버가 옛 주소(네트워크 주소의 3000 포트 = `http://서버IP:3000`)에 안내 페이지(`server/move/`)를 연다. 3000 포트는 **열어 두어야** 한다 (게임은 127.0.0.1 에서만 받으므로 밖에는 안내 페이지만 보인다).
- 옛 주소로 들어오면 열쇠와 설정을 `#` 뒤에 실어 새 주소로 보낸다. 새 화면은 어느 계정인지 보여 주고 확인을 받은 뒤, 새 열쇠를 받고 옛 열쇠를 폐기한다.
- 옛 주소의 페이지는 암호화가 없다. 옮길 사람이 다 옮기면(몇 주~몇 달) `MOVE_TO` 를 지우고 3000 포트를 닫는다.
- 로컬 시험: `npm run dev` 후 `http://127.0.0.1:포트` 로 접속해 계정을 만들고, 같은 브라우저에서 `http://127.0.0.1:포트/move-preview` 를 연다 (`localhost` 가 새 주소 역할).
## 하지 않은 것
- 서버를 여러 대로 나눌 때의 DB: 지금은 서버 한 대의 SQLite. 나눌 때는 `server/store/` 를 바꾼다 (다른 코드는 SQL 을 모른다).
- 여러 코어·여러 서버로 나누기: 로컬 측정에서는 CPU 여유가 있었다. 방을 워커로 나누는 구조 변경이 필요하다.
- WebRTC(비신뢰 전송): `docs/NETWORK.md` '다음 단계'.
- 대량 트래픽 공격(DDoS) 방어: 게임 코드로 막기 어렵다 (프록시·CDN 의 일).
- 부정행위 자동 정지: 월핵·속도 핵은 서버 판정으로 막혀 있다. 에임봇은 `server/game/cheatwatch.js` 가 의심만 로그(`[의심] 계정 …`)로 남기고(순간 조준 처치 4번 · 명중률 90% 초과 · 머리 75% 초과, 경기당 종류별 한 번), 정지는 운영자가 로그·신고를 보고 `admin.js ban` 으로 한다. 오탐으로 사람을 내쫓지 않기 위해 자동으로 하지 않는다. 기준값은 실제 로그를 보며 조정한다.

## 개인정보 안내
`client/privacy.html` (https://도메인/privacy.html). 수집 항목·보관 기간·외부 업체·브라우저 저장 값이 바뀌면 함께 고친다. 신고 기록은 1년 뒤 서버가 지우고, `--backup` 은 30일 지난 내려받은 사본을 지운다.

## 이용 통계 (PostHog) · 감시 (UptimeRobot)
기본은 **꺼져 있다**. 서버의 `/etc/frontier.env` 에 아래를 넣고 재시작하면 켜진다.
```
POSTHOG_KEY=phc_...                    # PostHog 프로젝트 키 (브라우저에 공개되는 값. 개인 API 키 phx_… 는 넣지 않는다)
POSTHOG_HOST=https://us.i.posthog.com  # EU 프로젝트면 https://eu.i.posthog.com
```
| 사건 | 언제 | 함께 보내는 값 |
|---|---|---|
| `$pageview` | 페이지를 열었다 | 유입 사이트 |
| `lobby_entered` | 서버에 접속해 로비에 들어왔다 | `load_seconds` |
| `match_joined` | 경기에 들어갔다 · 재매치 | `mode` `map` `custom` `rematch` |
| `match_completed` | 경기가 끝까지 갔다 | `mode` `result` `match_seconds` |
| `match_left` | 경기 중에 나가기를 눌렀다 (탭을 닫은 것은 빠진다) | `mode` |
| `shop_opened` · `pass_opened` | 상점 · 배틀패스를 열었다 | |
| `store_opened` | 상점의 특별 상품 탭을 열었다 | |
| `store_interest` | '관심 있어요'를 눌렀다 | `product` |
| `checkout_test` · `ad_started` · `ad_rewarded` | 시험 결제 · 광고 (개발 서버) | `product` `kind` `test` |

- 닉네임·채팅·계정 토큰·방 이름은 보내지 않는다. 사람은 브라우저에 만든 무작위 번호(`fd_aid`)로 구분하고, 추적 거부(DNT·GPC)를 켠 브라우저는 보내지 않는다.
- 접속 IP 는 PostHog 에 전달된다. 저장하지 않으려면 PostHog 프로젝트 설정에서 IP 버리기를 켠다. 켜기 전에 **개인정보 안내**에 통계 수집을 적는다.
- 서버가 살아 있는지는 UptimeRobot 에 `https://도메인/status` 를 HTTP(s) 모니터로 등록한다 (코드 설정 없음).
