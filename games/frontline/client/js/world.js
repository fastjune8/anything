import { createAmbience } from './world/ambience.js';
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { assetModel } from './mapassets.js';
import { rng, canvasTex } from './world/proctex.js';
import { drawMat } from './world/matstyle.js';
import { presetOf, derivedMaps } from './world/materials.js';
import { INDOOR, INDOOR_BOXES, MAX_INDOOR, patchIndoor } from './world/indoor.js';
import { boxGeo, rampGeo, beamGeo } from './world/geometry.js';
import { createWindows } from './world/windows.js';
import { createGround } from './world/ground.js';
import { createHills } from './world/hills.js';
import { createShadowCull } from './world/shadowcull.js';
import { createBatch, MERGE_CELL } from './world/batch.js';
import { addTrees } from './world/trees.js';
import { WINDOW_GLASS } from '../../shared/maps/windows.js';

export { MAT_PRESETS } from './world/materials.js';

// 월드(하늘·빛·그림자·지면·맵 물체)를 장면에 만든다. 절차적 텍스처·재질·실내 조명·지오메트리는 world/ 아래 모듈이 맡고, 여기는 그것들을 조립한다.
// (게임과 스튜디오가 같은 코드로 그린다 — 에디터에서 본 그대로 게임에 나온다)
const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping };

