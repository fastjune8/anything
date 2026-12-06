// Paddle 결제: 서명 · 상품/가격 확인 · 중복 알림 · 환불 · 배틀패스 · HTTP 경로
process.env.APP_ENV = 'test';
process.env.PADDLE_CLIENT_TOKEN = 'test_token';
process.env.PADDLE_WEBHOOK_SECRET = 'whsec_test';
process.env.PADDLE_ENV = 'sandbox';
delete process.env.PERSIST;
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'paddle-'));
const { handleWebhook, verifySignature, signCustom, checkCustom } = await import('../server/payments/paddle.js');
const { createAccount, getAccount } = await import('../server/store/repo.js');
const { PRODUCTS } = await import('../shared/store.js');
const { entitlements } = await import('../server/lobby/billing.js');
const { PADDLE } = await import('../server/config.js');

const SECRET = 'whsec_test', now = Date.now();
const sign = (raw, ts = Math.floor(now / 1000), secret = SECRET) => `ts=${ts};h1=${crypto.createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex')}`;
// 시험용 가격 ID 를 상품에 심는다 (실제 값은 Paddle 대시보드에서 만든 뒤 content/store.json 에 채움)
PRODUCTS.get('starter').paddle.sandbox = 'pri_starter'; PRODUCTS.get('pass_premium').paddle.sandbox = 'pri_pass';
const acc = createAccount({ tag: '0001' }), id = acc.id ?? acc;
const a = getAccount(typeof id === 'number' ? id : acc.id);
assert.ok(PADDLE, 'PADDLE 설정이 켜져야 한다');

const done = (txn, price, product, over = {}) => JSON.stringify({ event_id: `evt_${txn}`, event_type: 'transaction.completed', occurred_at: '2026-12-06T00:00:00Z',
  data: { id: txn, currency_code: 'USD', items: [{ price: { id: price } }], details: { totals: { grand_total: '590' } }, custom_data: signCustom(SECRET, a.id, product), ...over } });
const post = raw => handleWebhook(raw, sign(raw));

// 서명
assert.equal(verifySignature('x', sign('x'), SECRET, now), true);
assert.equal(verifySignature('x', sign('x'), 'other', now), false, '다른 키');
assert.equal(verifySignature('xx', sign('x'), SECRET, now), false, '본문이 바뀜');
assert.equal(verifySignature('x', sign('x', Math.floor(now / 1000) - 3600), SECRET, now), false, '오래된 서명');
assert.equal(verifySignature('x', undefined, SECRET, now), false);
assert.equal(handleWebhook('{}', 'ts=1;h1=bad').status, 400);

// custom_data 서명
assert.equal(checkCustom(SECRET, signCustom(SECRET, 5, 'starter')), true);
assert.equal(checkCustom(SECRET, { ...signCustom(SECRET, 5, 'starter'), acc: 6 }), false);

// 구매 지급
let r = post(done('txn_1', 'pri_starter', 'starter'));
assert.deepEqual([r.status, r.body], [200, 'granted']);
assert.ok(entitlements(a).skins.has('pioneer') && entitlements(a).badges.has('pioneer'));
// 같은 알림, 같은 거래(다른 알림 번호)는 한 번만
assert.equal(post(done('txn_1', 'pri_starter', 'starter')).body, 'duplicate');
const again = JSON.parse(done('txn_1', 'pri_starter', 'starter')); again.event_id = 'evt_other';
assert.equal(post(JSON.stringify(again)).body, 'duplicate');
// 상품 불일치 · 모르는 가격 · 위조된 custom_data → 지급 없음
assert.equal(post(done('txn_2', 'pri_pass', 'starter')).body, 'ignored:mismatch');
assert.equal(post(done('txn_3', 'pri_nope', 'starter')).body, 'ignored:product');
assert.equal(post(done('txn_4', 'pri_pass', 'pass_premium', { custom_data: { acc: a.id, product: 'pass_premium', sig: 'x' } })).body, 'ignored:custom');
assert.notEqual(a.pass?.premium, true);

// 배틀패스
assert.equal(post(done('txn_5', 'pri_pass', 'pass_premium')).body, 'granted');
assert.equal(a.pass.premium, true);
// 환불: 부분은 무시, 전체는 회수, 같은 환불 알림은 한 번
const adj = (n, over) => JSON.stringify({ event_id: `evt_adj${n}`, event_type: 'adjustment.created', occurred_at: '2026-12-07T00:00:00Z', data: { action: 'refund', status: 'approved', type: 'full', transaction_id: 'txn_5', ...over } });
assert.equal(post(adj(1, { type: 'partial' })).body, 'ignored:partial');
assert.equal(post(adj(2, { status: 'pending_approval' })).body, 'ignored:adjustment');
assert.equal(a.pass.premium, true);
assert.equal(post(adj(3)).body, 'refunded');
assert.equal(a.pass.premium, false);
assert.equal(post(adj(4)).body, 'duplicate');
// 스타터 환불 → 스킨 회수
assert.equal(post(adj(5, { transaction_id: 'txn_1' })).body, 'refunded');
assert.ok(!entitlements(a).skins.has('pioneer'));

console.log('paddle 테스트 통과');
process.exit(0);
