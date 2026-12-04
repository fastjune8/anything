// 주소 이전 (진짜 Chrome): 옛 주소의 저장소 → 새 주소에서 확인 → 예전 계정. 로비의 로그인 버튼 → 아이디 만들기 → 다른 브라우저에서 로그인
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, connect, check, failed } from './helpers.mjs';

const movePort = 4500 + Math.floor(Math.random() * 400);
const shots = process.env.SHOTS || os.tmpdir();
// 새 주소 = localhost:게임포트, 옛 주소 = 127.0.0.1:안내포트 (브라우저에게는 서로 다른 사이트)
let srv;
for (let i = 0; ; i++) {
  const port = 3200 + Math.floor(Math.random() * 700);
  try { srv = await startServer({ PORT: String(port), MOVE_TO: `http://localhost:${port}`, MOVE_HOST: '127.0.0.1', MOVE_PORT: String(movePort) }); srv.port = port; break; }
  catch (e) { if (i >= 3) throw e; }
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const old = await connect(srv.port, '예전사람').ready(), oldToken = old.find('hi').token;
  old.ws.close();

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(([port, token]) => {
    if (location.port === port && !localStorage.getItem('seeded')) { localStorage.setItem('seeded', '1'); localStorage.setItem('fd_token', token); localStorage.setItem('fd_settings', JSON.stringify({ sens: 2.5 })); }
  }, [String(movePort), oldToken]);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
  const name = () => page.textContent('#meName');
  const ready = () => page.waitForFunction(() => { const t = document.getElementById('meName')?.textContent; return t && t !== '…'; }, null, { timeout: 20000 });

  console.log('[이사]');
  await page.goto(`http://localhost:${srv.port}/`); await ready();
  const guest = await name();
  await page.goto(`http://127.0.0.1:${movePort}/`);
  await page.waitForSelector('#moveName', { timeout: 20000 });
  check((await page.textContent('#moveName')).startsWith('예전사람#'), '옛 주소 → 새 주소에서 어느 계정인지 묻는다');
  check(!page.url().includes('#move='), '열쇠는 주소창에서 지운다', page.url());
  await page.screenshot({ path: path.join(shots, 'move-confirm.png') });
  await Promise.all([page.waitForEvent('load'), page.click('#moveYes')]);
  await ready();
  await page.waitForFunction(() => document.getElementById('meName').textContent === '예전사람', null, { timeout: 20000 });
  const stored = await page.evaluate(() => ({ token: localStorage.getItem('fd_token'), s: localStorage.getItem('fd_settings'), prev: localStorage.getItem('fd_token_before_move') }));
  check(guest !== '예전사람' && stored.token && stored.token !== oldToken, '예전 계정이 되고 열쇠는 새것');
  check(JSON.parse(stored.s).sens === 2.5 && !!stored.prev, '설정도 따라온다 (바꾸기 전 열쇠는 보관)');
  await page.goto(`http://127.0.0.1:${movePort}/`);
  await page.waitForSelector('#move:not([hidden]) .amsg', { timeout: 20000 });
  check((await page.textContent('#moveBody')).includes('이미 옮겼'), '두 번째 이사는 이미 옮겼다고 안내');
  await page.click('#move .btn');
  check(await name() === '예전사람', '계정은 그대로');

  console.log('[로그인 버튼 → 가입 → 다른 브라우저에서 로그인]');
  check(await page.isVisible('#meLogin'), '손님에게는 로비 위에 로그인 버튼');
  await page.screenshot({ path: path.join(shots, 'lobby-login.png') });
  await page.click('#meLogin');
  const form = '#setBody form.sform';
  await page.fill(`${form} [name=login]`, 'oldplayer'); await page.fill(`${form} [name=password]`, 'correct-horse-9'); await page.fill(`${form} [name=password2]`, 'correct-horse-9');
  await page.click(`${form} button[type=submit]`);
  await page.waitForSelector('#recoveryCode', { timeout: 20000 });
  await page.click('.recovery .btn.pri'); await page.click('#setClose');
  await page.waitForSelector('#meLogin', { state: 'hidden' });
  check(true, '가입하면 버튼이 사라진다');
  const other = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  other.on('pageerror', e => errors.push(e.message));
  await other.goto(`http://localhost:${srv.port}/`);
  await other.click('#meLogin');
  await other.click('text=이미 아이디가 있습니다');
  await other.fill(`${form} [name=login]`, 'oldplayer'); await other.fill(`${form} [name=password]`, 'correct-horse-9');
  await Promise.all([other.waitForEvent('load'), other.click(`${form} button[type=submit]`)]);
  await other.waitForFunction(() => document.getElementById('meName')?.textContent === '예전사람', null, { timeout: 20000 });
  check(await other.isHidden('#meLogin'), '다른 브라우저에서 로그인해 같은 계정');
  check(errors.length === 0, '페이지 오류 없음', errors.join(' | '));
} finally { await browser.close(); srv.stop(); }
process.exit(failed() ? 1 : 0);
