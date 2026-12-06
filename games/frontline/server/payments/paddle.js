// Paddle(판매 대행사) 결제 알림 처리. 돈이 오가는 곳이라 규칙을 짧게 둔다:
//   1) 알림은 서명(HMAC-SHA256, 원문 그대로)이 맞아야 읽는다  2) 무엇을 샀는지는 알림의 가격 ID 로 정한다 (브라우저의 말은 안 믿음)
//   3) 같은 알림·같은 거래는 한 번만 처리  4) 이상하면 200 으로 받고 기록만 남긴다 (재전송 폭주 방지), 서명이 틀리면 400
//   지급은 billing.js 의 주문 기록으로만 한다 → 환불은 기록 상태만 바꾸면 회수된다. 배틀패스는 계정의 premium 값을 켜고 끈다
import crypto from 'node:crypto';
import { PADDLE } from '../config.js';
import { productByPrice, PRODUCTS } from '../../shared/store.js';
import { grantPremium } from '../lobby/economy.js';
import { getAccount, addPaidOrder, orderByRef, setOrderStatus, recordEvent, seenEvent, withTransaction, touch } from '../store/repo.js';
const report = (kind, why) => console.warn(`[결제] ${kind}: ${why}`); // /diag 의 최근 경고에 남는다

export const TOLERANCE_S = 300; // 서명 시각이 이보다 오래되면 거부 (다시 보내기 공격)
const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Paddle-Signature: "ts=1671552777;h1=abcd…" — raw 는 받은 그대로의 본문 문자열
export function verifySignature(raw, header, secret, nowMs = Date.now()) {
  if (typeof header !== 'string' || !secret) return false;
  const parts = Object.fromEntries(header.split(';').map(x => x.split('=')).filter(x => x.length === 2));
  const ts = Number(parts.ts);
  if (!Number.isInteger(ts) || !parts.h1 || Math.abs(nowMs / 1000 - ts) > TOLERANCE_S) return false;
  return same(parts.h1, hmac(secret, `${ts}:${raw}`));
}

// 결제창에 실어 보내는 custom_data: 누구의 어떤 상품인지. 서명해서 중간에 바꾸지 못하게 한다
export const signCustom = (secret, acc, product) => ({ acc, product, sig: hmac(secret, `custom:${acc}:${product}`).slice(0, 32) });
export const checkCustom = (secret, c) => !!c && Number.isInteger(c.acc) && typeof c.product === 'string' && typeof c.sig === 'string' && same(c.sig, hmac(secret, `custom:${c.acc}:${c.product}`).slice(0, 32));

// 알림 하나 처리. 반환: 기록용 결과 글자 ('granted' · 'refunded' · 'ignored:이유' · …)
export function applyEvent(ev, cfg = PADDLE) {
  const d = ev.data || {};
  if (ev.event_type === 'transaction.completed') return completed(d, cfg);
  if (ev.event_type === 'adjustment.created' || ev.event_type === 'adjustment.updated') return adjusted(d);
  return 'ignored:type';
}

function completed(d, cfg) {
  const price = d.items?.[0]?.price?.id, product = productByPrice(cfg.env, price);
  if (!product || (d.items || []).length !== 1) return 'ignored:product';
  if (!checkCustom(cfg.secret, d.custom_data)) return 'ignored:custom';
  if (d.custom_data.product !== product.id) return 'ignored:mismatch'; // 결제창에 실린 상품과 실제 가격이 다르다
  const a = getAccount(d.custom_data.acc);
  if (!a) return 'ignored:account';
  const amount = Number(d.details?.totals?.grand_total);
  const fresh = addPaidOrder(a.id, product.id, Number.isFinite(amount) ? amount : 0, 'paddle', String(d.id), { skins: product.skins || [], badge: product.badge || null, passPremium: !!product.passPremium }, d.currency_code || null);
  if (!fresh) return 'duplicate';
  if (product.passPremium) grantPremium(a);
  return 'granted';
}

// 환불·차지백(승인된 것). 부분 환불은 기록만 한다 — 지급을 회수할지는 운영자가 본다
function adjusted(d) {
  if (!['refund', 'chargeback'].includes(d.action) || d.status !== 'approved') return 'ignored:adjustment';
  if (d.type === 'partial') return 'ignored:partial';
  const order = orderByRef('paddle', String(d.transaction_id));
  if (!order) return 'ignored:no_order';
  if (order.status === 'refunded') return 'duplicate';
  setOrderStatus(order.id, 'refunded');
  const a = getAccount(order.account);
  if (a && a.pass && PRODUCTS.get(order.product)?.passPremium) { a.pass.premium = false; touch(a); }
  return 'refunded';
}

// HTTP 에서 부른다. 반환: { status, body } — 서명이 틀리면 400, 나머지는 모두 200
export function handleWebhook(raw, header, cfg = PADDLE, nowMs = Date.now()) {
  if (!cfg) return { status: 404, body: 'off' };
  if (!verifySignature(raw, header, cfg.secret, nowMs)) { report('서명 오류', '알림의 서명이 맞지 않아 거부함'); return { status: 400, body: 'bad signature' }; }
  let ev;
  try { ev = JSON.parse(raw); } catch { return { status: 400, body: 'bad json' }; }
  if (typeof ev.event_id !== 'string' || typeof ev.event_type !== 'string') return { status: 400, body: 'bad event' };
  if (seenEvent(ev.event_id)) return { status: 200, body: 'duplicate' };
  const result = withTransaction(() => { // 주문 기록과 알림 기록은 함께 저장되거나 함께 취소된다
    const r = applyEvent(ev, cfg);
    recordEvent(ev.event_id, ev.event_type, String(ev.occurred_at || ''), r);
    return r;
  });
  if (result.startsWith('ignored')) report('무시한 알림', `${ev.event_type} ${ev.event_id} → ${result}`);
  return { status: 200, body: result };
}
