// 특별 상품 · 광고 보상 브라우저 테스트 (실제 Chrome): 닫힌 방식(관심만) → 시험 방식(로그인 → 구매 → 장착 · 광고 코인 · 스킨 체험)
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer, check, failed, sleep } from './helpers.mjs';
import { PRODUCTS, ADS } from '../shared/store.js';
import { START_COINS } from '../shared/shop.js';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(CHROME)) { console.log(`Chrome 을 찾을 수 없어 브라우저 테스트를 건너뜁니다 (${CHROME}). CHROME_PATH 로 지정하세요.`); process.exit(0); }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const servers = [], errors = [], shots = process.env.SHOT_DIR;
const closeBanner = page => page.evaluate(() => { for (const d of document.body.children) if (d.textContent.startsWith('⚠')) d.click(); });
let last = null;
async function open(env, size = { width: 1280, height: 720 }) {
  await last?.close(); // 앞 화면의 3D 그리기가 남아 있으면 다음 화면이 아주 느리게 뜬다
  for (const s of servers) s.stop();
  const srv = await startServer({ BOT_FILL: '0', ...env }); servers.push(srv);
  last = await browser.newContext({ viewport: size });
  const page = await last.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://localhost:${srv.port}/?nolock`);
  await page.waitForFunction(() => window.__g && window.__g.lobby.me && window.__g.lobby.shop, null, { timeout: 60000 });
  await closeBanner(page);
  await page.click('#nav [data-pg="shop"]');
  await page.click('#shopTabs [data-tab="store"]');
  await page.waitForSelector('#storeBox .pcard', { timeout: 5000 });
  return page;
}
const shot = async (page, name) => { if (shots) { await sleep(800); await page.screenshot({ path: `${shots}/${name}.png` }); } };
const text = (page, sel) => page.textContent(sel);

try {
  console.log('[닫힌 방식 (라이브와 같음)]');
  const off = await open({});
  check(await off.locator('#storeBox .pcard').count() === PRODUCTS.size + 2, '상품과 광고 보상 카드');
  check(await off.locator('#storeBox [data-order]').count() === 0 && (await text(off, '#storeBox .snote')).includes('아직 열리지 않았습니다'), '구매 단추가 없고 안내가 있다');
  await off.click('#storeBox [data-product="starter"] [data-want="starter"]');
  await off.waitForFunction(() => window.__g.lobby.store.interest.includes('starter'), null, { timeout: 5000 });
  check((await text(off, '#storeBox [data-product="starter"] .buy')).includes('관심 기록됨'), '관심 있어요 → 기록됨');
  await shot(off, 'store-off');
  await off.click('#shopTabs [data-tab="today"]');
  await off.click('#shopCards .scard[data-skin="desperado"] .look');
  check((await text(off, '#featBuy .trial')).includes('출시 예정') && await off.isVisible('#shopCards'), '스킨 미리보기: 광고 체험은 출시 예정');
  await shot(off, 'shop-off-trial');

  console.log('[시험 방식]');
  const page = await open({ MONETIZE: 'test', AD_SECONDS: '1' });
  check((await text(page, '#storeBox [data-product="starter"] .buy')).includes('로그인하고 구매'), '손님은 로그인부터');
  await page.evaluate(() => window.__g.net.send({ t: 'auth', op: 'register', login: 'shopper_one', password: 'correct-horse-9' }));
  await page.waitForFunction(() => window.__g.lobby.me.link.login === 'shopper_one', null, { timeout: 10000 });
  await page.click('#shopTabs [data-tab="store"]');
  await page.waitForSelector('#storeBox [data-order="starter"]', { timeout: 5000 });
  await shot(page, 'store-test');
  await page.click('#storeBox [data-order="starter"]');
  check((await text(page, '#storeBox [data-order="starter"]')).includes('한 번 더'), '한 번 누르면 확인');
  await page.click('#storeBox [data-order="starter"]');
  await page.waitForFunction(() => window.__g.lobby.me.badge === 'pioneer', null, { timeout: 5000 });
  check((await text(page, '#meBadge')).length > 0 && (await text(page, '#storeBox [data-product="starter"] .buy')).includes('보유 중'), '구매: 칭호가 붙고 보유 중');
  await page.click('#storeBox [data-product="ad_coins"] .buy');
  await page.waitForSelector('#adBox:not([hidden])', { timeout: 5000 });
  check(await page.isDisabled('#adClaim'), '광고가 끝나기 전에는 받을 수 없다');
  await shot(page, 'ad-window');
  await page.waitForFunction(() => !document.getElementById('adClaim').disabled, null, { timeout: 5000 });
  await page.click('#adClaim');
  await page.waitForFunction(n => window.__g.lobby.me.coins === n, START_COINS + ADS.coins.amount, { timeout: 5000 });
  check(!(await page.isVisible('#adBox')), '광고 보상: 코인');
  await page.click('#shopTabs [data-tab="today"]');
  await page.click('#shopCards .scard[data-skin="desperado"] .look');
  await page.click('#featBuy .trial');
  await page.waitForFunction(() => !document.getElementById('adClaim').disabled, null, { timeout: 5000 });
  await page.click('#adClaim');
  await page.waitForFunction(() => window.__g.lobby.trialEnds.desperado > Date.now(), null, { timeout: 5000 });
  check((await text(page, '#featBuy .buy')).includes('저격') || (await text(page, '#featBuy .buy')).includes('장착'), '체험: 장착 단추');
  await page.click('#featBuy .buy');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('fd_gunskin') || '{}').awm === 'desperado', null, { timeout: 5000 });
  check((await text(page, '#featBuy .buy')).includes('구매') || (await text(page, '#featBuy .buy')).includes('부족'), '장착한 뒤에는 큰 단추가 구매로');
  await shot(page, 'shop-trial');
  await page.click('#nav [data-pg="locker"]');
  await page.reload();
  await page.waitForFunction(() => window.__g && window.__g.lobby.me, null, { timeout: 30000 });
  check(await page.evaluate(() => window.__g.lobby.me.owned.includes('pioneer') && window.__g.lobby.trialEnds.desperado > Date.now()), '새로고침 후에도 유지');

  console.log('[좁은 화면]');
  const small = await open({ MONETIZE: 'test' }, { width: 960, height: 600 });
  check(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로로 넘치지 않는다');
  await shot(small, 'store-small');
  check(errors.length === 0, '화면 오류 없음', errors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(e); check(false, '예외', e.message);
} finally {
  await browser.close();
  for (const s of servers) s.stop();
}
process.exit(failed() ? 1 : 0);
