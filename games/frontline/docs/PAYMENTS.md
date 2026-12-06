# 실제 결제 (Paddle)

판매 대행사(Merchant of Record) Paddle 이 결제·세금·환불 접수를 맡고, 이 서버는 **Paddle 알림(웹훅)을 검증한 뒤에만** 지급한다.
유료 재화는 없다 — 코인은 경기·보상 광고로만 얻는다. (코인을 현금으로 팔거나 "아이템"으로 이름만 바꿔 파는 우회는 Paddle 정책상 하지 않는다.)

## 흐름
1. 브라우저 `{t:'order', id}` → 서버가 상품·로그인·소유·허용 계정을 확인 → `{t:'checkout', priceId, token, env, custom}` 응답.
2. 브라우저(client/js/paddle.js)가 Paddle.js 를 그때 불러와 결제창을 연다. `custom` 은 서버가 서명한 `{acc, product, sig}`.
3. 결제가 끝나면 Paddle 이 `POST /payments/paddle` 로 알림. `server/payments/paddle.js`:
   서명(HMAC-SHA256, 원문 본문, 5분 허용) → 이미 처리한 `event_id` 면 무시 → **가격 ID 로 상품 결정** → `custom.product` 와 일치 확인 → 주문 기록(`orders`, 거래 ID 로 중복 방지) → 배틀패스면 premium 켜기.
4. 환불·차지백(`adjustment.*`, approved, full): 주문 상태 `refunded` → 스킨·칭호는 주문에서 계산하므로 자동 회수, 배틀패스는 premium 끔. 부분 환불은 기록만(운영자 판단). 이미 받은 패스 보상 코인은 자동 회수하지 않는다.
5. 알림 처리 결과는 `payment_events` 표와 `/diag` 의 최근 경고(`[결제]`)에 남는다. 서명 오류만 400, 나머지는 200(재전송 폭주 방지), 서버 오류는 500(재전송됨).

## 켜는 법 (비밀 값은 서버의 `/etc/frontier.env` 에만. git·채팅 금지)
| 변수 | 뜻 |
|---|---|
| `PADDLE_ENV` | `sandbox`(기본) 또는 `production` |
| `PADDLE_CLIENT_TOKEN` | 브라우저용 공개 토큰 |
| `PADDLE_WEBHOOK_SECRET` | 알림 서명 키 (비밀) |
| `PADDLE_ALLOW` | 쉼표로 나눈 계정 번호. 있으면 그 계정만 결제 (소프트 런치) |

세 값 중 토큰·비밀이 없으면 결제는 꺼져 있고(`mode: off`) 기존 동작 그대로다. 켜면 `mode: live` → 배틀패스 프리미엄은 **현금 구매만**(코인 구매 닫힘).
`content/store.json` 의 각 상품 `paddle.sandbox / live` 에 Paddle 대시보드의 가격 ID(`pri_…`)를 채운다. 빈 상품은 `closed`. `/diag` 의 `payments.missingPriceIds` 로 확인.

## 샌드박스 점검 목록 (키를 받은 뒤)
- 알림 주소 `https://frontiers.run/payments/paddle` 을 Paddle 대시보드에 등록, 이벤트: `transaction.completed`, `adjustment.created`, `adjustment.updated`.
- 결제창이 CSP 에 막히지 않는지 브라우저 콘솔 확인 (`server/headers.js` 에 `https://cdn.paddle.com`, `https://*.paddle.com` 을 넣어 두었다 — 필요한 도메인이 더 있으면 추가).
- 세 상품(팩·스킨·패스) 구매 → 지급, 환불 → 회수. 같은 알림 재전송 → 중복 지급 없음.
- 환불 알림이 구매 알림보다 먼저 오면 `ignored:no_order` 로 무시된다(드묾). Paddle 대시보드에서 재전송.

## 아직 안 한 것
광고(보상 광고 네트워크 심사·CSP·EU 동의), privacy/terms 갱신, 소프트 런치 후 정식 공개. Paddle 의 한국 개인사업자 셀러 가능 여부와 게임 아이템·패스 판매 허용 여부는 Paddle 에 직접 확인해야 한다.
