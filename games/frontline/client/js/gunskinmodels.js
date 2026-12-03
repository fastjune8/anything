// Model skins with authored clips replace the complete weapon rig. Removing a
// skin restores the original model/controls; cached variants retain gun identity.
// Legacy static skins below can still replace only their visual parts.
//   스킨 .glb 의 물체: skin_body · skin_fx(그 밖의 skin_*) = 원래 총 좌표 그대로 붙인다, skin_mag = part_mag 의 모양을 대신한다 (원점이 같다)
//   원래 총의 메시는 감추되, 장전 때 손이 당기는 노리쇠(part_bolt)는 남기고 스킨의 색(colors)을 입힌다
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODEL_SKINS, SHOP_SKINS } from '/shared/shop.js';
import { WEAPONS } from '/shared/weapons.js';
import { applySkin } from './modelrules.js';
import { skinPalette } from './gunskins.js';
import { applyPattern } from './gunpattern.js';
import { gunForModelRoot, captureGunVariant, createGunVariant, activateGunVariant } from './guns.js';

const loaded = new Map(); // 스킨 id → 모델
const loader = new GLTFLoader();
await Promise.all(MODEL_SKINS.map(async s => {
  try { const gltf=await loader.loadAsync(`/content/${s.model}`);gltf.scene.animations=gltf.animations;loaded.set(s.id,gltf.scene); }
  catch (e) { console.warn(`스킨 모델을 불러오지 못해 색만 입힙니다: ${s.model}`, e); }
}));

const MAGS = ['part_mag', 'discarded_part_mag']; // 모양을 skin_mag 로 바꾸는 것
const worn = new WeakMap();                      // 총 모델 → { id, undo }
const variants = new WeakMap(); // Stable gun -> base + cached authored variants.

const inside = (o, root, name) => { for (let p = o; p && p !== root; p = p.parent) if (p.name === name) return true; return false; };

function wear(root, src) {
  const undo = [], originals = [];
  root.traverse(o => { if (o.isMesh) originals.push(o); });
  const ref = originals[0], refMask = ref.layers.mask; // 아래에서 원래 메시의 층을 빼기 전에 담아 둔다
  // 그림자·렌더 설정은 원래 총을 따른다
  const like = m => { m.castShadow = ref.castShadow; m.receiveShadow = ref.receiveShadow; m.frustumCulled = ref.frustumCulled; m.renderOrder = ref.renderOrder; m.layers.mask = refMask; m.userData.sharedGeo = true; return m; };
  const mag = src.getObjectByName('skin_mag');
  for (const o of originals) {
    if (mag && MAGS.includes(o.name)) {
      const old = { geometry: o.geometry, material: o.material, userData: o.userData };
      o.geometry = mag.geometry; o.material = mag.material; o.userData = { sharedGeo: true }; // 질감 교체(gunmat.js) 대상에서 뺀다
      undo.push(() => Object.assign(o, old));
    } else if (!inside(o, root, 'part_bolt')) {
      const mask = o.layers.mask; o.layers.disableAll(); // visible 을 끄면 그 아래 물체까지 사라지므로 층만 뺀다
      undo.push(() => { o.layers.mask = mask; });
    }
  }
  for (const part of src.children) {
    if (part === mag) continue;
    const copy = part.clone(true);
    copy.traverse(m => { if (m.isMesh) like(m); });
    root.add(copy);
    undo.push(() => root.remove(copy));
  }
  return () => { for (const f of undo.reverse()) f(); };
}

// 총(들)에 스킨을 입힌다: 색 칸 색 + 무늬(gunpattern.js) + 모델 스킨이면 겉모양까지. root 아래의 등록 총 모델(userData.gunModel, guns.js)을 찾는다
export function dressSkin(root, key) {
  const skin = SHOP_SKINS.get(key);
  const want = skin?.model && loaded.has(key) ? WEAPONS.find(w => w.id === skin.weapon).model : null;
  const holders = [];
  root.traverse(o => { if (o.userData.gunModel) holders.push(o); });
  for (const h of holders) {
    const gun=gunForModelRoot(h), src=loaded.get(key);
    const authored=src?.animations?.some(a=>a.name==='reload');
    if(gun && (authored || variants.has(gun))) {
      let state=variants.get(gun);
      if(!state){state={base:captureGunVariant(gun),cache:new Map(),id:null};variants.set(gun,state);}
      const next=authored&&skin.weapon===gun.weaponId?key:null;
      if(state.id!==next){
        if(next&&!state.cache.has(next))state.cache.set(next,createGunVariant(gun,src,skin.model.split('/').at(-1).replace('.glb','')));
        const variant=next?state.cache.get(next):state.base;
        if(variant){activateGunVariant(gun,variant);state.id=next;}
      }
      continue;
    }
    const now = worn.get(h), next = want === h.userData.gunModel ? key : null;
    if ((now?.id || null) === next) continue;
    now?.undo(); worn.delete(h);
    if (next) worn.set(h, { id: next, undo: wear(h, loaded.get(next)) });
  }
  applySkin(root, skinPalette(key));
  applyPattern(root, skin?.pattern || null);
}
