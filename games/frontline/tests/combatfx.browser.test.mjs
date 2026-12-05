// 실제 Chrome: 게임 입력 → 효과, AudioContext/샘플/폴백, 원격 3D/장전 취소, HUD, 경기 정리.
/* global window, document, requestAnimationFrame */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './helpers.mjs';
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(chrome)) throw new Error('CHROME_PATH에 테스트할 Chrome 실행 파일을 지정하세요.');
const server = await startServer({ BOT_FILL: '0' });
let browser;
try {
  browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://localhost:${server.port}/?nolock`);
  await page.waitForFunction(() => window.__g?.lobby.me, null, { timeout: 60000 });
  await page.keyboard.press('Space');
  await page.evaluate(async () => {
    const [{ sfx }, fx, muzzle, vfx, lifecycle, events, three, { WEAPONS }] = await Promise.all([
      import('/js/sfx.js'), import('/js/fx.js'), import('/js/muzzlefx.js'), import('/js/vfx.js'), import('/js/combatLifecycle.js'), import('/js/net/events.js'), import('three'), import('/shared/weapons.js'),
    ]);
    window.__combat = { sfx, fx, muzzle, vfx, lifecycle, events, three, WEAPONS, mech: [] };
    const original = sfx.mech.bind(sfx);
    sfx.mech = (...args) => { if (sfx.route?.group === 'reload:self') window.__combat.mech.push(args[0]); return original(...args); };
    window.__g.net.send({ t: 'lo', loadout: [{ id: 'ar', skill: 'dash' }, { id: 'revolver', skill: 'roll' }] });
    window.__g.net.send({ t: 'rcreate', name: 'FX test', mode: 'ffa', map: 'courtyard', bots: false, minutes: 10 });
  });
  await page.waitForFunction(() => window.__g.joined && window.__g.me.alive && window.__g.me.ps.drawT <= 0, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.__combat.sfx.ctx.state), 'running');
  await page.waitForFunction(() => [...window.__combat.sfx.samples.values()].some(s => s.buf));
  console.log('✓ 첫 키 입력으로 AudioContext 시작, 실제 WAV decode/preload');
  await page.evaluate(() => { window.__g.input({ fire: true }); });
  await page.waitForFunction(() => window.__combat.fx.weaponVfx.stats().tracers > 0 && window.__combat.muzzle.muzzleStats().mine.active > 0, null, { timeout: 15000 });
  if (process.env.COMBAT_SCREENSHOT) await page.screenshot({ path: process.env.COMBAT_SCREENSHOT });
  await page.evaluate(() => window.__g.input({ fire: false }));
  assert.ok(await page.evaluate(() => window.__g.me.ps.fireN > 0));
  console.log('✓ 실제 사격 입력 → 탄약 소모·총구 플래시·탄궤적');
  await page.evaluate(() => window.__g.input({ reload: true }));
  await page.waitForFunction(() => window.__combat.mech.length > 0, null, { timeout: 10000 });
  await page.evaluate(() => window.__g.input({ slot: 1 }));
  await page.waitForFunction(() => window.__g.slot === 1);
  const atCancel = await page.evaluate(() => window.__combat.mech.length);
  await page.waitForTimeout(3000);
  assert.equal(await page.evaluate(() => window.__combat.mech.length), atCancel);
  assert.equal(await page.evaluate(() => [...window.__combat.sfx.voices].filter(v => v.group === 'reload:self').length), 0);
  console.log('✓ 실제 재장전 단계음 → 무기 교체로 즉시 중단, 뒤 단계 재생 없음');
  await page.evaluate(() => window.__g.input({ skill: 0 }));
  await page.waitForFunction(() => window.__g.me.ps.sk[0].cd > 0 && document.querySelector('#skill-flash').classList.contains('cast'));
  assert.ok(await page.evaluate(() => document.querySelector('#skill-speed').classList.contains('speed')));
  console.log('✓ 실제 Q 대쉬 → 시전 플래시·가장자리 속도선');
  const result = await page.evaluate(async () => {
    const c = window.__combat, { sfx, fx, vfx, three: T } = c;
    const pos = new T.Vector3(2, 2, -4), dir = new T.Vector3(0, 0, -1);
    sfx.stopAll();
    const w = c.WEAPONS.find(w => w.id === 'ar');
    // 파일이 없거나 아직 로드되지 않은 경로와 동일한 합성 분기.
    sfx.withVoice('fallback', pos, () => sfx.shot({ ...w, snd: { ...w.snd, file: null } }));
    const fallback = sfx.stats();
    const rates = [...sfx.voices].filter(v => v.source.buffer).map(v => v.source.playbackRate.value);
    sfx.stopAll();
    c.events.onEvent({ e: 'pj', p: { id: 20, name: 'FX remote', bot: true, alive: true, team: 1, hp: 150 } });
    const r = window.__g.remotes.get(20); r.pos.copy(pos); r.weapon = c.WEAPONS.indexOf(w);
    c.events.onEvent({ e: 'shot', id: 20, w: r.weapon, o: [2, 2, -4], l: [[2, 2, -20, -1]], c: 1 });
    const spatial = sfx.stats().spatial;
    const smg = c.WEAPONS.find(w => w.id === 'mp5'); r.lo = [{ id: smg.id, skill: 'overheat' }];
    c.events.onEvent({ e: 'shot', id: 20, w: c.WEAPONS.indexOf(smg), o: [2, 2, -4], l: [[2, 2, -20, -1]], c: 0 });
    c.events.onEvent({ e: 'bleed', id: 20, by: window.__g.me.id, team: window.__g.me.team });
    c.events.onEvent({ e: 'shove', id: 20, by: window.__g.me.id });
    c.events.onEvent({ e: 'rl', id: 20, w: r.weapon, t: 3 });
    const scheduled = [...sfx.voices].filter(v => v.group === 'reload:20').length;
    c.events.onEvent({ e: 'rc', id: 20 });
    const cancelled = [...sfx.voices].filter(v => v.group === 'reload:20').length;
    c.events.onEvent({ e: 'dmg', to: 20, from: window.__g.me.id, hp: 120, d: 30, h: 1, k: 'head' });
    const hit = document.querySelector('#hitm').classList.contains('hit-pulse');
    c.events.onEvent({ e: 'dmg', to: window.__g.me.id, from: 20, hp: 120, d: 30, k: 'normal' });
    await new Promise(requestAnimationFrame);
    const hurt = Number(document.querySelector('#vig').style.opacity) > 0;
    for (const effect of ['dash', 'slash', 'stealth', 'grenade', 'grapple', 'adrenaline', 'charge']) { vfx.skillVfx.play(effect, pos, dir, true); vfx.skillVfx.play(effect, pos, dir, false); }
    fx.spawnGrenade(101, [2, 2, -4], [0, 2, -4], 1); fx.explode(101, [2, 2, -4], 3);
    // 실제 WebGL 셰이더 컴파일/그리기를 거친 뒤 정리한다.
    await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
    c.lifecycle.clearCombatFx();
    return { fallback, rates, spatial, scheduled, cancelled, hit, hurt, weapon: fx.weaponVfx.stats(), skill: vfx.skillVfx.stats(), muzzle: c.muzzle.muzzleStats(), audio: sfx.stats(), damageNodes: document.querySelector('#dmgnums').children.length };
  });
  assert.ok(result.fallback.voices > 0 && result.fallback.spatial > 0); assert.ok(result.rates.every(r => r >= .95 && r <= 1.05));
  assert.ok(result.spatial > 0 && result.scheduled > 0); assert.equal(result.cancelled, 0); assert.ok(result.hit && result.hurt);
  assert.equal(result.weapon.tracers + result.weapon.sparks.active + result.skill.active + result.skill.particles.active + result.muzzle.mine.active + result.muzzle.others.active + result.audio.voices, 0);
  assert.equal(result.damageNodes, 16);
  await page.evaluate(() => window.__g.net.send({ t: 'leave' }));
  await page.waitForFunction(() => !window.__g.joined);
  assert.equal(await page.evaluate(() => window.__combat.sfx.stats().voices), 0);
  assert.deepEqual(errors, []);
  console.log('✓ 실제 Web Audio 폴백/3D 노드, 원격 장전 취소, 서버 피해 HUD, 스킬 셰이더, 로비 정리, 브라우저 오류 0');
} finally { if (browser) await browser.close(); server.stop(); }
