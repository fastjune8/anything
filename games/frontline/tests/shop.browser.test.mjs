// 상점 브라우저 테스트 (실제 Chrome): 코인 표시 → 상점 → 두 번 눌러 구매 → 장착 → 보관함 → 새로고침 후 유지 → 다른 사람 화면
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer, connect, check, failed, sleep } from './helpers.mjs';
import { SHOP_SKINS, START_COINS, MODEL_SKINS } from '../shared/shop.js';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(CHROME)) { console.log(`Chrome 을 찾을 수 없어 브라우저 테스트를 건너뜁니다 (${CHROME}). CHROME_PATH 로 지정하세요.`); process.exit(0); }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const servers = [], errors = [];
const shots = process.env.SHOT_DIR;
// 헤드리스 Chrome 의 "GPU 가속 없음" 안내 띠가 위쪽 메뉴를 가린다 → 누르면 닫힌다
const closeBanner = page => page.evaluate(() => { for (const d of document.body.children) if (d.textContent.startsWith('⚠')) d.click(); });
async function open(srv) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://localhost:${srv.port}/?nolock`);
  await page.waitForFunction(() => window.__g && window.__g.lobby.me && window.__g.lobby.shop, null, { timeout: 30000 });
  await closeBanner(page);
  return page;
}

try {
  const srv = await startServer({ BOT_FILL: '0' }); servers.push(srv);
  const page = await open(srv);
  const coins = () => page.textContent('#meCoins').then(t => Number(t.replace(/,/g, '')));
  check(await coins() === START_COINS, '위쪽: 가진 코인 (서버 값)');
  await page.click('#nav [data-pg="shop"]');
  const offer = await page.evaluate(() => window.__g.lobby.shop);
  check(await page.locator('#shopCards .scard').count() === offer.list.length + MODEL_SKINS.length && await page.isVisible('#shopCanvas'), '상점: 오늘의 목록과 추천 미리보기');
  check(await page.locator('#shopCards .scard.r-mythic .buy[data-skin="desperado"]').isDisabled(), '데스페라도: 맨 앞의 신화 상품 (코인이 모자라면 못 산다)');
  await sleep(1500);
  if (shots) await page.screenshot({ path: `${shots}/shop-today.png` });
  const cheap = [offer.featured, ...offer.list].map(id => SHOP_SKINS.get(id)).sort((a, b) => a.price - b.price)[0];
  const btn = cheap.id === offer.featured ? `#featBuy .buy` : `#shopCards .buy[data-skin="${cheap.id}"]`;
  await page.click(btn);
  check((await page.textContent(btn)).includes('한 번 더') && await coins() === START_COINS, '한 번 누르면 아직 사지 않는다 (확인)');
  await page.click(btn);
  await page.waitForFunction(id => window.__g.lobby.me.owned.includes(id), cheap.id, { timeout: 5000 });
  check(await coins() === START_COINS - cheap.price, '두 번 누르면 구매: 코인이 준다');
  await page.click(btn);
  await page.waitForFunction(([id]) => JSON.parse(localStorage.getItem('fd_gunskin') || '{}').ar === id, [cheap.id], { timeout: 5000 });
  check((await page.textContent(btn)).includes('장착 중'), '장착: 주무기에 입힌다');
  await page.click('#nav [data-pg="locker"]'); await page.click('#lkTabs [data-kit="skins"]');
  check(await page.locator('#lkSkins .mc').count() === 1, '내 스킨(보관함): 산 것만');
  check(await page.locator('#lkSkins .mc .look img').count() === 1, '내 스킨 카드: 3D 모델 사진(그림 대신)');
  if (shots) await page.screenshot({ path: `${shots}/locker-skins.png` });
  await page.click('#nav [data-pg="shop"]');
  await sleep(800);
  if (shots) await page.screenshot({ path: `${shots}/shop-mine.png` });
  await page.click('#shopTabs [data-tab="paint"]');
  check(await page.locator('#shopGuns button').count() === 9 && await page.locator('#shopCards .scard').count() === 12, '무기 도색: 무기 9종, 무기마다 12색');
  await page.click('#shopGuns [data-gun="kunai"]');
  await page.click('#shopCards .scard[data-skin="paint_kunai_coral"] .look');
  await sleep(1200);
  if (shots) await page.screenshot({ path: `${shots}/paint-kunai.png` });
  await page.click('#shopGuns [data-gun="mp5"]');
  check((await page.textContent('#featKind')).includes('호넷 SMG 전용'), '고른 무기의 도색을 미리 본다');
  await sleep(1200);
  if (shots) await page.screenshot({ path: `${shots}/paint-mp5.png` });
  await page.click('#nav [data-pg="locker"]'); await page.click('#lkTabs [data-kit="weapons"]'); await page.click('#lkGrid .wc[data-weapon="ar"]');
  check(await page.isVisible(`#skinRow .sw.on[data-skin="${cheap.id}"]`), '보관함: 산 스킨이 고르기 목록에 있고 장착돼 있다');
  await sleep(1500);
  if (shots) await page.screenshot({ path: `${shots}/shop-locker.png` });
  await page.reload();
  await page.waitForFunction(() => window.__g && window.__g.lobby.me && window.__g.lobby.shop, null, { timeout: 30000 });
  await sleep(500);
  await closeBanner(page);
  check(await coins() === START_COINS - cheap.price && await page.evaluate(() => JSON.parse(localStorage.getItem('fd_gunskin')).ar) === cheap.id, '새로고침해도 코인·장착 유지');

  console.log('[경기: 다른 사람 화면]');
  // 산 사람은 같은 계정의 가벼운 접속으로 경기에 들어가고, 다른 브라우저가 그 모습을 본다 (게임 화면 두 개는 소프트웨어 그래픽에 너무 무겁다)
  const token = await page.evaluate(() => localStorage.getItem('fd_token'));
  await page.context().close();
  const buyer = await connect(srv.port, 'x', token).ready();
  buyer.send({ t: 'qm', mode: 'ffa' });
  await buyer.waitFor('welcome');
  const other = await open(srv);
  await other.click('#modeChange'); await other.click('#modes .mode:has-text("개인전")');
  await other.click('#join'); await other.click('#pkGo');
  await other.waitForFunction(() => window.__g.joined && window.__g.remotes.size === 1, null, { timeout: 30000 });
  const painted = await other.evaluate(() => [...window.__g.remotes.values()][0].rig.guns.map(g => g.skin || null).filter(Boolean));
  check(painted.length === 1 && painted[0] === cheap.id, '다른 사람의 총에 그 스킨이 칠해진다', JSON.stringify(painted));
  buyer.ws.close();
  check(errors.length === 0, '화면 오류 없음', errors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(e); check(false, '예외', e.message);
} finally {
  await browser.close();
  for (const s of servers) s.stop();
}
process.exit(failed() ? 1 : 0);
