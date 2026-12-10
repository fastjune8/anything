// 로비 화면 — 보관함: 출전 무기 · 스킬 · 총기 스킨 · 외형 (매치 시작 전에 고른다)
import { WEAPONS } from '/shared/weapons.js';
import { ITEMS, PALETTES, SKINS } from '/shared/cosmetics.js';
import { lobby, net } from '../state.js';
import { loadout, gunSkin, outfit, equipOutfit, setOutfitChoice, setGunSkin } from '../loadout.js';
import { weaponArt, skinColors } from '../lobbyart.js';
import { createGunView } from '../lobbyview.js';
import { FREE_SKINS, SHOP_SKINS, RARITY, skinName, ownsSkin, fitsWeapon } from '/shared/shop.js';
import { skillsFor } from '/shared/skills.js';
import { $, esc } from '../util.js';
import { el, skinOf, setPage, locker } from './ui.js';
import { renderOutfitStage } from './outfitstage.js';
import { bannerEl } from '../lobbybanner.js';
import { BANNERS, ownsBanner, equippedBanner } from '/shared/banners.js';

// 이 무기에 고를 수 있는 스킨: 기본 프리셋 + 산 것 (도색은 그 무기 것만)
const mySkins = weaponId => [...FREE_SKINS, ...[...SHOP_SKINS.keys()].filter(id => (ownsSkin(lobby.me && lobby.me.owned, id) || (lobby.trialEnds?.[id] || 0) > Date.now()) && fitsWeapon(id, weaponId))];
const statRows = w => {
  const clamp = v => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
  return [
    ['피해', clamp(w.dmg * (w.pellets || 1) / 120), `${w.dmg}${w.pellets > 1 ? '×' + w.pellets : ''}`],
    ['연사', clamp(w.rpm / 900), String(w.rpm)],
    ['탄창', clamp(w.mag / 100), w.kind === 'melee' ? '-' : String(w.mag)],
    ['사거리', clamp(w.range / 400), String(w.range)],
    ['이동', clamp((w.move - 0.8) / 0.4), `${Math.round(w.move * 100)}%`],
  ].map(([k, p, v]) => `<div class="stat"><div class="top"><span class="k">${k}</span><span class="v">${esc(v)}</span></div><div class="bar"><i style="width:${p}"></i></div></div>`).join('');
};

