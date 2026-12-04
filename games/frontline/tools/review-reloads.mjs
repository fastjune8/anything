// Render the actual FP viewmodel and TP animator at gameplay timing.
// Usage: node tools/review-reloads.mjs /absolute/output/directory [--hands] [--weapon=m249] [--skin=desperado]
import { chromium } from 'playwright-core';
import { startServer } from '../tests/helpers.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const out = path.resolve(process.argv[2] || '/tmp/frontline-reload-review');
const fpDetail = process.argv.includes('--fp-hands');
const detail = process.argv.includes('--hands') || fpDetail;
const lead = Number(process.argv.find(a=>a.startsWith('--idle='))?.slice(7) || .2);
const only = process.argv.find(a => a.startsWith('--weapon='))?.slice(9);
const skin = process.argv.find(a => a.startsWith('--skin='))?.slice(7);
await mkdir(out, { recursive: true });
const server = await startServer();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: detail ? 1920 : 1280, height: 480 } });
  page.on('pageerror', e => { throw e; });
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(`http://localhost:${server.port}/?nolock`);
  await page.waitForFunction(() => window.__g, null, { polling: 100, timeout: 60000 });
  const reviewInfo = await page.evaluate(async ({detail,fpDetail,lead,skin}) => {
    const T = await import('three'), { TPAnimator, newCharState } = await import('/js/charanim.js');
    const { buildGun } = await import('/js/guns.js'), { WEAPONS } = await import('/shared/weapons.js');
    const { dressSkin } = await import('/js/gunskinmodels.js');
    const { CHAR_FILES } = await import('/js/charassets.js');
    const sc = await import('/js/scene.js'), state = await import('/js/state.js'), view = await import('/js/viewmodel.js');
    const scene = new T.Scene(); scene.background = new T.Color('#adb7c3');
    scene.add(new T.HemisphereLight(0xffffff, 0x555577, 2.2));
    const sun = new T.DirectionalLight(0xffffff, 3); sun.position.set(3, 5, -3); scene.add(sun);
    const camera = new T.PerspectiveCamera(42, 4 / 3, .01, 100);
    camera.position.set(.95, 1.4, -1.4); camera.lookAt(0, 1.18, -.10);
    sc.renderer.setPixelRatio(1); sc.renderer.setSize(detail ? 1920 : 1280, 480); sc.renderer.shadowMap.enabled = false;
    sc.vmCam.aspect = 4 / 3; sc.vmCam.updateProjectionMatrix(); sc.vmScene.background = new T.Color('#adb7c3');
    const canvas = document.createElement('canvas'); canvas.width = detail ? 1920 : 1280; canvas.height = 514;
    const handCamera = new T.PerspectiveCamera(38,4/3,.01,100);
    window.review = { T, TPAnimator, newCharState, buildGun, dressSkin, skin, WEAPONS, sc, state, view, scene, camera, handCamera, canvas, detail, fpDetail, lead };
    return { characters: CHAR_FILES, ids: WEAPONS.filter(w => !['melee', 'kunai'].includes(w.kind)).map(w => w.id) };
  }, {detail,fpDetail,lead,skin});
  await writeFile(path.join(out,'manifest.json'),JSON.stringify({ ...reviewInfo, skin, fps:30, idle:lead },null,2)+'\n');
  for (const id of reviewInfo.ids.filter(id => !only || id === only)) {
    const frames = await page.evaluate(id => {
      const r = window.review, { state, view } = r, wi = r.WEAPONS.findIndex(w => w.id === id), w = r.WEAPONS[wi];
      if (r.a) r.scene.remove(r.a.root);
      r.a = r.TPAnimator.create(); const gun = r.buildGun(id, false, {}, false);
      if(r.skin)r.dressSkin(gun.group,r.skin);
      if (id === 'akimbo') gun.twin = r.buildGun(id, false, {}, false);
      r.a.setGun(gun); r.scene.add(r.a.root); r.s = r.newCharState(); r.s.rifle = true;
      Object.assign(state.wp, { cur: wi, adsT: 0, reload: null, drawT: 0, sprintT: 0, vmKick: 0, swayX: 0, swayY: 0 });
      state.me.yaw = state.me.pitch = 0; state.me.onGround = true; state.me.vel.set(0, 0, 0);
      for (let i = 0; i < 120; i++) { r.a.update(1 / 60, r.s); view.updateViewmodel(1 / 60); }
      r.duration = id === 'm870' ? w.reload * 3 + .55 : w.reload;
      r.w = w; r.time = 0;
      return Math.ceil((r.duration + r.lead + .4) * 30);
    }, id);
    const dir = path.join(out, id); await mkdir(dir, { recursive: true });
    for (let frame = 0; frame <= frames; frame++) {
      const png = await page.evaluate(frame => {
        const r = window.review, { state, view, sc, w } = r;
        if(r.skin)r.dressSkin(view.guns[state.wp.cur].group,r.skin);
        for (let sub = 0; sub < 2; sub++) {
          const t = frame / 30 + sub / 60 - r.lead;
          r.s.endF = null; r.s.shell = w.id === 'm870';
          if (t >= 0 && t < r.duration && (w.id !== 'm870' || t < w.reload * 3)) {
            const cycle = w.id === 'm870' ? Math.floor(t / w.reload) : 0;
            const phase = (t - cycle * w.reload) / w.reload;
            r.s.reloadF = phase;
            state.wp.reload = { t: phase * w.reload, total: w.reload, shell: w.id === 'm870', first: cycle === 0 };
          } else {
            r.s.reloadF = null; state.wp.reload = null;
            if (w.id === 'm870' && t >= w.reload*3 && t < r.duration) r.s.endF = (t - w.reload * 3) / .55;
          }
          r.a.update(1 / 60, r.s); view.updateViewmodel(1 / 60);
        }
        if(r.skin==='desperado' && (view.guns[state.wp.cur].model!=='sr_highnoon_v_2' || r.a.gun.model!=='sr_highnoon_v_2')) throw new Error('Both reload views must use the authored High Noon rig');
        const renderer = sc.renderer; renderer.setScissorTest(true);
        renderer.setViewport(0, 0, 640, 480); renderer.setScissor(0, 0, 640, 480); renderer.clear(); renderer.render(sc.vmScene, sc.vmCam);
        renderer.setViewport(640, 0, 640, 480); renderer.setScissor(640, 0, 640, 480); renderer.clear(); renderer.render(r.scene, r.camera);
        if (r.detail) {
          let hand=r.a.bones.get('LeftHand');
          if (r.fpDetail) {
            const candidates=[];
            sc.vmScene.traverseVisible(o=>{
              if(o.name===(w.id==='akimbo'?'RightHand':'LeftHand') && o.getWorldScale(new r.T.Vector3()).length()>.5) candidates.push(o);
            });
            // Akimbo's left arm is a mirrored right-arm clone.
            candidates.sort((a,b)=>a.getWorldPosition(new r.T.Vector3()).x-b.getWorldPosition(new r.T.Vector3()).x);
            if(candidates.length)hand=candidates[0];
          }
          const focus=hand.getWorldPosition(new r.T.Vector3());
          r.handCamera.position.copy(focus).add(r.fpDetail ? new r.T.Vector3(-.25,.10,.28) : new r.T.Vector3(w.id === 'm249' ? -.23 : .23,.16,-.32));r.handCamera.lookAt(focus);
          renderer.setViewport(1280,0,640,480);renderer.setScissor(1280,0,640,480);renderer.clear();renderer.render(r.fpDetail ? sc.vmScene : r.scene,r.handCamera);
        }
        renderer.setScissorTest(false);
        const ctx = r.canvas.getContext('2d'); ctx.drawImage(renderer.domElement, 0, 0);
        ctx.fillStyle = '#1b2433'; ctx.fillRect(0, 480, r.canvas.width, 34); ctx.fillStyle = '#f5f7fa'; ctx.font = '20px sans-serif';
        ctx.fillText(`${w.id.toUpperCase()} / FIRST PERSON`, 14, 504); ctx.fillText(`THIRD PERSON / ${(frame / 30).toFixed(2)}s`, 654, 504);
        if (r.detail) ctx.fillText(r.fpDetail ? 'FIRST PERSON / LEFT WRIST DETAIL' : 'LEFT HAND / CONTACT DETAIL',1294,504);
        return r.canvas.toDataURL('image/png').split(',')[1];
      }, frame);
      await writeFile(path.join(dir, `${String(frame).padStart(4, '0')}.png`), Buffer.from(png, 'base64'));
    }
    console.log(`${id}: ${frames + 1} frames`);
  }
} finally { await browser.close(); server.stop(); }
