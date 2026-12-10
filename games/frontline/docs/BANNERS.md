# 프로필 배너

로비 파티 무대에서 내 자리(파티원에게도 보인다)를 꾸미는 장식. 전투·판정에 아무 영향이 없다.

- 목록·그림·값: `content/banners.json`, 규칙·검사: `shared/banners.js` (잘못된 데이터는 서버가 뜰 때 오류로 막는다)
- 얻는 길은 배너마다 하나: `free`(누구나, 기본 배너) · `price`(상점에서 코인, 항상 판다) · `season`(그 시즌 배틀패스 보상 전용 — 값이 없고 상점에 없다)
- 그림은 데이터로 정한다 — `art`: `bg` 위아래 색 둘, `pattern`(stripes · chevrons · rings · grid · diamonds · rays · waves · dots · bars), `ink`(무늬 색), `glow`(문양 색), `emblem`(문양), `fx`(shimmer 반짝임 · pulse 맥동, 선택). 새 무늬·문양은 `client/css/banner.css` 와 `shared/banners.js` 의 `EMBLEMS` 에 추가
- 계정: `banners`(가진 목록)와 `banner`(단 것, 없으면 기본). 코인으로 산 스킨(`owned`)과 따로 둔다
- 서버(`server/lobby/economy.js` · `store.js`): `bbuy`(코인으로 사고 바로 달기) · `bequip`(가진 것만 달기, 기본은 누구나). 파티원에게는 `party` 메시지의 `members[].banner` 로 전해진다
- 배틀패스: `content/pass.json` 보상 `{ "type": "banner", "id": "bn_s1_…" }` (이 시즌 전용 배너만 — 아니면 서버가 뜰 때 오류)
- 화면: 상점 "프로필 배너" 탭 `client/js/lobbybanner.js` · 보관함 "내 배너" 탭 `client/js/lobby/locker.js` (가진 것만 보여 주고 바로 장착) · 파티 무대 `client/js/lobby/party.js` · 패스 칸 `client/js/lobbypass.js`
- 새 시즌: 시즌 배너(`season`)를 새 id 로 추가하고 `pass.json` 에 넣는다. 지난 시즌 배너는 받은 사람 계정에 남는다 (시즌이 지나면 받을 길은 없다)
- 시험: `node tests/run.mjs banners`
