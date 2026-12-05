import { F } from './schema/fields.js';
import { MAP_SCHEMA } from './schema/map.js';
import { BUILTIN_GUNS, MODEL_SCHEMA, PARTS_SCHEMA, PREFAB_SCHEMA, WEAPON_SCHEMA } from './schema/weapons.js';
import { LOOK_MATERIALS, LOOK_SCHEMA } from './schema/looks.js';
import { PASSIVE_EFFECTS, SKILL_NEEDS, SKILL_NUMS, SKILL_SCHEMA } from './schema/skills.js';
import { GUNMAT_SCHEMA, GUN_SLOTS } from './schema/gunmat.js';
import { EFFECT_SCHEMA } from './schema/effects.js';
import { MODE_SCHEMA } from './schema/modes.js';
import { check } from './schema/check.js';
export { num, int, str, bool, oneOf, color, point, list, obj, dict } from './schema/fields.js';
export { MATERIALS, COMMON_FIELDS, OBJECT_SCHEMAS, ZONE, MAP_SCHEMA } from './schema/map.js';
export { BUILTIN_GUNS, WEAPON_KINDS, WEAPON_SCHEMA, PART_SCHEMA, PARTS_SCHEMA, PREFAB_SCHEMA, MODEL_SCHEMA } from './schema/weapons.js';
export { MAT_STYLES, LOOK_MATERIALS, MAT_PRESET_IDS, LOOK_SCHEMA } from './schema/looks.js';
export { SKILL_EFFECTS, SKILL_SCHEMA, PASSIVE_EFFECTS } from './schema/skills.js';
export { GUN_SLOTS, GUNMAT_SCHEMA } from './schema/gunmat.js';
export { EFFECT_HOOKS, EMITTER_SCHEMAS, emitterSpec, EFFECT_SCHEMA } from './schema/effects.js';
export { RULES, MODE_SCHEMA } from './schema/modes.js';
export { check, objectSpec } from './schema/check.js';

export function checkPrefabs(list) {
  const errors = check(list, F('list', '프리팹 목록', { of: PREFAB_SCHEMA }));
  const ids = (Array.isArray(list) ? list : []).map(p => p && p.id);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) errors.push(`프리팹 id 중복: ${id}`); });
  return errors;
}
export function checkModels(list) {
  const errors = check(list, F('list', '등록된 모델 목록', { of: MODEL_SCHEMA }));
  const ids = (Array.isArray(list) ? list : []).map(m => m && m.id);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) errors.push(`모델 id 중복: ${id}`); });
  return errors;
}
export function checkLooks(list) {
  const errors = check(list, F('list', '분위기 목록', { of: LOOK_SCHEMA, minLen: 1 }));
  const arr = Array.isArray(list) ? list : [];
  arr.map(l => l && l.id).forEach((id, i, ids) => { if (ids.indexOf(id) !== i) errors.push(`분위기 id 중복: ${id}`); });
  for (const l of arr) if (l && l.materials) for (const k of LOOK_MATERIALS) if (!l.materials[k]) errors.push(`분위기 ${l.id}: 재질 ${k} 가 없음`);
  return errors;
}
export function checkSkills(list) {
  const errors = check(list, F('list', '스킬 목록', { of: SKILL_SCHEMA }));
  const arr = Array.isArray(list) ? list : [];
  arr.map(s => s && s.id).forEach((id, i, ids) => { if (ids.indexOf(id) !== i) errors.push(`스킬 id 중복: ${id}`); });
  for (const s of arr) {
    if (!s || !SKILL_NEEDS[s.effect]) continue;
    for (const k of SKILL_NEEDS[s.effect]) if (s[k] === undefined) errors.push(`스킬 ${s.id}: ${s.effect} 효과에는 "${SKILL_NUMS[k].label}" 가 있어야 한다`);
    if ((s.type === 'passive') !== PASSIVE_EFFECTS.includes(s.effect)) errors.push(`스킬 ${s.id}: ${s.effect} 는 ${PASSIVE_EFFECTS.includes(s.effect) ? 'passive' : 'active'} 여야 한다`);
  }
  return errors;
}
export function checkGunMaterials(d) {
  const errors = check(d, GUNMAT_SCHEMA);
  if (d && d.slots) for (const k of GUN_SLOTS) if (!d.slots[k]) errors.push(`색 칸 ${k} 의 재질이 없음`);
  return errors;
}
export function checkEffects(list) {
  const errors = check(list, F('list', '효과 목록', { of: EFFECT_SCHEMA }));
  (Array.isArray(list) ? list : []).map(e => e && e.id).forEach((id, i, ids) => { if (ids.indexOf(id) !== i) errors.push(`효과 id 중복: ${id}`); });
  return errors;
}

