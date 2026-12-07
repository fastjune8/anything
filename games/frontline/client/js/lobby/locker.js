// 로비 화면 — 보관함: 출전 무기 · 스킬 · 총기 스킨 · 외형 (매치 시작 전에 고른다)
import { WEAPONS } from '/shared/weapons.js';
import { ITEMS, PALETTES, SKINS } from '/shared/cosmetics.js';
import { lobby } from '../state.js';
import { loadout, equip, setSkill, skillChoices, outfit, equipOutfit, setOutfitChoice, setGunSkin } from '../loadout.js';
import { weaponArt, skinColors } from '../lobbyart.js';
import { createGunView } from '../lobbyview.js';
import { FREE_SKINS, SHOP_SKINS, skinName, ownsSkin, fitsWeapon } from '/shared/shop.js';
import { $, esc } from '../util.js';
import { el, skinOf, setPage, locker } from './ui.js';
import { renderOutfitStage } from './outfitstage.js';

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
function renderStage() {
  const w = WEAPONS.find(x => x.id === loadout.wire[locker.slot].id);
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
export function renderLoadout() {
  for (const b of document.querySelectorAll('.kt')) b.classList.toggle('on', b.dataset.lt === 'outfit' ? locker.kit === 'outfit' : locker.kit === 'loadout' && Number(b.dataset.slot) === locker.slot);
  for (const slot of [0, 1]) {
    const id = loadout.wire[slot].id, n = (WEAPONS.find(x => x.id === id) || {}).name || '', sk = skillChoices(slot).find(s => s.id === loadout.wire[slot].skill);
    $(`kt${slot}`).textContent = n; $(`kt${slot}`).title = n;
    $(`ks${slot}`).textContent = `스킬 · ${sk ? sk.name : '없음'}`; $(`kg${slot}`).src = `/img/guns/${id}.png`;
  }
  $('koText').textContent = outfit.choice.palette;
  $('ltLoadout').hidden = locker.kit !== 'loadout'; $('ltOutfit').hidden = locker.kit !== 'outfit';
  $('pgLocker').classList.toggle('outfit', locker.kit === 'outfit');
  renderOutfitStage();
  if (locker.kit !== 'loadout') return;
  renderStage(); renderWeaponList(); renderSkills();
}

// 무기 목록 (가로, 마우스 휠로 넘긴다). 다른 자리에서 쓰는 무기를 누르면 두 자리가 서로 바뀐다
function renderWeaponList() {
  const list = $('wList'), left = list.scrollLeft; list.replaceChildren();
  const cur = loadout.wire[locker.slot], other = loadout.wire[1 - locker.slot];
  let onBtn = null;
  for (const w of WEAPONS) {
    const k = skinColors(skinOf(w.id)), mine = w.id === cur.id, theirs = w.id === other.id;
    const b = el('button', `w${mine ? ' on' : ''}${theirs ? ' other' : ''}`, `<i class="gico" style="--k1:${k.body};--k2:${k.accent}"><img src="/img/guns/${w.id}.png" alt=""></i><b>${esc(w.name)}</b>${theirs ? `<em>${locker.slot ? '주무기' : '보조'}</em>` : ''}`);
    b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(mine));
    b.title = `${w.name} — ${w.cls}: 피해 ${w.dmg}${w.pellets > 1 ? '×' + w.pellets : ''}, 분당 ${w.rpm}발, 탄창 ${w.kind === 'melee' ? '-' : w.mag}, 달리며 사격 ${w.sprintFire ? 'O' : 'X'}, 슬라이딩 중 사격 ${w.slideFire ? 'O' : 'X'}${theirs ? ' (누르면 주무기·보조무기를 맞바꿈)' : ''}`;
    b.onclick = () => equip(locker.slot, w.id);
    if (mine) onBtn = b;
    list.append(b);
  }
  $('wCount').textContent = `무기 선택 · ${WEAPONS.findIndex(w => w.id === cur.id) + 1} / ${WEAPONS.length}`;
  list.scrollLeft = left;
  if (onBtn && (onBtn.offsetLeft < left || onBtn.offsetLeft + onBtn.offsetWidth > left + list.clientWidth)) onBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // 고른 무기가 안 보이면 보이게
}

// 스킬: 칸마다 이름 · 종류 · 설명을 모두 보여 준다
function renderSkills() {
  const box = $('skillBox'); box.replaceChildren();
  const slot = locker.slot, cur = loadout.wire[slot], sks = skillChoices(slot);
  $('skillHead').textContent = `스킬 · ${slot ? 'E' : 'Q'}`;
  const kindOf = s => (s.type === 'active' ? `액티브${s.cd ? ` ${s.secondary && slot === 1 && s.secondary.cd ? s.secondary.cd : s.cd}초` : ''}` : '패시브');
  if (!sks.length) { box.append(el('p', 'skd', '이 무기는 아직 전용 스킬이 없습니다')); return; }
  for (const s of sks) {
    const b = el('button', `skc${s.id === cur.skill ? ' on' : ''}`, `<span class="skh"><b>${esc(s.name)}</b><small>${kindOf(s)}</small></span><span class="skdesc">${esc(s.desc)}</span>`);
    b.type = 'button'; b.setAttribute('aria-pressed', String(s.id === cur.skill));
    b.onclick = () => setSkill(slot, s.id);
    box.append(b);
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
for (const b of document.querySelectorAll('.kt')) b.onclick = () => { locker.kit = b.dataset.lt; if (b.dataset.slot !== undefined) locker.slot = Number(b.dataset.slot); renderLoadout(); };
