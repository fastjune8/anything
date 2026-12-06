// 유료 상품 · 보상 광고 · 구매 의향 (server/lobby/billing.js · shared/store.js)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer, connect, check, failed, sleep, ROOT } from './helpers.mjs';
import { PRODUCTS, ADS } from '../shared/store.js';
import { SHOP_SKINS, START_COINS, dailyOffer } from '../shared/shop.js';

console.log('[목록]');
check([...PRODUCTS.values()].every(p => p.soon || p.passPremium || p.skins.every(id => SHOP_SKINS.has(id))), '파는 상품은 있는 스킨을 준다');
check(Array.from({ length: 200 }, (_, d) => dailyOffer(d)).every(o => ![o.featured, ...o.list].includes('pioneer')), '유료 전용 스킨은 코인 상점에 진열하지 않는다');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-store-'));
const servers = [], clients = [];
const start = async env => { const s = await startServer(env); servers.push(s); return s; };
const open = async (s, name, token) => { const c = await connect(s.port, name, token).ready(); clients.push(c); return c; };
// 보내고, 그 뒤에 온 첫 store 상태까지 기다린다
async function ask(c, m) {
  const seen = c.all('store').length;
  c.send(m);
  for (let i = 0; i < 200; i++) { const r = c.all('store')[seen]; if (r) { await sleep(220); return r; } await sleep(30); }
  throw new Error(`답 없음: ${m.t}`);
}
const last = (c, t) => c.all(t).at(-1);
const wallet = c => last(c, 'profile')?.me ?? c.acc;

try {
  console.log('[결제 · 광고가 닫힌 서버]');
  for (const [label, env] of [['설정이 없으면', {}], ['라이브(prod)는 MONETIZE=test 여도', { APP_ENV: 'prod', MONETIZE: 'test' }]]) {
    const s = await start(env), c = await open(s, '손님');
    const st = await ask(c, { t: 'order', id: 'starter' });
    check(st.mode === 'off' && st.bought.length === 0 && !c.find('profile', m => m.me.owned.includes('pioneer')), `${label} 살 수 없다`);
    await ask(c, { t: 'adstart', kind: 'coins' });
    check(!c.find('ad') && wallet(c).coins === START_COINS, `${label} 광고 보상이 없다`);
    await ask(c, { t: 'want', id: 'starter' });
    const w = await ask(c, { t: 'want', id: 'ad_coins' });
    check(w.interest.includes('starter') && w.interest.includes('ad_coins'), '관심은 받는다');
    const bad = await ask(c, { t: 'want', id: 'nothing<script>' });
    check(bad.interest.length === 2, '없는 상품의 관심은 버린다');
    s.stop();
  }

  console.log('[시험 방식: 구매]');
  const env = { PERSIST: 'on', DATA_DIR: dir, MONETIZE: 'test', AD_SECONDS: '1' };
  let S = await start(env);
  const a = await open(S, '구매자'), token = a.find('hi').token;
  await ask(a, { t: 'order', id: 'starter' });
  check(!wallet(a).owned.includes('pioneer'), '손님 계정은 살 수 없다 (로그인 필요)');
  a.send({ t: 'auth', op: 'register', login: 'buyer_one', password: 'correct-horse-9' });
  check((await a.waitFor('auth', m => m.ok)) !== null, '가입');
  await sleep(300);
  let st = await ask(a, { t: 'order', id: 'starter' });
  check(wallet(a).owned.includes('pioneer') && wallet(a).badge === 'pioneer' && st.bought.includes('starter'), '첫 구매 팩: 스킨과 칭호');
  await ask(a, { t: 'order', id: 'starter' });
  await ask(a, { t: 'order', id: 'pass_s2' });
  await ask(a, { t: 'order', id: 'nope' });
  a.send({ t: 'lo', skins: { ar: 'pioneer', awm: 'desperado' } });
  const lo = await a.waitFor('lo', m => m.skins);
  check(lo.skins.ar === 'pioneer' && !lo.skins.awm, '산 것만 장착된다');

  console.log('[시험 방식: 보상 광고]');
  await sleep(300);
  a.send({ t: 'adstart', kind: 'coins' });
  let ad = await a.waitFor('ad');
  await ask(a, { t: 'addone', id: ad.id });
  check(wallet(a).coins === START_COINS && !a.find('adreward'), '광고가 끝나기 전에는 보상이 없다');
  await sleep(1000);
  await ask(a, { t: 'addone', id: ad.id });
  check(wallet(a).coins === START_COINS + ADS.coins.amount, '끝까지 보면 코인');
  await ask(a, { t: 'addone', id: ad.id });
  check(wallet(a).coins === START_COINS + ADS.coins.amount, '같은 광고로 두 번 받지 못한다');
  for (let i = 1; i < ADS.coins.perDay; i++) {
    const seen = a.all('ad').length;
    a.send({ t: 'adstart', kind: 'coins' });
    await sleep(1100);
    await ask(a, { t: 'addone', id: a.all('ad')[seen].id });
  }
  const seen = a.all('ad').length;
  st = await ask(a, { t: 'adstart', kind: 'coins' });
  check(wallet(a).coins === START_COINS + ADS.coins.amount * ADS.coins.perDay && st.ads.coins === 0 && a.all('ad').length === seen, `하루 ${ADS.coins.perDay}번까지`);
  a.send({ t: 'adstart', kind: 'trial', skin: 's1_aurora' });
  await sleep(300);
  check(a.all('ad').length === seen, '배틀패스 보상 스킨은 체험할 수 없다');
  a.send({ t: 'adstart', kind: 'trial', skin: 'desperado' });
  await sleep(1100);
  await ask(a, { t: 'addone', id: a.all('ad')[seen].id });
  const left = wallet(a).trials.desperado;
  check(left > (ADS.trial.hours - 1) * 3600000 && !wallet(a).owned.includes('desperado'), '체험: 남은 시간이 오고, 가진 것으로 치지 않는다');
  a.send({ t: 'lo', skins: { awm: 'desperado' } });
  check((await a.waitFor('lo', m => m.skins?.awm === 'desperado')) !== null, '체험 중에는 장착된다');

  console.log('[기록 · 환불]');
  S.stop(); await sleep(500);
  const admin = (...args) => execFileSync(process.execPath, ['server/admin.js', ...args], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' });
  const orders = admin('orders');
  check(/starter\s+5900원\s+test\s+paid/.test(orders) && orders.trim().endsWith('1개'), '구매 기록은 한 건', orders);
  admin('refund', /#(\d+)/.exec(orders)[1]);
  S = await start(env);
  const b = await open(S, '', token);
  check(!b.acc.owned.includes('pioneer') && b.acc.badge === null && !b.find('hi').skins.ar, '환불하면 스킨·칭호가 회수되고 벗겨진다');
} catch (e) {
  console.error(e); check(false, '예외', e.message);
} finally {
  for (const c of clients) c.close();
  for (const s of servers) s.stop();
  await sleep(300);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
