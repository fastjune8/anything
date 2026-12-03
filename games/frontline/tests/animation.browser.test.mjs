// 실제 게임 viewmodel 경로(AR 클립 팔 / 나머지 IK 팔 / 아킴보)를 헤드리스 Chrome에서 검수한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './helpers.mjs';
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(chrome)) { console.log('Chrome 없음: animation browser test 생략'); process.exit(0); }
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let server;
try {
  server = await startServer();
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // 실시간 네트워크/렌더 루프 대신 게임의 updateViewmodel 을 고정 간격으로 직접 구동한다.
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(`http://localhost:${server.port}/?nolock`);
  await page.waitForFunction(() => window.__g, null, { polling: 100, timeout: 60000 });
  const results = await page.evaluate(async () => {
    const T = await import('three'), { WEAPONS } = await import('/shared/weapons.js');
    const { wp, me } = await import('/js/state.js'), view = await import('/js/viewmodel.js');
    const { vmScene, vmCam, renderer } = await import('/js/scene.js');
    const { viewOf } = await import('/js/weaponview.js');
    const dt = 1 / 60, result = [];
    const pos = b => b.getWorldPosition(new T.Vector3());
    const sample = () => {
      const list = [];
      vmScene.updateMatrixWorld(true);
      vmScene.traverseVisible(b => {
        if (!/^(Left|Right)UpperArm$/.test(b.name)) return;
        const side = b.name.startsWith('Left') ? 'Left' : 'Right', lower = b.getObjectByName(side + 'ForeArm'), hand = b.getObjectByName(side + 'Hand');
        if (!lower || !hand || pos(b).distanceTo(pos(lower)) < 0.05) return; // 숨긴 반대쪽 팔
        list.push({ p: pos(lower), q: hand.quaternion.clone() });
      });
      return list;
    };
    for (let wi = 0; wi < WEAPONS.length; wi++) {
      const w = WEAPONS[wi];
      Object.assign(wp, { cur: wi, adsT: 0, drawT: 0, sprintT: 0, vmKick: 0, reload: null, swayX: 0, swayY: 0 });
      me.yaw = me.pitch = 0; me.onGround = true; me.vel.set(0, 0, 0);
      for (let frame = 0; frame < 90; frame++) view.updateViewmodel(dt);
      const r = { id: w.id, arms: sample().length, elbow: 0, wrist: 0, cancel: 0, finite: true };
      if (!['melee', 'kunai'].includes(w.kind)) {
        let prev = sample();
        const frames = Math.ceil(w.reload / dt);
        for (let frame = 0; frame <= frames; frame++) {
          wp.reload = { t: frame / frames * w.reload, total: w.reload, shell: w.id === 'm870', first: true };
          view.updateViewmodel(dt);
          const now = sample();
          now.forEach((b, i) => {
            r.finite &&= b.p.toArray().every(Number.isFinite);
            if (b.p.distanceTo(prev[i].p) > r.elbow) { r.elbow = b.p.distanceTo(prev[i].p); r.elbowFrame = frame; r.elbowSide = i; }
            r.wrist = Math.max(r.wrist, b.q.angleTo(prev[i].q));
          });
          prev = now;
        }
        // 장전 취소와 산탄총 마무리 → 다시 준비 자세.
        wp.reload.t = w.reload * 0.45;
        for (let frame = 0; frame < 30; frame++) view.updateViewmodel(dt);
        prev = sample(); wp.reload = null; view.updateViewmodel(dt);
        sample().forEach((b, i) => { r.cancel = Math.max(r.cancel, b.p.distanceTo(prev[i].p)); });
        for (let frame = 0; frame < 90; frame++) view.updateViewmodel(dt);
      }
      if (w.kind === 'akimbo') {
        wp.adsT = 1;
        for (let frame = 0; frame < 60; frame++) view.updateViewmodel(dt);
        const right = view.guns[wi].group;
        const left = right.parent.children.find(o => o !== right && o.visible && o.scale.x < 0);
        const rp = pos(right), lp = pos(left);
        r.dual = { center: Math.abs(rp.x + lp.x), height: Math.abs(rp.y - lp.y), gap: rp.x - lp.x, sight: viewOf(wi).sight };
      }
      // 정조준/이동/달리기/공중/교체도 같은 renderer 로 실행해 셰이더·뼈 오류를 잡는다.
      for (const stance of [{ adsT: 1, sprintT: 0 }, { adsT: 0, sprintT: 1 }]) {
        Object.assign(wp, stance); me.vel.set(0, 0, -4.6);
        for (let frame = 0; frame < 30; frame++) view.updateViewmodel(dt);
        renderer.clear(); renderer.render(vmScene, vmCam);
      }
      result.push(r);
    }
    return result;
  });
  for (const r of results) {
    assert(r.finite, `${r.id}: finite arm transforms`);
    if (!['knife', 'kunai'].includes(r.id)) assert.equal(r.arms, 2, `${r.id}: both arms visible`);
    assert(r.elbow < 0.12, `${r.id}: elbow step ${r.elbow}m`);
    assert(r.wrist < 0.28, `${r.id}: wrist flip ${r.wrist}rad`);
    assert(r.cancel < 0.12, `${r.id}: cancel snap ${r.cancel}m`);
    if (r.dual) assert(r.dual.center < 0.001 && r.dual.height < 0.001 && r.dual.gap > 0.25 && r.dual.sight === 'dual', 'dual ADS is symmetric around shared crosshair');
    console.log(`✓ FP ${r.id}: reload/move/ADS/switch (elbow ${(r.elbow * 100).toFixed(1)}cm/frame)`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); if (server) server.stop(); }
