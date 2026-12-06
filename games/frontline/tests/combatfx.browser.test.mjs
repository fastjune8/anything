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
    window.__g.net.send({ t: 'lo', loadout: [{ id: 'ar', skill: 'dash' }, { id: 'revolver', skill: 'bang' }] });
    window.__g.net.send({ t: 'rcreate', name: 'FX test', mode: 'ffa', map: 'courtyard', bots: false, minutes: 10 });
  });
  await page.waitForFunction(() => window.__g.joined && window.__g.me.alive && window.__g.me.ps.drawT <= 0, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.__combat.sfx.ctx.state), 'running');
  await page.waitForFunction(() => [...window.__combat.sfx.samples.values()].some(s => s.buf));
  console.log('✓ 첫 키 입력으로 AudioContext 시작, 실제 WAV decode/preload');
  const bank = await page.evaluate(async () => {
    const { sfx, WEAPONS } = window.__combat;
    const { WEAPON_MECH_FILES } = await import('/js/audioAssets.js');
    const { reloadSound, reloadSoundAll } = await import('/js/sfx.js');
    const { reloadSoundSpec } = await import('/js/gunanim.js');
    await Promise.all([...sfx.samples.values()].map(e => e.ready));
    const firearms = WEAPONS.filter(w => WEAPON_MECH_FILES[w.id]), results = [];
    const lookup = new Map([...sfx.samples].map(([file, e]) => [e.buf, file]));
    for (const w of firearms) {
      sfx.stopAll();
      const shotFiles = [1, 2, 3].map(n => w.snd.file.replace('{n}', n));
      sfx.shot(w);
      const voice = [...sfx.voices][0];
      const shotOK = sfx.voices.size === 1 && shotFiles.includes(lookup.get(voice.source.buffer));
      const rate = voice.source.playbackRate.value;
      sfx.stopAll();
      reloadSound(w, 1, 0, w.reload);
      const local = [...sfx.voices].map(v => lookup.get(v.source.buffer));
      const expected = w.snd.reload.flatMap(e => Array(w.snd.twin ? 2 : 1).fill(WEAPON_MECH_FILES[w.id][e.k]));
      sfx.stopGroup('reload:self');
      const localCancelled = sfx.voices.size === 0;
      reloadSoundAll(w, w.reload, 1, 0, 'bank:remote', { x: 3, y: 2, z: -6 });
      const remote = [...sfx.voices].map(v => lookup.get(v.source.buffer)), spatial = sfx.stats().spatial;
      sfx.stopGroup('bank:remote');
      results.push({ id: w.id, decoded: shotFiles.every(f => sfx.samples.get(f)?.buf), shotOK, rate, local, remote, expected, localCancelled, remoteCancelled: sfx.voices.size === 0, spatial });
    }
    // Model-authored timing overrides must retain weapon id and select its bank.
    const viper = firearms.find(w => w.id === 'revolver');
    const skin = reloadSoundSpec({ reloadRig: { grip: { userData: { reloadSounds: [{ t: .3, k: 'boltback' }] } } } }, viper);
    reloadSound(skin, 1, 0, viper.reload);
    const skinFile = lookup.get([...sfx.voices][0].source.buffer);
    sfx.stopAll(); window.__combat.mech.length = 0;
    return { results, skinFile, mechanicsDecoded: Object.values(WEAPON_MECH_FILES).flatMap(b => Object.values(b)).every(f => sfx.samples.get(f)?.buf) };
  });
  assert.ok(bank.mechanicsDecoded);
  for (const r of bank.results) {
    assert.ok(r.decoded && r.shotOK && r.localCancelled && r.remoteCancelled, r.id);
    assert.ok(r.rate >= .95 && r.rate <= 1.05, r.id);
    assert.deepEqual(r.local, r.expected, `${r.id}: local stage buffers`);
    assert.deepEqual(r.remote, r.expected, `${r.id}: remote stage buffers`);
    assert.equal(r.spatial, r.expected.length, `${r.id}: HRTF for each stage`);
  }
  assert.equal(bank.skinFile, 'sounds/arsenal_v3/revolver_boltback.wav');
  console.log('✓ 새 WAV 55개 실제 decode, 7종 발사/양손·스킨 장전 파일 선택, 원격 HRTF 및 예약 취소');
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
    for (const effect of ['dash', 'slash', 'stealth', 'launcher', 'grapple', 'adrenaline', 'charge']) { vfx.skillVfx.play(effect, pos, dir, true); vfx.skillVfx.play(effect, pos, dir, false); }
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
  await page.evaluate(() => {
    const c = window.__combat, original = c.sfx.mech.bind(c.sfx); c.cycles = [];
    c.sfx.mech = (...args) => { c.cycles.push({ kind: args[0], weapon: args[4] }); return original(...args); };
    window.__g.net.send({ t: 'lo', loadout: [{ id: 'm870', skill: 'shove' }, { id: 'awm', skill: 'backstep' }] });
    window.__g.net.send({ t: 'rcreate', name: 'Weapon cycles', mode: 'ffa', map: 'courtyard', bots: false, minutes: 10 });
  });
  await page.waitForFunction(() => window.__g.joined && window.__g.me.alive && window.__g.me.lo[0].w.id === 'm870' && window.__g.me.ps.drawT <= 0, null, { timeout: 30000 });
  // A second welcome can precede the new spawn/reconciliation. A semiauto
  // trigger pressed against the old ready state is then consumed during draw.
  const cycleAck = await page.evaluate(() => { window.__g.input({ fire: false, slot: 0 }); return window.__g.netStats.acks; });
  await page.waitForFunction(ack => window.__g.netStats.acks > ack + 1 && window.__g.slot === 0 && window.__g.me.ps.drawT <= 0 && window.__g.me.ps.btn === 0, cycleAck);
  await page.evaluate(() => window.__g.input({ fire: true }));
  await page.waitForFunction(() => window.__combat.cycles.some(e => e.kind === 'pump' && e.weapon === 'm870'));
  await page.evaluate(() => window.__g.input({ fire: false, reload: true }));
  await page.waitForFunction(() => window.__combat.cycles.some(e => e.kind === 'shell' && e.weapon === 'm870') && window.__combat.cycles.filter(e => e.kind === 'pump' && e.weapon === 'm870').length >= 2, null, { timeout: 15000 });
  const cycles = await page.evaluate(() => {
    const { sfx, events, WEAPONS } = window.__combat, results = [];
    for (const [id, kind] of [['m870', 'pump'], ['awm', 'bolt']]) {
      sfx.stopAll();
      events.onEvent({ e: 'shot', id: 999, w: WEAPONS.findIndex(w => w.id === id), o: [3, 2, -6], l: [[3, 2, -20, -1]], c: 0 });
      const buffer = sfx.samples.get(`sounds/arsenal_v3/${id}_${kind}.wav`).buf;
      results.push([...sfx.voices].some(v => v.source.buffer === buffer && v.nodes.some(n => n?.panningModel === 'HRTF')));
    }
    sfx.stopAll(); return results;
  });
  assert.deepEqual(cycles, [true, true]);
  await page.evaluate(() => window.__g.net.send({ t: 'leave' }));
  await page.waitForFunction(() => !window.__g.joined);
  assert.deepEqual(errors, []);
  console.log('✓ 실제 산탄 사격·탄피 삽입·장전 마무리 모두 전용 WAV, 원격 펌프/볼트에도 HRTF');
} finally { if (browser) await browser.close(); server.stop(); }
