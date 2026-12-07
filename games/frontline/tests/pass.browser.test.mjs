// 배틀패스 브라우저 테스트 (실제 Chrome): 화면 → 보상 받기 → 두 번 눌러 프리미엄 해금 → 시즌 스킨 → 새로고침 후 유지
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, check, failed, sleep } from './helpers.mjs';
import { newPass, TIERS, MAX_LEVEL, PREMIUM_PRICE, levelStart } from '../shared/pass.js';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(CHROME)) { console.log(`Chrome 을 찾을 수 없어 브라우저 테스트를 건너뜁니다 (${CHROME}). CHROME_PATH 로 지정하세요.`); process.exit(0); }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-passb-'));
const shots = process.env.SHOT_DIR, errors = [];
let srv = null;
try {
  const stats = { playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} };
  fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify([{ id: 1, token: 'pass-token', name: '패스', tag: '2222', created: 1, xp: 0, level: 1, stats, friends: [], requests: [], loadout: null, outfit: null, coins: 6000, owned: [], skins: {}, pass: { ...newPass(), xp: levelStart(7) + 400 } }]));
  srv = await startServer({ PERSIST: 'on', DATA_DIR: dir, PASS_ENDS: '2999-01-01T00:00:00Z' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => localStorage.setItem('fd_token', 'pass-token'));
  const load = async () => {
    await page.waitForFunction(() => window.__g && window.__g.lobby.me, null, { timeout: 30000 });
    await page.evaluate(() => { for (const d of document.body.children) if (d.textContent.startsWith('⚠')) d.click(); });
    await page.click('#nav [data-pg="pass"]');
  };
  await page.goto(`http://localhost:${srv.port}/?nolock`); await load();
  const me = () => page.evaluate(() => window.__g.lobby.me);
  const tile = (l, t) => `#passGrid .pt[data-level="${l}"][data-track="${t}"]`;
  check(await page.textContent('#passLv') === '7' && await page.locator('#passGrid .pl').count() === MAX_LEVEL && (await page.textContent('#passXp')).startsWith('400'), '단계·경험치·30단계 표');
  check(await page.isDisabled(`${tile(9, 'free')} button`) && await page.isDisabled(`${tile(1, 'premium')} button`), '이르지 못한 단계·해금 전 프리미엄은 받을 수 없다');
  const top = async t => (await page.locator(tile(3, t)).boundingBox()).y;
  check(await top('premium') < await top('free'), '위 줄 = 프리미엄, 아래 줄 = 무료');
  await page.click(`${tile(1, 'free')} button`);
  await page.waitForFunction(() => window.__g.lobby.me.pass.claimed.free.includes(1), null, { timeout: 5000 });
  check((await me()).coins === 6000 + TIERS[0].free.amount && await page.textContent(`${tile(1, 'free')} button`) === '받음', '수령: 코인이 늘고 "받음"');
  await page.click('#passPrem');
  check((await page.textContent('#passPrem')).includes('한 번 더') && !(await me()).pass.premium, '해금은 두 번 눌러 확정');
  await page.click('#passPrem');
  await page.waitForFunction(() => window.__g.lobby.me.pass.premium, null, { timeout: 5000 });
  check((await me()).coins === 6000 + TIERS[0].free.amount - PREMIUM_PRICE, '프리미엄 해금');
  await page.click(`${tile(2, 'premium')} button`);
  await page.waitForFunction(() => window.__g.lobby.me.owned.includes('s1_steel'), null, { timeout: 5000 });
  await sleep(500);
  if (shots) await page.screenshot({ path: `${shots}/pass.png` });
  if (shots) { await page.setViewportSize({ width: 960, height: 540 }); await sleep(500); await page.screenshot({ path: `${shots}/pass-small-ready.png` }); await page.setViewportSize({ width: 1280, height: 720 }); }
  await page.click('#passAll');
  await page.waitForFunction(() => window.__g.lobby.me.pass.claimed.premium.includes(7), null, { timeout: 5000 });
  await sleep(300);
  const after = (await me()).pass.claimed;
  check(after.free.length > 1 && after.premium.length > 1 && await page.isDisabled('#passAll') && await page.textContent('#passAll') === '전체 수령', '전체 수령: 지금 단계까지 모두 받고 버튼이 꺼진다');
  await page.click('#nav [data-pg="locker"]'); await page.click('#lkTabs [data-kit="weapons"]'); await page.click('#lkGrid .wc[data-weapon="ar"]');
  check(await page.isVisible('#skinRow .sw[data-skin="s1_steel"]'), '받은 시즌 스킨이 보관함에 나온다');
  await sleep(2000);
  await page.reload(); await load();
  check((await me()).pass.premium && await page.textContent(`${tile(2, 'premium')} button`) === '받음', '새로고침해도 유지');
  await page.setViewportSize({ width: 960, height: 540 }); await sleep(500);
  if (shots) await page.screenshot({ path: `${shots}/pass-small.png` });
  const inView = () => page.evaluate(() => { const g = document.getElementById('passGrid').getBoundingClientRect(), c = document.querySelector('#passGrid .pl.cur').getBoundingClientRect(); return c.left >= g.left && c.right <= g.right; });
  await page.evaluate(() => { document.getElementById('passGrid').scrollLeft = 1e6; });
  await page.click('#nav [data-pg="play"]'); await page.click('#nav [data-pg="pass"]');
  check(await inView(), '화면을 열면 지금 단계가 보인다');
  const before = await page.evaluate(() => document.getElementById('passGrid').scrollLeft);
  await page.hover('#passGrid'); await page.mouse.wheel(0, 600); await sleep(300);
  check(await page.evaluate(() => document.getElementById('passGrid').scrollLeft) > before, '마우스 휠로 옆으로 넘긴다');
  await page.evaluate(() => { document.getElementById('passGrid').scrollLeft = 1e6; }); await sleep(200);
  if (shots) await page.screenshot({ path: `${shots}/pass-end.png` });
  check(errors.length === 0, '화면 오류 없음', errors.slice(0, 3).join(' | '));
} catch (e) {
  console.error(e); check(false, '예외', e.message);
} finally {
  await browser.close();
  if (srv) srv.stop();
  await sleep(200);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