// 3D 미리보기 (총 모델 .glb). WebGL 이 안 되거나 모델 생성에 실패하면 단순한 그림으로 대신한다
let gunView = null, view3d = true;
try { gunView = createGunView($('wCanvas'), $('stage')); } catch (e) { console.warn('로비 3D 미리보기를 쓸 수 없어 그림으로 대신합니다', e); view3d = false; }
const slotOf = id => (loadout.wire[1].id === id ? 1 : 0); // 스킬 표시용: 보조무기로 낀 무기면 보조 기준
function renderStage() {
  const w = WEAPONS.find(x => x.id === locker.weapon);
  if (!w) return;
  const skin = skinOf(w.id), c = skinColors(skin);
  $('wName').textContent = w.name; $('wCls').textContent = w.cls;
  $('wStats').innerHTML = statRows(w);
  $('stage').style.setProperty('--glow', `${c.core}38`);
  let ok = false;
  if (view3d && gunView) { try { gunView.show(w.id, skin); ok = true; } catch (e) { console.warn('3D 미리보기 실패', e); view3d = false; } }
  $('stage').classList.toggle('fallback', !ok);
  $('wArt').innerHTML = ok ? '' : weaponArt(w.id, c);
  const row = $('skinRow'), rowTop = row.scrollTop; row.replaceChildren();
  for (const name of mySkins(w.id)) {
    const k = skinColors(name);
    const b = el('button', `sw${name === skin ? ' on' : ''}`, `<i style="background:conic-gradient(${k.body} 0 34%, ${k.accent} 34% 67%, ${k.dark} 67% 100%)"></i>${esc(skinName(name))}`);
    b.type = 'button'; b.dataset.skin = name; b.setAttribute('aria-pressed', String(name === skin));
    b.onclick = () => setGunSkin(w.id, name);
    row.append(b);
  }
  const more = el('button', 'sw more', '+ 상점');
  more.type = 'button'; more.onclick = () => setPage('shop'); row.append(more);
  row.scrollTop = rowTop;
}
// 보관함: 위 탭(무기 · 캐릭터 외형 · 내 스킨). 무기는 목록에서 카드를 누르면 상세로 넘어간다
export function renderLoadout() {
  for (const b of $('lkTabs').children) { const on = b.dataset.kit === locker.kit; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  const detail = locker.kit === 'weapons' && !!locker.weapon;
  $('lkGrid').hidden = !(locker.kit === 'weapons' && !detail); $('lkDetail').hidden = !detail;
  $('lkOutfit').hidden = locker.kit !== 'outfit'; $('lkSkins').hidden = locker.kit !== 'skins'; $('lkBanners').hidden = locker.kit !== 'banners';
  renderOutfitStage();
  if (locker.kit === 'weapons') { if (detail) { renderStage(); renderSkills(); } else renderWeaponGrid(); }
  else if (locker.kit === 'skins') renderMySkins();
  else if (locker.kit === 'banners') renderMyBanners();
}

// 내 배너: 가진 것(기본 포함)만 보여 주고 여기서 바로 단다. 사는 곳은 상점
function renderMyBanners() {
  const box = $('lkBanners'); box.replaceChildren();
  const have = (lobby.me && lobby.me.banners) || [], cur = equippedBanner(have, lobby.me && lobby.me.banner);
  for (const b of BANNERS.values()) {
    if (!ownsBanner(have, b.id)) continue;
    const r = RARITY[b.rarity], on = cur === b.id;
    const card = el('div', `bncard${on ? ' on' : ''}`, `<b>${esc(b.name)}</b><div class="sm"><span style="color:${r.color}">${r.name}</span></div>`);
    const btn = el('button', 'buy equip', on ? '장착 중' : '장착'); btn.type = 'button'; btn.dataset.banner = b.id; btn.disabled = on;
    btn.onclick = () => { btn.disabled = true; net.send({ t: 'bequip', id: b.id }); };
    card.title = b.desc || b.name; card.prepend(bannerEl(b.id, 'pennant')); card.append(btn); box.append(card);
  }
  const more = el('button', 'btn', '+ 상점에서 배너 더 보기'); more.type = 'button'; more.onclick = () => setPage('shop'); box.append(more);
}

// 무기 목록 (카드). 여기서 장착하지 않는다 — 장착은 경기 전 선택 화면에서
function renderWeaponGrid() {
  const box = $('lkGrid'); box.replaceChildren();
  for (const w of WEAPONS) {
    const k = skinColors(skinOf(w.id));
    const b = el('button', 'wc', `<span class="wcl">${esc(w.cls)}</span><b>${esc(w.name)}</b><span class="wcm">스킨 ${mySkins(w.id).length} · 스킬 ${skillsFor(w, 0).length}</span><img src="/img/guns/${esc(w.id)}.png" alt="" style="--k1:${k.body};--k2:${k.accent}"><i aria-hidden="true">›</i>`);
    b.type = 'button'; b.dataset.weapon = w.id;
    b.title = `${w.name} — ${w.cls}: 피해 ${w.dmg}${w.pellets > 1 ? '×' + w.pellets : ''}, 분당 ${w.rpm}발, 탄창 ${w.kind === 'melee' ? '-' : w.mag}`;
    b.onclick = () => { locker.weapon = w.id; renderLoadout(); };
    box.append(b);
  }
}

// 스킬: 상세에서는 읽기만 한다 (이름 · 종류 · 설명)
function renderSkills() {
  const box = $('skillBox'); box.replaceChildren();
  const w = WEAPONS.find(x => x.id === locker.weapon), slot = slotOf(w.id), sks = skillsFor(w, slot);
  const kindOf = s => (s.type === 'active' ? `액티브${s.cd ? ` ${s.secondary && slot === 1 && s.secondary.cd ? s.secondary.cd : s.cd}초` : ''}` : '패시브');
  if (!sks.length) { box.append(el('p', 'skd', '이 무기는 아직 전용 스킬이 없습니다')); return; }
  for (const s of sks) box.append(el('div', 'skc', `<span class="skh"><b>${esc(s.name)}</b><small>${kindOf(s)}</small></span><span class="skdesc">${esc(s.desc)}</span>`));
}

// 카드용 3D 사진: 총 모델에 스킨을 입혀 한 번 찍어 두고 다시 쓴다 (3D 를 못 쓰면 그림으로)
const shots = new Map();
const skinLook = (wid, skin) => {
  const key = `${wid}|${skin}`;
  if (!shots.has(key)) { let url = null; if (view3d && gunView) { try { url = gunView.snapshot(wid, skin, 480, 270); } catch (e) { console.warn('스킨 3D 사진 실패', e); } } shots.set(key, url); }
  const url = shots.get(key);
  return url ? `<img src="${url}" alt="">` : weaponArt(wid, skinColors(skin));
};
// 내 스킨: 산 것과 체험 중인 스킨. 누르면 그 총(전용·도색은 그 무기, 나머지는 주무기)에 장착한다
function renderMySkins() {
  const box = $('lkSkins'); box.replaceChildren();
  const now = Date.now(), ids = lobby.me ? [...lobby.me.owned, ...Object.keys(lobby.trialEnds || {}).filter(id => (lobby.trialEnds[id] || 0) > now)].filter((id, i, a) => SHOP_SKINS.has(id) && a.indexOf(id) === i) : [];
  if (!ids.length) { box.append(el('p', 'dim', '아직 산 스킨이 없습니다. 경기를 하면 코인을 받고, 상점에서 살 수 있습니다.')); return; }
  for (const id of ids) {
    const s = SHOP_SKINS.get(id), w = WEAPONS.find(x => x.id === (s.weapon || loadout.wire[0].id)), on = gunSkin.choice[w.id] === id, art = skinLook(w.id, id), r = RARITY[s.rarity];
    const c = el('button', `mc${on ? ' on' : ''}`, `<span class="look">${art}</span><b>${esc(s.name)}</b><small>${esc(w.name)} · <span style="color:${r.color}">${r.name}</span></small><em>${on ? '장착 중' : '장착'}</em>`);
    c.type = 'button'; c.dataset.skin = id; c.disabled = on; c.onclick = () => setGunSkin(w.id, id);
    box.append(c);
  }
}
// 외형: 위 탭(피부 · 의상 색 · 아이템이 있는 칸) + 고르는 타일
const SLOT_NAMES = { hair: '헤어', upper: '상의', lower: '하의', head: '모자', acc1: '액세서리 1', acc2: '액세서리 2', back: '등', feet: '신발', hands: '장갑', waist: '허리' };
let otab = 'skin';
const paletteStyle = p => { const c = Object.values(PALETTES[p] || {}); return `linear-gradient(135deg, ${c[0] || '#444'} 0 34%, ${c[1] || c[0] || '#666'} 34% 67%, ${c[2] || c[0] || '#888'} 67%)`; };
export function renderOutfit() {
  const box = $('outfitBox'), tabs = $('outfitTabs'); box.replaceChildren(); tabs.replaceChildren();
  const c = outfit.choice;
  const cats = [['skin', '피부'], ['palette', '의상 색'], ...Object.entries(SLOT_NAMES).filter(([slot]) => [...ITEMS.values()].some(it => it.slot === slot))];
  if (!cats.some(([k]) => k === otab)) otab = 'skin';
  for (const [k, name] of cats) {
    const t = el('button', `otab${k === otab ? ' on' : ''}`, esc(name)); t.type = 'button'; t.dataset.cat = k; t.setAttribute('role', 'tab');
    t.onclick = () => { otab = k; renderOutfit(); }; tabs.append(t);
  }
  const tile = (name, bg, on, pick) => { const b = el('button', `otile${on ? ' on' : ''}`, `<i style="background:${bg}"></i><span>${esc(name)}</span>`); b.type = 'button'; b.onclick = pick; box.append(b); };
  if (otab === 'skin') SKINS.forEach((col, i) => tile(`피부 ${i + 1}`, Array.isArray(col) ? col[0] : col, c.skin === i, () => setOutfitChoice({ ...c, skin: i })));
  else if (otab === 'palette') for (const k of Object.keys(PALETTES)) tile(k, paletteStyle(k), c.palette === k, () => setOutfitChoice({ ...c, palette: k }));
  else {
    const items = [...ITEMS.values()].filter(it => it.slot === otab), cur = c.items[otab];
    tile('기본', '#2b2f38', cur === undefined, () => equipOutfit(otab, undefined));
    tile('없음', 'repeating-linear-gradient(45deg,#232733 0 6px,#1a1d26 6px 12px)', cur === null, () => equipOutfit(otab, null));
    for (const it of items) tile(it.name || it.id, '#39424e', cur === it.id, () => equipOutfit(otab, it.id));
  }
}
$('outfitReset').onclick = () => setOutfitChoice({ items: {} });
$('outfitRandom').onclick = () => {
  const pick = a => a[Math.floor(Math.random() * a.length)], items = {};
  for (const slot of Object.keys(SLOT_NAMES)) { const list = [...ITEMS.values()].filter(it => it.slot === slot); if (list.length) items[slot] = pick([undefined, ...list.map(it => it.id)]); }
  setOutfitChoice({ items, palette: pick(Object.keys(PALETTES)), skin: Math.floor(Math.random() * SKINS.length) });
};
for (const b of $('lkTabs').children) b.onclick = () => { locker.kit = b.dataset.kit; locker.weapon = null; renderLoadout(); };
$('lkBack').onclick = () => { locker.weapon = null; renderLoadout(); };