// 맵 전체: 모양 + 서로 맞물리는 규칙 (스폰이 맵 안에 있는가 등)
export function checkMap(m) {
  const errors = check(m, MAP_SCHEMA);
  if (errors.length) return errors;
  const inside = ([x, z], where) => { if (Math.abs(x) > m.half || Math.abs(z) > m.half) errors.push(`${where} [${x}, ${z}] 가 맵 밖 (half ${m.half})`); };
  m.spawns.ffa.forEach((p, i) => inside(p, `spawns.ffa[${i}]`));
  (m.spawns.team || []).forEach((t, k) => t.forEach((p, i) => inside(p, `spawns.team[${k}][${i}]`)));
  const zoneIds = new Set();
  for (const z of m.zones || []) { inside([z.x, z.z], `거점 ${z.id}`); if (zoneIds.has(z.id)) errors.push(`거점 id 중복: ${z.id}`); zoneIds.add(z.id); }
  return errors;
}

// modelIds: 등록된 모델 id 목록 (주면 무기의 model 이 등록된 것인지도 본다)
// skillIds: 스킬 id 목록 (주면 무기의 skills 가 있는 스킬인지도 본다)
export function checkWeapons(list, modelIds = null, skillIds = null) {
  const errors = checkWeaponsBase(list, modelIds);
  if (skillIds && Array.isArray(list)) for (const w of list) for (const k of ['primary', 'secondary']) for (const id of (w && w.skills && w.skills[k]) || []) if (!skillIds.includes(id)) errors.push(`무기 ${w.id}: 없는 스킬 "${id}" (${k})`);
  return errors;
}
function checkWeaponsBase(list, modelIds) {
  const errors = check(list, F('list', '무기 목록', { of: WEAPON_SCHEMA, minLen: 2 }));
  const ids = list.map(w => w && w.id);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) errors.push(`무기 id 중복: ${id}`); });
  if (modelIds) for (const w of list) if (w && w.model && !modelIds.includes(w.model)) errors.push(`무기 ${w.id}: 등록되지 않은 모델 "${w.model}" (모델 에디터에서 데이터로 등록)`);
  for (const w of list) if (w && w.id && !BUILTIN_GUNS.includes(w.id) && !w.model) errors.push(`무기 ${w.id}: 새 무기는 모델이 있어야 한다 (데이터로 등록된 모델을 고르세요)`);
  return errors;
}

export function checkParts(data, weaponIds) {
  const errors = check(data, PARTS_SCHEMA);
  if (errors.length) return errors;
  const slots = new Set(data.slots.map(s => s.id));
  for (const [slot, parts] of Object.entries(data.parts)) {
    if (!slots.has(slot)) errors.push(`parts.${slot}: slots 에 없는 자리`);
    for (const p of parts) for (const id of [...(p.only || []), ...(p.not || [])]) if (!weaponIds.includes(id)) errors.push(`파츠 ${p.id}: 없는 무기 id "${id}"`);
  }
  return errors;
}

export function checkModes(list, mapIds = null) {
  const errors = check(list, F('list', '모드 목록', { of: MODE_SCHEMA, minLen: 1 }));
  if (errors.length) return errors;
  const ids = list.map(m => m.id);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) errors.push(`모드 id 중복: ${id}`); });
  for (const m of list) {
    if (m.rules === 'domination' && !m.dom) errors.push(`모드 ${m.id}: 점령전 규칙에는 점령전 설정(dom)이 필요`);
    if (m.rules === 'domination' && !m.teams) errors.push(`모드 ${m.id}: 점령전은 팀이 2개여야 한다`);
    if (m.fill > m.max) errors.push(`모드 ${m.id}: 봇으로 채울 인원(${m.fill})이 최대 인원(${m.max})보다 많다`);
    if (mapIds && !mapIds.includes(m.map)) errors.push(`모드 ${m.id}: 없는 맵 "${m.map}"`);
    if (mapIds && m.mapPool) for (const id of m.mapPool) if (!mapIds.includes(id)) errors.push(`모드 ${m.id}: 맵 풀에 없는 맵 "${id}"`);
  }
  return errors;
}

