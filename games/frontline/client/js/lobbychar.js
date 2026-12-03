// 로비 가운데 무대의 캐릭터: 게임 안과 똑같은 3인칭 모델(TPAnimator)·옷(outfit.js)·총(guns.js)을 그대로 불러와 세워 둔다.
//   메인 화면(scene.js)과 따로 작은 렌더러를 쓴다 (로비 창이 보일 때만 그린다).
//   카메라는 직교(1단위 = 1m). 자리마다 DOM 에 자리표시 칸(.fwrap[data-real])을 두고, 매 프레임 그 칸의 화면 위치에 모델을 맞춘다 → 이름표·버튼은 DOM 그대로.
import * as THREE from 'three';
import { WEAPONS } from '/shared/weapons.js';
import { sanitizeOutfit } from '/shared/cosmetics.js';
import { TPAnimator, holdsGun, newCharState } from './charanim.js';
import { dress, setOutfit } from './outfit.js';
import { buildGun } from './guns.js';
import { paintGun } from './gunpaint.js';

const HEIGHT_M = 3.3;     // 무대 높이가 몇 m 로 보일지 (머리 위 이름표·칩 자리 포함)

export function createCharStage(canvas, host, slotCount) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3f55, 1.5));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6); key.position.set(-2, 4, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.6); rim.position.set(3, 2, -4); scene.add(rim);
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -20, 20); camera.position.z = 10;

  const rigs = [];
  for (let i = 0; i < slotCount; i++) {
    const anim = TPAnimator.create();
    if (!anim) return null; // 캐릭터 모델이 없다 → 부르는 쪽이 그림으로 대신한다
    anim.root.visible = false; scene.add(anim.root);
    rigs.push({ anim, outfit: dress(anim.inst, sanitizeOutfit(null), { view: 'tp' }), ok: '', guns: new Map(), wid: '', cs: newCharState() });
  }

  let items = [], w = 0, h = 0, ppm = 100;
  function resize() {
    const r = host.getBoundingClientRect();
    const nw = Math.max(1, Math.round(r.width)), nh = Math.max(1, Math.round(r.height));
    if (nw === w && nh === h) return;
    w = nw; h = nh; ppm = Math.min(h / HEIGHT_M, w / 4.4);
    renderer.setSize(w, h, false);
    camera.right = w / ppm; camera.top = h / ppm; camera.updateProjectionMatrix();
    host.style.setProperty('--ppm', `${ppm}px`);
  }
  new ResizeObserver(resize).observe(host); resize();

  function gunFor(rig, id) {
    let g = rig.guns.get(id);
    if (!g) {
      g = buildGun(id, false, {}, false);
      const wd = WEAPONS.find(x => x.id === id);
      if (wd && wd.kind === 'akimbo') { g.twin = buildGun(id, false, {}, false); g.twin.group.visible = false; }
      rig.guns.set(id, g);
    }
    return g;
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!canvas.offsetParent || document.hidden) return; // 로비가 안 보이면(경기 중·다른 화면) 그리지 않는다
    resize();
    const cr = canvas.getBoundingClientRect();
    rigs.forEach((rig, i) => {
      const it = items[i];
      if (!it || !it.el.isConnected) { rig.anim.root.visible = false; return; }
      const r = it.el.getBoundingClientRect();
      const root = rig.anim.root;
      root.visible = true;
      root.scale.setScalar(it.k || 1);
      root.position.set((r.left + r.width / 2 - cr.left) / ppm, (cr.bottom - r.bottom) / ppm, 0);
      root.rotation.y = Math.PI + (it.yaw || 0); // 모델 정면(-Z)을 카메라 쪽으로
      const key2 = JSON.stringify(it.outfit || null);
      if (key2 !== rig.ok) { rig.ok = key2; setOutfit(rig.outfit, sanitizeOutfit(it.outfit)); }
      const wid = WEAPONS.some(x => x.id === it.weapon) ? it.weapon : WEAPONS[0].id;
      if (wid !== rig.wid) { rig.wid = wid; rig.anim.setGun(gunFor(rig, wid)); }
      paintGun(rig.guns.get(wid), it.skin);
      rig.cs.rifle = holdsGun(WEAPONS.find(x => x.id === wid));
      rig.anim.update(dt, rig.cs);
    });
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  // 자리마다 { el: 자리표시 칸, outfit, weapon: 무기 id, skin: 총기 스킨, yaw, k } — 없는 자리는 숨긴다
  return { show(list) { items = list; } };
}
