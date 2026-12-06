// 맵 시각 모델(.glb): content/assets/index.json 에 적힌 id 의 content/assets/<id>.glb 를 불러둔다.
//   Blender → GLB 규칙은 docs/ENV_ASSET_PIPELINE.md. 충돌은 이 모델과 무관하다 (shared/maps 의 충돌 박스가 맡는다).
//   불러오지 못하면 조용히 건너뛴다 → 맵 데이터의 replacedBy 가 가리키는 박스(예전 모양)가 그대로 보인다.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const models = new Map(); // id → 불러온 scene (월드가 메쉬마다 위치·회전을 구워서 쓴다. 재질·텍스처는 공유)
//   로비를 막지 않는다: 예전에는 모듈을 읽는 동안 모든 모델(40개·11MB)을 받아 로비가 그만큼 늦게 떴다.
//   지금은 필요한 맵의 것만 ensureAssets 로 받고(scene.js loadMap), 로비가 뜬 뒤 놀고 있을 때 나머지를 미리 받아 둔다 (warmAssets)
const loader = new GLTFLoader(), pending = new Map(); // id → 받는 중인 약속
let listIds = null;
const keep = new Map(), drop = new Set(); // 재질 공유표 (여러 번에 나눠 받아도 하나를 같이 쓴다)
const idList = () => listIds ||= fetch('/content/assets/index.json', { cache: 'no-cache' }).then(r => r.json()).catch(e => { console.warn('시각 모델 목록을 불러오지 못했습니다', e); return []; });
export const assetIdsOf = layout => [...new Set((layout.assets || []).map(a => a.id))];
export const assetsMissing = ids => ids.filter(id => !models.has(id));
// ids 를 받아 둔다 (이미 있거나 받는 중이면 건너뜀). 끝나면 새로 받은 모델 수를 돌려준다
export async function ensureAssets(ids) {
  const known = new Set(await idList()), want = ids.filter(id => known.has(id) && !models.has(id));
  const fresh = [];
  await Promise.all(want.map(id => {
    if (!pending.has(id)) pending.set(id, loader.loadAsync(`/content/assets/${id}.glb`).then(g => { g.scene.updateMatrixWorld(true); models.set(id, g.scene); fresh.push(id); })
      .catch(e => console.warn(`시각 모델을 불러오지 못해 박스 모양을 씁니다: ${id}`, e)).finally(() => pending.delete(id)));
    return pending.get(id);
  }));
  shareMaterials(fresh);
  return fresh.length;
}
export const loadAllAssets = async () => ensureAssets(await idList()); // 전부 받을 때까지 기다린다 (시험·점검용)
// 로비가 뜬 뒤 놀고 있을 때 나머지 모델을 미리 받는다 (한 번에 몇 개씩 — 받는 동안 화면이 끊기지 않게)
export async function warmAssets(batch = 4) {
  const ids = assetsMissing(await idList());
  for (let i = 0; i < ids.length; i += batch) {
    await new Promise(r => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 50)));
    await ensureAssets(ids.slice(i, i + batch));
  }
}

// 같은 이름의 재질(Concrete·PaintedMetal·BareMetal·Wood·Glass)은 모든 모델이 하나를 같이 쓴다.
//   에셋 스크립트가 모두 같은 make_materials()·같은 텍스처로 내보내므로 내용이 같다 (tests/assets.test.mjs 가 확인한다).
//   → GPU 텍스처가 모델 수만큼 늘지 않고, world.js 가 재질별로 지오메트리를 합칠 수 있어 그리기 호출도 덜 는다
function shareMaterials(ids) {
  for (const id of ids) {
    const scene = models.get(id);
    if (!scene) continue;
    scene.traverse(o => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      const m = o.material, key = m.name + (m.vertexColors ? ':vc' : '');
      if (!m.name) return;
      const k = keep.get(key);
      if (!k) keep.set(key, m);
      else if (k !== m) { drop.add(m); o.material = k; }
    });
  }
  for (const m of [...drop]) {
    for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[t] && ![...keep.values()].some(k => k[t] === m[t])) m[t].dispose();
    m.dispose();
    drop.delete(m);
  }
}

export const assetModel = id => models.get(id) || null;
