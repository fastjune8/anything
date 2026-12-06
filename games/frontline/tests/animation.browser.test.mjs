// 실제 게임 viewmodel 경로(AR 클립 팔 / 나머지 IK 팔 / 아킴보)를 헤드리스 Chrome에서 검수한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './helpers.mjs';
import { makeHandSurfaceProbe } from './hand-surface.mjs';
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(chrome)) { console.log('Chrome 없음: animation browser test 생략'); process.exit(0); }
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let server;
try {
  server = await startServer();
  const page = await browser.newPage({ viewport: { width: 960, height: 600 }, bypassCSP: true }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // 실시간 네트워크/렌더 루프 대신 게임의 updateViewmodel 을 고정 간격으로 직접 구동한다.
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(`http://localhost:${server.port}/?nolock`);
  await page.waitForFunction(() => window.__g, null, { polling: 100, timeout: 60000 });
  await page.addScriptTag({ content: `window.makeHandSurfaceProbe = ${makeHandSurfaceProbe.toString()};` });
  const results = await page.evaluate(async () => {
    const T = await import('three'), { WEAPONS } = await import('/shared/weapons.js');
    const { wp, me } = await import('/js/state.js'), view = await import('/js/viewmodel.js');
    const { vmScene, vmCam, renderer } = await import('/js/scene.js');
    const { viewOf } = await import('/js/weaponview.js');
    const { reloadHand } = await import('/js/reloadrig.js');
    const dt = 1 / 60, result = [];
    const pos = b => b.getWorldPosition(new T.Vector3());
    const sample = () => {
      const list = [];
      vmScene.updateMatrixWorld(true);
      vmScene.traverseVisible(b => {
        if (!/^(Left|Right)UpperArm$/.test(b.name)) return;
        const side = b.name.startsWith('Left') ? 'Left' : 'Right', lower = b.getObjectByName(side + 'ForeArm'), hand = b.getObjectByName(side + 'Hand');
        if (!lower || !hand || pos(b).distanceTo(pos(lower)) < 0.05) return; // 숨긴 반대쪽 팔
        const elbow = lower.userData.rest.clone().invert().multiply(lower.quaternion);
        const hinge = new T.Quaternion(elbow.x, 0, 0, elbow.w).normalize();
        const offAxis = elbow.clone().multiply(hinge.invert());
        const d = hand.userData.rest.clone().invert().multiply(hand.quaternion), twist = new T.Quaternion(0, d.y, 0, d.w).normalize();
        const swing = d.clone().multiply(twist.clone().invert()), angle = 2 * Math.atan2(twist.y, twist.w);
        const thumb = hand.getObjectByName(side+'Thumb1');
        const thumbDelta = thumb.userData.rest.clone().invert().multiply(thumb.quaternion);
        const pinch = hand.getObjectByName(side+'Index3').localToWorld(new T.Vector3(0,.015,0))
          .add(hand.getObjectByName(side+'Thumb3').localToWorld(new T.Vector3(0,.017,0))).multiplyScalar(.5);
        const pip = ['Index','Middle','Ring','Little'].map(finger => {
          const bone = hand.getObjectByName(side+finger+'2');
          return -new T.Euler().setFromQuaternion(bone.userData.rest.clone().invert().multiply(bone.quaternion),'XYZ').x;
        });
        const index=hand.getObjectByName(side+'Index1');
        const indexBase=-new T.Euler().setFromQuaternion(index.userData.rest.clone().invert().multiply(index.quaternion),'XYZ').x;
        list.push({ side, pinch, indexBase, gripQ: hand.getObjectByName(`Viewmodel${side}Grip`).getWorldQuaternion(new T.Quaternion()), grip: pos(hand.getObjectByName(`Viewmodel${side}Grip`)), palm: hand.getWorldQuaternion(new T.Quaternion()), pip,
          thumbOpposition: Math.abs(new T.Euler().setFromQuaternion(thumbDelta,'XYZ').y), p: pos(lower), q: hand.quaternion.clone(), hinge: 2 * Math.acos(Math.min(1, Math.abs(offAxis.w))), bend: 2 * Math.acos(Math.min(1, Math.abs(swing.w))), twist: Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) });
      });
      return list;
    };
    const skinCache = new WeakMap();
    const skinVolume = () => {
      let min = 1, detail = null, surfaceRatio = 1;
      vmScene.updateMatrixWorld(true);
      vmScene.traverseVisible(mesh => {
        if (!mesh.isSkinnedMesh) return;
        let data = skinCache.get(mesh);
        if (!data) {
          const j = mesh.geometry.attributes.skinIndex, wt = mesh.geometry.attributes.skinWeight, vertices = [];
          for (let i = 0; i < j.count; i++) {
            let max = 0, name = '';
            for (let k = 0; k < 4; k++) if (wt.getComponent(i,k) > max) { max = wt.getComponent(i,k); name = mesh.skeleton.bones[j.getComponent(i,k)].name; }
            const match = /^(Left|Right)(Shoulder|UpperArm|ForeArm|Hand|ForeArmTwist|ShoulderSupport|ElbowSupport|WristSupport|(?:Thumb|Index|Middle|Ring|Little)[123](?:Support)?)$/.exec(name);
            // The FP clone's central neck bridge is shared by both shoulders;
            // it is intentionally collapsed with the unused arm, outside the view.
            const sides = new Set([0,1,2,3].filter(k => wt.getComponent(i,k) > 1e-4)
              .map(k => /^(Left|Right)/.exec(mesh.skeleton.bones[j.getComponent(i,k)].name)?.[1]).filter(Boolean));
            if (match && sides.size === 1) vertices.push({ i, side: match[1] });
          }
          data = { j, wt, vertices, surface: window.makeHandSurfaceProbe(T,mesh), bones: new Map(mesh.skeleton.bones.map(b => [b.name,b])) }; skinCache.set(mesh,data);
        }
        const { j, wt, vertices, bones } = data, active = {};
        for (const side of ['Left','Right']) active[side] = pos(bones.get(side+'UpperArm')).distanceTo(pos(bones.get(side+'ForeArm'))) > .05;
        mesh.skeleton.update(); const bm = mesh.skeleton.boneMatrices, m = new T.Matrix4();
        surfaceRatio=Math.max(surfaceRatio,data.surface().ratio);
        for (const { i, side } of vertices) {
          if (!active[side]) continue; // The unused arm in each FP clone is intentionally collapsed/hidden.
          m.elements.fill(0);
          for (let k = 0; k < 4; k++) { const weight = wt.getComponent(i,k), off = j.getComponent(i,k)*16; for (let n = 0; n < 16; n++) m.elements[n] += bm[off+n]*weight; }
          const volume = Math.abs(m.determinant()); // The akimbo clone is intentionally mirrored.
          if (volume < min) { min = volume; detail = { mesh: mesh.name, vertex: i, side, weights: [0,1,2,3].map(k => [mesh.skeleton.bones[j.getComponent(i,k)].name,wt.getComponent(i,k)]), position: pos(mesh.skeleton.bones[j.getComponent(i,0)]).toArray() }; }
        }
      });
      return { min, detail, surfaceRatio };
    };
    for (let wi = 0; wi < WEAPONS.length; wi++) {
      const w = WEAPONS[wi];
      Object.assign(wp, { cur: wi, adsT: 0, drawT: 0, sprintT: 0, vmKick: 0, reload: null, swayX: 0, swayY: 0 });
      me.yaw = me.pitch = 0; me.onGround = true; me.vel.set(0, 0, 0);
      for (let frame = 0; frame < 90; frame++) view.updateViewmodel(dt);
      const r = { id: w.id, arms: sample().length, elbow: 0, wrist: 0, cancel: 0, bend: 0, twist: 0, hinge: 0, skin: 1, thumb: 0, shell: 0, shellSamples: 0,
        magazine: 0, magazineAngle: 0, magazineSamples: 0, magazinePip: Infinity,
        idleIndex: sample().find(b=>b.side==='Left')?.indexBase, loader: 0, loaderSamples: 0, brace:0, braceSamples:[0,0], finite: true, surface: skinVolume().surfaceRatio };
      if (w.id === 'm870') r.idleGripAngle = sample().find(b=>b.side==='Left').gripQ.angleTo(new T.Quaternion().setFromRotationMatrix(reloadHand(view.guns[wi], 'Left')));
      if (!['melee', 'kunai'].includes(w.kind)) {
        let prev = sample();
        const phases = w.id === 'm870' ? [w.reload, w.reload, w.reload, .55] : [w.reload];
        for (let phase = 0; phase < phases.length; phase++) {
          const frames = Math.ceil(phases[phase] / dt);
          for (let frame = 0; frame <= frames; frame++) {
            wp.reload = phase === 3 ? null : { t: frame / frames * w.reload, total: w.reload, shell: w.id === 'm870', first: phase === 0 };
            view.updateViewmodel(dt);
            const now = sample();
            const f=frame/frames;
            if (['ar','mp5','awm','m249'].includes(w.id) && ((f>.27 && f<.325) || (f>.47 && f<.61))) {
              let mag, contact;
              vmScene.traverseVisible(o=>{ if(o.name==='part_mag') mag=o; if(o.name==='anim_mag_contact') contact=o; });
              const hand=now.find(b=>b.side==='Left');
              if (hand && mag && contact?.position.x>.98) {
                r.magazineSamples++;
                r.magazine=Math.max(r.magazine,hand.grip.distanceTo(mag.localToWorld(new T.Vector3(...contact.userData.anchor))));
                if (w.id!=='m249') {
                  const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(0,0,-1),new T.Vector3(-1,0,0)));
                  r.magazineAngle=Math.max(r.magazineAngle,hand.palm.angleTo(mag.getWorldQuaternion(new T.Quaternion()).multiply(q)));
                  r.magazinePip=Math.min(r.magazinePip,...hand.pip);
                }
              }
            }
            if (frame % 6 === 0 || frame === frames) { const check = skinVolume();r.surface=Math.max(r.surface,check.surfaceRatio); if (check.min < r.skin) { r.skin = check.min; r.skinDetail = { ...check.detail, frame, phase }; } }
            now.forEach((b, i) => {
              r.finite &&= b.p.toArray().every(Number.isFinite);
              r.hinge = Math.max(r.hinge, b.hinge); r.bend = Math.max(r.bend, b.bend); r.twist = Math.max(r.twist, b.twist);
              r.thumb = Math.max(r.thumb, b.thumbOpposition);
              if (w.id === 'm870' && phase < 3 && b.side === 'Left' && frame/frames > .32 && frame/frames < .49
                  && view.guns[wi].reloadRig.leftContact.position.x > .97) {
                r.shell = Math.max(r.shell,b.pinch.distanceTo(pos(view.guns[wi].animRoot.getObjectByName('part_shell'))));
                r.shellSamples++;
              }
              if (w.id==='revolver' && b.side==='Left' && f>.40 && f<.61 && view.guns[wi].reloadRig.leftContact.position.x>.98) {
                const target=view.guns[wi].animRoot.getObjectByName('part_speedloader').localToWorld(new T.Vector3(0,0,.032));
                r.loader=Math.max(r.loader,b.pinch.distanceTo(target));r.loaderSamples++;
              }
              if (w.id==='revolver' && b.side==='Left' && view.guns[wi].reloadRig.leftContact.position.y>.98) {
                const target=view.guns[wi].animRoot.getObjectByName('part_cylinder').localToWorld(new T.Vector3(-.021,0,.004));
                r.brace=Math.max(r.brace,b.grip.distanceTo(target));r.braceSamples[f<.5?0:1]++;
              }
              if (b.p.distanceTo(prev[i].p) > r.elbow) { r.elbow = b.p.distanceTo(prev[i].p); r.elbowFrame = frame; r.elbowSide = i; }
              r.wrist = Math.max(r.wrist, b.q.angleTo(prev[i].q));
            });
            prev = now;
          }
        }
        // 장전 취소와 산탄총 마무리 → 다시 준비 자세.
        wp.reload = { t: w.reload * .45, total: w.reload, shell: w.id === 'm870', first: true };
        for (let frame = 0; frame < 30; frame++) view.updateViewmodel(dt);
        r.surface=Math.max(r.surface,skinVolume().surfaceRatio);
        prev = sample(); wp.reload = null; view.updateViewmodel(dt);
        sample().forEach((b, i) => { r.cancel = Math.max(r.cancel, b.p.distanceTo(prev[i].p)); });
        for (let frame = 0; frame < 90; frame++) view.updateViewmodel(dt);
      }
      r.guns = 0; vmScene.traverseVisible(o => { if (o.name === 'anim_grip') r.guns++; });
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
        if (['akimbo','m249'].includes(w.id)) {
          r.surface=Math.max(r.surface,skinVolume().surfaceRatio);
          const muzzle=pos(view.guns[wi].flash).project(vmCam);
          if (!(Math.abs(muzzle.x)<1 && muzzle.y>-.95 && muzzle.y<1)) throw Error(`${w.id}: sprint/ADS gun left the screen (${muzzle.toArray()})`);
        }
      }
      result.push(r);
    }
    return result;
  });
  for (const r of results) {
    assert(r.surface<4,`${r.id}: FP hand surface stretched ${r.surface.toFixed(2)}x`);
    assert(r.finite, `${r.id}: finite arm transforms`);
    if (!['knife', 'kunai'].includes(r.id)) assert.equal(r.arms, 2, `${r.id}: both arms visible`);
    if (!['knife', 'kunai'].includes(r.id)) assert(r.thumb > .30, `${r.id}: independent thumb opposition was not applied`);
    assert(r.shell < .004, `${r.id}: FP shell detached from finger pads ${r.shell}`);
    if (r.id === 'm870') {
      assert(r.shellSamples > 3, 'FP shell contact activates during insertion');
      assert(r.idleGripAngle < .20, `FP resting palm misses the fore-end orientation (${r.idleGripAngle}rad)`);
    }
    if (['m870','revolver'].includes(r.id)) {
      assert(r.bend<.30 && r.twist<1.17,`${r.id}: neutral FP wrist limit (${r.bend}, ${r.twist})`);
      if(r.id==='m870')assert(r.idleIndex>.80 && r.idleIndex<.96,'M870 FP idle must use support fingers, not the loading pinch');
      else assert(r.idleIndex>.40 && r.idleIndex<.58,'revolver FP free hand must relax at hip');
    }
    if (r.id==='revolver') assert(r.loaderSamples>10 && r.loader<.004,`FP loader left the finger pads (${r.loaderSamples}, ${r.loader}m)`);
    if (r.id==='revolver') assert(r.braceSamples.every(n=>n>4) && r.brace<.004,`FP cylinder palm contact (${r.braceSamples}, ${r.brace}m)`);
    if (['ar','mp5','awm','m249'].includes(r.id)) {
      assert(r.magazineSamples>8,`${r.id}: FP magazine contact must activate`);
      assert(r.magazine<.02 && r.magazineAngle<.34,`${r.id}: FP magazine hand alignment (${r.magazine}m, ${r.magazineAngle}rad)`);
      assert(r.magazinePip>1.18,`${r.id}: FP fingers open while transporting magazine`);
    }
    assert(r.skin > .60, `${r.id}: collapsed FP arm skin ${r.skin}: ${JSON.stringify(r.skinDetail)}`);
    assert(r.hinge < .005, `${r.id}: elbow hinge plane ${r.hinge}`);
    assert(r.bend < .57 && r.twist < 1.76, `${r.id}: wrist anatomical limits (${r.bend}, ${r.twist})`);
    assert.equal(r.guns, ['knife', 'kunai'].includes(r.id) ? 0 : r.id === 'akimbo' ? 2 : 1, `${r.id}: previous weapon hidden after switching`);
    assert(r.elbow < 0.12, `${r.id}: elbow step ${r.elbow}m`);
    assert(r.wrist < 0.28, `${r.id}: wrist flip ${r.wrist}rad`);
    assert(r.cancel < 0.12, `${r.id}: cancel snap ${r.cancel}m`);
    if (r.dual) assert(r.dual.center < 0.001 && r.dual.height < 0.001 && r.dual.gap > 0.22 && r.dual.gap < 0.26 && r.dual.sight === 'dual', 'dual ADS is symmetric around shared crosshair');
    console.log(`✓ FP ${r.id}: reload/move/ADS/switch (elbow ${(r.elbow * 100).toFixed(1)}cm/frame, skin ${r.skin.toFixed(3)})`);
  }
  assert.deepEqual(errors, []);
  if(process.env.ANIMATION_REPORT)fs.writeFileSync(process.env.ANIMATION_REPORT,JSON.stringify(results,null,2)+'\n');
} finally { await browser.close(); if (server) server.stop(); }
