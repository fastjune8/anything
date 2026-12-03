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
| 다른 웹사이트에서의 WebSocket 접속 | 거절 (Origin 확인) | `ALLOWED_ORIGINS` (쉼표로 구분) |
| 커스텀 방 비밀번호 | 1분에 5번 틀리면 잠시 막음 | `server/lobby/hub.js` |
| `/perf` · `/status` 의 성능 수치 | 라이브에서는 서버 안에서만 | |
| 스튜디오 저장 API | 개발 서버에서도 이 컴퓨터에서만 | `DEV_REMOTE=1` |

숫자 설정은 `0` 이면 끈다(`HELLO_TIMEOUT_MS` 제외). IP 제한은 이 컴퓨터(127.0.0.1)에서 온 접속은 세지 않는다.

## 서버에서 설정 바꾸기
라이브 서버의 `/etc/frontier.env` 에 `이름=값` 을 한 줄씩 쓰고 `sudo systemctl restart frontline-duel`. 파일이 없으면 기본값. 배포해도 지워지지 않는다.

## 압축 (`WS_COMPRESS=1`, 기본 꺼짐)
로컬 측정 (4코어 맥의 VM, 사람 100명 + 점령전, 30초, `tools/netsim/prodload.mjs`):

| | 실제 전송 | 서버 CPU (코어 1개 = 100%) | 메모리 |
|---|---|---|---|
| 끔 | 48.0Mbps | 약 37% | 122MB |
| 켬 | 11.0Mbps | 약 48% | 131~139MB |

현재 Oracle Micro 의 한도(50Mbps)로는 압축 없이 100명이 빠듯하다. **Oracle 서버의 CPU 로는 재지 않았다** (CPU 가 1/8 OCPU 라 여유가 훨씬 적다). 켠 뒤 서버 안에서 `curl -s localhost:3000/perf` 로 `cpu`·`late` 를 확인한다.

## 계정 저장
- `data/accounts.json`: 전적과 함께 코인·산 스킨(상점)·배틀패스 진행도 여기에 있다. 임시 파일에 쓴 뒤 교체한다. 종료(SIGTERM)할 때 남은 변경을 저장한다.
- `data/backups/accounts-날짜.json`: 하루 한 번, 최근 7일. **같은 서버 디스크**에 있으므로 서버 자체를 잃는 상황에는 대비가 안 된다 → 가끔 다른 컴퓨터로 복사한다.
- 파일이 손상되면 서버가 켜지지 않는다(덮어쓰기 방지). 되살리기: 백업을 `data/accounts.json` 으로 복사하고 재시작.

## HTTPS (아직 적용 안 함 · 도메인이 필요)
지금은 HTTP 라서 계정 토큰·채팅·방 비밀번호가 암호화되지 않는다.
1. 도메인을 만들고 서버 IP 를 가리키게 한다.
2. 서버에 Caddy 를 설치하고 `deploy/Caddyfile.example` 을 `/etc/caddy/Caddyfile` 로 옮겨 도메인을 바꾼다.
3. 오라클 콘솔(Security List)과 서버 방화벽에서 80·443 을 연다.
4. `/etc/frontier.env` 에 `TRUST_PROXY=1` 과 `BIND_HOST=127.0.0.1` (**둘 다**. `TRUST_PROXY` 가 없으면 모든 접속이 같은 IP 로 보이고 `/perf` 가 밖에 열린다).
5. `deploy/targets.env` 에 `PROD_STATUS_URL=https://도메인`.
6. 3000 포트는 닫는다. 배포 스크립트가 서버 방화벽에서 다시 열지만 `BIND_HOST` 때문에 밖에서는 접속되지 않는다.
주소가 바뀌면 브라우저에 저장된 토큰이 따라가지 않아 **기존 손님 계정이 새 계정으로 보인다**. 유저에게 알릴 방법이나 계정 옮기기를 먼저 정한다.

## 하지 않은 것
- DB: 100명 규모에서는 JSON 파일로 충분하다고 보고 두었다. 계정이 수만 개가 되거나 서버를 여러 대로 나누면 `server/lobby/accounts.js` 를 바꾼다.
- 여러 코어·여러 서버로 나누기: 로컬 측정에서는 CPU 여유가 있었다. 방을 워커로 나누는 구조 변경이 필요하다.
- WebRTC(비신뢰 전송): `docs/NETWORK.md` '다음 단계'.
- HTTP 요청 빈도 제한, 대량 트래픽 공격(DDoS) 방어: 게임 코드로 막기 어렵다 (프록시·CDN 의 일).