// ───────── 옷 (content/cosmetics.json): 캐릭터 꾸미기 아이템. 규칙은 shared/cosmetics.js, 만드는 법은 docs/CHARACTER_CUSTOMIZATION.md ─────────
export const COSMETIC_RARITY = ['common', 'rare', 'epic', 'legendary'];
export const COSMETIC_UNLOCK = ['default', 'shop', 'season', 'achievement'];
// ref: { slots, regions, fpRegions } (shared/cosmetics.js 가 넘긴다)
export function checkCosmetics(d, ref) {
  const errors = [];
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const hex = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  if (!isObj(d)) return ['옷 데이터가 객체가 아님'];
  const slots = ref.slots, regions = ref.regions, fpRegions = new Set(ref.fpRegions);
  const colorSlots = Array.isArray(d.colorSlots) ? d.colorSlots : [];
  if (!colorSlots.length) errors.push('colorSlots 가 비었음');
  if (colorSlots.length > 8) errors.push('colorSlots 는 8개까지 (셰이더 색 배열 크기)');
  if (!colorSlots.includes('team')) errors.push('colorSlots 에 team 칸이 필요함 (팀전 색)');
  for (const c of colorSlots) {
    const m = isObj(d.materials) ? d.materials[c] : null;
    if (!m || typeof m.rough !== 'number' || typeof m.metal !== 'number') errors.push(`materials.${c}: rough·metal 숫자가 필요함`);
  }
  if (!isObj(d.palettes) || !Object.keys(d.palettes).length) errors.push('palettes 가 비었음');
  else for (const [id, p] of Object.entries(d.palettes)) for (const c of colorSlots) if (!hex(p && p[c])) errors.push(`팔레트 ${id}: ${c} 색이 없거나 #rrggbb 가 아님`);
  if (!isObj(d.teams) || !hex(d.teams.ally) || !hex(d.teams.foe)) errors.push('teams.ally / teams.foe 색이 필요함');
  if (!Array.isArray(d.skins) || !d.skins.length || !d.skins.every(hex)) errors.push('skins: #rrggbb 목록이 필요함');
  const items = Array.isArray(d.items) ? d.items : [];
  if (!Array.isArray(d.items)) errors.push('items 가 목록이 아님');
  const ids = new Map();
  items.forEach((it, i) => {
    const where = `아이템 ${it && it.id ? it.id : '#' + i}`;
    if (!isObj(it)) { errors.push(`${where}: 객체가 아님`); return; }
    if (typeof it.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(it.id)) errors.push(`${where}: id 는 소문자·숫자·_`);
    if (ids.has(it.id)) errors.push(`${where}: id 중복`);
    ids.set(it.id, it);
    if (typeof it.name !== 'string' || !it.name) errors.push(`${where}: name 이 없음`);
    if (!slots.includes(it.slot)) errors.push(`${where}: 없는 슬롯 ${it.slot}`);
    if (typeof it.tp !== 'string' || !/^wearables\/[a-z0-9_]+\.glb$/.test(it.tp)) errors.push(`${where}: tp 는 wearables/<이름>.glb`);
    if (it.fp !== undefined && (typeof it.fp !== 'string' || !/^wearables\/[a-z0-9_]+\.glb$/.test(it.fp))) errors.push(`${where}: fp 는 wearables/<이름>.glb`);
    if (it.mount !== 'skin' && !(isObj(it.mount) && typeof it.mount.bone === 'string' && it.mount.bone)) errors.push(`${where}: mount 는 "skin" 또는 { "bone": 뼈이름 }`);
    if (!Array.isArray(it.mask)) errors.push(`${where}: mask 는 목록`);
    else {
      for (const r of it.mask) if (!regions.includes(r)) errors.push(`${where}: 없는 몸 영역 ${r}`);
      if (it.mask.some(r => fpRegions.has(r)) && !it.fp) errors.push(`${where}: 1인칭에 보이는 영역(${it.mask.filter(r => fpRegions.has(r)).join(' ')})을 가리므로 fp 모델이 필요함`);
      if (isObj(it.mount) && it.mask.length) errors.push(`${where}: 뼈에 붙이는 물건은 몸을 가리지 않는다 (mask 를 비우거나 skin 으로)`);
    }
    if (!COSMETIC_RARITY.includes(it.rarity)) errors.push(`${where}: rarity 는 ${COSMETIC_RARITY.join('|')}`);
    if (!isObj(it.unlock) || !COSMETIC_UNLOCK.includes(it.unlock.type)) errors.push(`${where}: unlock.type 은 ${COSMETIC_UNLOCK.join('|')}`);
    if (it.palette !== undefined && !(isObj(d.palettes) && d.palettes[it.palette])) errors.push(`${where}: 없는 팔레트 ${it.palette}`);
    for (const k of ['occupies', 'blocks']) if (it[k] !== undefined && (!Array.isArray(it[k]) || it[k].some(s => !slots.includes(s)))) errors.push(`${where}: ${k} 는 슬롯 목록`);
  });
  for (const it of items) {
    if (!isObj(it)) continue;
    if (it.replaces !== undefined) {
      if (!isObj(it.replaces)) errors.push(`아이템 ${it.id}: replaces 는 { 슬롯: 아이템id }`);
      else for (const [s, id] of Object.entries(it.replaces)) { const t = ids.get(id); if (!t || t.slot !== s) errors.push(`아이템 ${it.id}: replaces.${s} 는 그 슬롯의 아이템이어야 함 (${id})`); }
    }
    if (it.variantOf !== undefined && !ids.has(it.variantOf)) errors.push(`아이템 ${it.id}: variantOf ${it.variantOf} 가 없음`);
  }
  const def = d.defaults;
  if (!isObj(def) || !isObj(def.items)) errors.push('defaults.items 가 필요함');
  else {
    for (const [s, id] of Object.entries(def.items)) { const t = ids.get(id); if (!slots.includes(s) || !t || t.slot !== s) errors.push(`defaults.items.${s}: ${id} 는 그 슬롯의 아이템이 아님`); }
    if (!(isObj(d.palettes) && d.palettes[def.palette])) errors.push(`defaults.palette ${def.palette} 가 없음`);
    if (!Number.isInteger(def.skin) || !Array.isArray(d.skins) || def.skin < 0 || def.skin >= d.skins.length) errors.push('defaults.skin 이 skins 범위 밖');
  }
  return errors;
}