// 하늘·조명·지면·먼 산을 만들고, 맵(구조물)은 setMap(layout) 으로 올린다. layout = shared/maps 의 { boxes, trees, colliders }
// look = content/looks.json 의 분위기 하나. 나중에 setLook 으로 바꿀 수 있다 (스튜디오에서 고치는 즉시 보기)
// opts.fogScale: 안개 짙기 배율 (맵 에디터는 위에서 내려다보므로 옅게)
export function buildWorld(scene, renderer, look, opts = {}) {
  const windows=createWindows(scene);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let textures = {}, derived = {}, MAT_DEF = {};
  const matCache = new Map();
  const getMat = (name, tint) => {
    const key = name + ':' + (tint ?? '');
    if (matCache.has(key)) return matCache.get(key);
    const d = MAT_DEF[name] || MAT_DEF.concrete;
    const tex = textures[name] || textures.concrete;
    const P = presetOf(name, d), dm = derived[name] || derived.concrete;
    const m = new THREE.MeshStandardMaterial({ // 색 + Normal + Roughness/Metalness (값은 맵에 들어 있으므로 배율 1)
      map: tex, normalMap: dm.normal, normalScale: new THREE.Vector2(d.bump * P.nrm, d.bump * P.nrm),
      roughnessMap: dm.orm, metalnessMap: dm.orm, roughness: 1, metalness: 1,
      envMapIntensity: P.env, color: tint ?? 0xffffff,
    });
    patchIndoor(m);
    matCache.set(key, m);
    return m;
  };

  // ── 하늘 / 조명 (값은 setLook 에서) ──
  const sunDir = new THREE.Vector3();
  const sky = new Sky();
  sky.scale.setScalar(4000);
  const u = sky.material.uniforms;
  const envScene = new THREE.Scene();
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(3000, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }));
  envGround.position.y = -2; envScene.add(envGround);
  const _grey = new THREE.Color(0.32, 0.32, 0.32); // 땅빛 채도를 눌러서 그늘·천장이 갈색으로 물들지 않게
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0xb4bcc2, 0.0042);

  const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 10; sc.far = 320;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const fill = new THREE.HemisphereLight(0xbfd4ea, 0x5a5140, 0.55);
  scene.add(fill);

  const { ground, paintGround } = createGround(scene);
  const { hills, hillMat, hillFarMat } = createHills(scene);
  let leafMats = [], leafKey = '';

  // ── 구조물 / 나무: 맵마다 다르므로 setMap 으로 통째로 갈아 끼운다 ──
  const ambience = createAmbience(scene);
  // r170's shared depth material can retain an old albedo sampler when textured
  // boxes and texture-free GLBs alternate. Opaque static geometry needs no sampler.
  const opaqueDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const clearDepthMaps = (_renderer, _object, _camera, _shadowCamera, _geometry, depth) => {
    depth.map = null; depth.alphaMap = null;
  };
  const mapGroup = new THREE.Group();
  scene.add(mapGroup);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
  let lastLayout = null, current = null, groundMat = null, environmentTarget = null;

  // 분위기 바꾸기: 빛·하늘·안개·재질을 다시 만들고, 올려 둔 맵을 다시 그린다
  // only: 다시 만들 재질 이름 목록 (없으면 전부, [] = 빛·하늘만). 분위기 에디터가 고친 것만 빨리 다시 그릴 때
  function setLook(lk, only) {
    current = lk;
    MAT_DEF = lk.materials;
    const names = only || Object.keys(lk.materials);
    if (!only) { for (const t of Object.values(textures)) t.dispose(); for (const x of Object.values(derived)) { x.normal.dispose(); x.orm.dispose(); } textures = {}; derived = {}; }
    for (const [key, m] of [...matCache]) if (!only || names.includes(key.split(':')[0])) { m.dispose(); matCache.delete(key); }
    for (const k of names) {
      if (textures[k]) textures[k].dispose();
      textures[k] = canvasTex(k === 'ground' ? 1024 : 512, drawMat(k, lk.materials[k]), aniso);
      if (derived[k]) { derived[k].normal.dispose(); derived[k].orm.dispose(); }
      derived[k] = derivedMaps(textures[k].image, lk.materials[k], presetOf(k, lk.materials[k]), aniso);
      textures[k].name = `${lk.id}/${k}/color`;
      derived[k].normal.name = `${lk.id}/${k}/normal`; derived[k].orm.name = `${lk.id}/${k}/orm`;
    }
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - lk.sun.elev), THREE.MathUtils.degToRad(lk.sun.azim));
    u.turbidity.value = lk.sky.turbidity; u.rayleigh.value = lk.sky.rayleigh; u.mieCoefficient.value = lk.sky.mie; u.mieDirectionalG.value = lk.sky.mieG;
    u.sunPosition.value.copy(sunDir);
    sun.color.set(lk.sun.color); sun.intensity = lk.sun.intensity; sun.position.copy(sunDir).multiplyScalar(150);
    fill.color.set(lk.fill.sky); fill.groundColor.set(lk.fill.ground); fill.intensity = lk.fill.intensity;
    scene.fog.color.set(lk.fog.color); scene.fog.density = lk.fog.density * (opts.fogScale ?? 1);
    // 주변 반사: 하늘을 한 번 찍어서
    envGround.material.color.set(lk.fill.ground).lerp(_grey, 0.55).multiplyScalar(lk.envGround ?? 0); envGround.visible = (lk.envGround ?? 0) > 0; // 반사 아래쪽 = 땅 (없으면 하늘 셰이더의 지평선 아래)
    const skyWasVisible=sky.visible; sky.visible=true;
    scene.remove(sky); envScene.add(sky);
    const pmrem = new THREE.PMREMGenerator(renderer);
    if (environmentTarget) environmentTarget.dispose();
    environmentTarget = pmrem.fromScene(envScene, 0, 1, 5000);
    scene.environment = environmentTarget.texture;
    pmrem.dispose();
    envScene.remove(sky); scene.add(sky); sky.visible=skyWasVisible;
    scene.environmentIntensity = lk.env;
    renderer.toneMappingExposure = lk.exposure;
    renderer.toneMapping = TONE[lk.tone] ?? THREE.ACESFilmicToneMapping;
    INDOOR.uIndoorAmb.value = lk.indoor?.ambient ?? 1;
    INDOOR.uIndoorCol.value.set(lk.indoor?.color || '#ffffff').multiplyScalar(lk.indoor?.intensity ?? 0);
    hillMat.color.set(lk.hills);
    hillFarMat.color.set(lk.hills).lerp(new THREE.Color(lk.fog.color), 0.4); // 먼 줄은 안개색 쪽으로 옅게
    const leavesChanged = JSON.stringify(lk.leaves) !== leafKey;
    if (leavesChanged) { // 나뭇잎 색이 바뀌었을 때만 (나무가 쓰던 재질을 버리므로 맵을 다시 그린다)
      for (const m of leafMats) m.dispose();
      leafMats = lk.leaves.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }));
      leafKey = JSON.stringify(lk.leaves);
    }
    const gt = textures.ground, gTile = MAT_DEF.ground.tile || 14;
    gt.repeat.set(600 / gTile, 600 / gTile);
    if (groundMat) groundMat.dispose();
    groundMat = patchIndoor(getMat('ground').clone()); groundMat.vertexColors = true; // 꼭짓점 색(paintGround)을 곱한다. 재질은 지면 전용 복제본
    ground.material = groundMat;
    if (lastLayout && (!only || names.some(k => k !== 'ground') || leavesChanged)) setMap(lastLayout);
  }

  const shadow = createShadowCull(sunDir, mapGroup, () => api);
  const mapStats = { sources: 0, meshes: 0, merged: 0, unmerged: 0, assetInstances: 0, assetMeshes: 0, assetTris: 0 };

  // glb 재질: 이름으로 프리셋을 골라 반사 세기를 맞추고 실내 조명을 넣는다 (텍스처는 glb 것 그대로, 한 번만)
  const tunedAssets = new WeakSet();
  function tuneAssetMat(m) {
    if (tunedAssets.has(m)) return;
    tunedAssets.add(m);
    const key = (m.name || '').replace(/^NS_/, ''), P = presetOf(key);
    if (key === 'Glass' || key === 'District_glazing' || key === 'District_window_glazing') { m.envMapIntensity = P.env; m.depthWrite = false; m.roughness = Math.max(m.roughness, 0.08); }
    else m.envMapIntensity = P.env;
    if(key==='District_window_glazing') {m.forceSinglePass=true;m.envMapIntensity=WINDOW_GLASS.envMapIntensity;} // One two-sided sheet per window.
    patchIndoor(m);
  }

  function setMap(layout) {
    lastLayout = layout;
    const enclosed=!!layout.presentation?.enclosed;
    sky.visible=!enclosed; sun.visible=!enclosed;
    for(const hill of hills) hill.visible=!enclosed;
    ground.visible = !(layout.presentation?.revision === 2 && layout.presentation.theme === 'aster');
    ambience.setMap(layout);
    windows.setMap(layout);
    { let half = 0; for (const b of layout.boxes) if (!b.invisible && b.h >= 4) half = Math.max(half, Math.abs(b.x) - b.w / 2, Math.abs(b.z) - b.d / 2); paintGround(half > 20 ? half : 56); } // 외곽 벽 안쪽 면
    for (const child of [...mapGroup.children]) { // 이전 맵 치우기 (재질은 공유하므로 모양만 해제)
      mapGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
    }
    // 그림자 카메라를 플레이 공간에 맞춘다 (같은 4096 맵으로 더 촘촘한 그림자). 바깥 산·나무는 원래 그림자 밖
    { let ext = 0; for (const b of layout.boxes) if (!b.invisible) ext = Math.max(ext, Math.abs(b.x) + b.w / 2, Math.abs(b.z) + b.d / 2);
      const R = Math.min(80, Math.max(30, ext + 6)); sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.updateProjectionMatrix(); }
    INDOOR.uIndoorN.value = 0;
    let floor = 0;
    for (const b of layout.boxes) if (!b.invisible && b.y < floor) floor = b.y; // 그림자를 받을 수 있는 가장 낮은 면
    shadow.setFloor(floor);
    mapStats.sources = 0; mapStats.meshes = 0; mapStats.merged = 0; mapStats.unmerged = 0; mapStats.assetInstances = 0; mapStats.assetMeshes = 0; mapStats.assetTris = 0;
    // 시각 모델(.glb): 불러온 것만. replacedBy 가 가리키는 모델이 있으면 그 박스의 눈에 보이는 모양은 건너뛴다 (충돌 박스는 layout.colliders 가 따로 갖는다)
    const assetGeos = []; // 모델 메쉬도 아래 emit 으로 (재질 × 그림자 × 공간 칸) 묶음에 합친다 — 같은 이름 재질은 모델끼리 공유하므로(mapassets.js) 모델이 늘어도 그리기 호출이 덜 는다
    const placed = new Set(), _pos = new THREE.Vector3(), _bx = new THREE.Box3(), _am = new THREE.Matrix4(), _aq = new THREE.Quaternion(), _ae = new THREE.Euler();
    for (const a of layout.assets || []) {
      const model = assetModel(a.id);
      if (!model) continue;
      placed.add(a.id); mapStats.assetInstances++;
      _am.compose(_pos.set(a.x, a.y, a.z), _aq.setFromEuler(_ae.set(0, -THREE.MathUtils.degToRad(a.rot || 0), 0)), new THREE.Vector3(a.s || 1, a.s || 1, a.s || 1));
      const ib = INDOOR_BOXES[a.id];
      if (ib && INDOOR.uIndoorN.value < MAX_INDOOR) { // 실내 상자도 같은 변환으로 (180° 대칭 복제 포함)
        _bx.set(new THREE.Vector3(...ib.min), new THREE.Vector3(...ib.max)).applyMatrix4(_am);
        const n = INDOOR.uIndoorN.value++; INDOOR.uIndoorMin.value[n].copy(_bx.min); INDOOR.uIndoorMax.value[n].copy(_bx.max);
      }
      model.traverse(o => {
        if (!o.isMesh) return;
        const mats = [].concat(o.material);
        for (const m of mats) tuneAssetMat(m);
        for (const m of mats) for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) if (m[k] && m[k].anisotropy < aniso) { m[k].anisotropy = aniso; m[k].needsUpdate = true; }
        const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(_am, o.matrixWorld)); // 위치를 구워 넣어야 그림자 컬이 박스를 바로 쓴다
        const cast = a.shadow !== 'none' && !/^NS_/.test(o.name) && !mats.some(m => m.transparent);
        assetGeos.push([geo, o.material, a.x, a.z, cast, !mats.some(m => m.transparent)]);
        mapStats.assetMeshes++; mapStats.assetTris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      });
    }
    const { emit, flush } = createBatch(mapGroup, mapStats);
    // Each pane/lantern shell needs its own depth-sort centre. Merging distant
    // lighthouses can reorder the shell against the lamp inside as the eye moves.
    for (const [geo, mat, x, z, cast, recv] of assetGeos) {
      const mats=[].concat(mat),pane=mats.some(m=>m.name==='District_window_glazing');
      const shell=mats.some(m=>m.name==='District_glazing');
      const mesh=emit(geo,mat,x,z,cast,recv,pane||shell);if(pane)windows.addPane(mesh);
    }
    const r = rng(99);
    for (const b of layout.boxes) {
      if (b.invisible || (b.swap && placed.has(b.swap))) continue;
      const d = MAT_DEF[b.mat] || MAT_DEF.concrete;
      let geo;
      if (b.glass) {geo=new THREE.PlaneGeometry(Math.max(b.w,b.d),b.h);if(b.w<b.d)geo.rotateY(Math.PI/2);}
      else if (b.beam) geo = beamGeo(b.beam);
      else if (b.shape === 'cyl') geo = new THREE.CylinderGeometry(b.w / 2, b.w / 2, b.h, 18);
      else if (b.shape === 'ramp') geo = rampGeo(b.w, b.h, b.d, b.ramp, d.tile);
      else geo = boxGeo(b.w, b.h, b.d, b.fit ? 0 : d.tile);
      geo.translate(b.x, b.y + b.h / 2, b.z);
      const mesh=emit(geo,b.glass?windows.material:getMat(b.mat,b.tint),b.x,b.z,!b.glass&&!b.noShadow,!b.glass,!!b.glass||Math.max(b.w,b.d)>MERGE_CELL);
      if(b.glass)windows.addPane(mesh);
    }

    addTrees(layout.trees, emit, r, trunkMat, leafMats);
    flush();
    for (const mesh of mapGroup.children) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.every(m => !m.transparent && !m.alphaTest && !m.displacementMap)) {
        mesh.customDepthMaterial = opaqueDepth; mesh.onBeforeShadow = clearDepthMaps;
      }
    }

  }

  setLook(look);
  const api = { setMap, setLook, breakWindow:windows.breakPane,setWindowStates:windows.setStates,windowStats:windows.stats,breakConsole:ambience.breakConsole,setConsoleStates:ambience.setConsoleStates,get powerStats(){return ambience.powerStats;}, ambienceStats: ambience.stats, sunDir, mapStats, beginShadowCull: shadow.beginShadowCull, shadowCull: true, shadowStats: { staticTotal: 0, staticOn: 0 }, get look() { return current; } };
  return api;
}
