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
  for (const slot of [0, 1]) { const n = (WEAPONS.find(x => x.id === loadout.wire[slot].id) || {}).name || ''; $(`kt${slot}`).textContent = n; $(`kt${slot}`).title = n; }
  $('ltLoadout').hidden = locker.kit !== 'loadout'; $('ltOutfit').hidden = locker.kit !== 'outfit';
  $('pgLocker').classList.toggle('outfit', locker.kit === 'outfit');
  renderOutfitStage();
  if (locker.kit !== 'loadout') return;
  renderStage(); renderWeaponList(); renderSkills();
}

// 무기 목록 (세로, 마우스 휠로 넘긴다). 다른 자리에서 쓰는 무기를 누르면 두 자리가 서로 바뀐다
function renderWeaponList() {
  const list = $('wList'), top = list.scrollTop; list.replaceChildren();
  const cur = loadout.wire[locker.slot], other = loadout.wire[1 - locker.slot];
  let onBtn = null;
  for (const w of WEAPONS) {
    const k = skinColors(skinOf(w.id)), mine = w.id === cur.id, theirs = w.id === other.id;
    const b = el('button', `w${mine ? ' on' : ''}${theirs ? ' other' : ''}`, `<i class="chip" style="background:linear-gradient(135deg, ${k.body} 0 50%, ${k.accent} 50% 100%)"></i><span class="wt"><b>${esc(w.name)}</b><small>${esc(w.cls)} · 이동 ${Math.round(w.move * 100)}%</small></span>${theirs ? `<em>${locker.slot ? '주무기' : '보조'}</em>` : ''}`);
    b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(mine));
    b.title = `${w.name} — ${w.cls}: 피해 ${w.dmg}${w.pellets > 1 ? '×' + w.pellets : ''}, 분당 ${w.rpm}발, 탄창 ${w.kind === 'melee' ? '-' : w.mag}, 달리며 사격 ${w.sprintFire ? 'O' : 'X'}, 슬라이딩 중 사격 ${w.slideFire ? 'O' : 'X'}${theirs ? ' (누르면 주무기·보조무기를 맞바꿈)' : ''}`;
    b.onclick = () => equip(locker.slot, w.id);
    if (mine) onBtn = b;
    list.append(b);
  }
  list.scrollTop = top;
  if (onBtn && (onBtn.offsetTop < top || onBtn.offsetTop + onBtn.offsetHeight > top + list.clientHeight)) onBtn.scrollIntoView({ block: 'nearest' }); // 고른 무기가 안 보이면 보이게
}

// 스킬: 칸에는 이름만 두고, 설명 전체는 아래 설명줄에 보여 준다 (칸에 올리거나 키로 이동하면 그 스킬 설명, 벗어나면 고른 스킬 설명)
function renderSkills() {
  const box = $('skillBox'); box.replaceChildren();
  const slot = locker.slot, cur = loadout.wire[slot], sks = skillChoices(slot);
  const kindOf = s => (s.type === 'active' ? `액티브${s.cd ? ` ${s.secondary && slot === 1 && s.secondary.cd ? s.secondary.cd : s.cd}초` : ''}` : '패시브');
  const row = el('div', 'srow', '<span>스킬</span>'), list = el('div', 'sklist'), detail = el('p', 'skd');
  const describe = s => { detail.innerHTML = s ? `<b>${esc(s.name)}</b><em>${kindOf(s)}</em>${esc(s.desc)}` : '이 무기는 아직 전용 스킬이 없습니다'; };
  const picked = sks.find(s => s.id === cur.skill);
  if (!sks.length) list.append(el('span', 'none', '전용 스킬 없음'));
  for (const s of sks) {
    const b = el('button', `skc${s.id === cur.skill ? ' on' : ''}`, `<b>${esc(s.name)}</b><small>${kindOf(s)}</small>`);
    b.type = 'button'; b.setAttribute('aria-pressed', String(s.id === cur.skill));
    b.onclick = () => setSkill(slot, s.id);
    for (const ev of ['mouseenter', 'focus']) b.addEventListener(ev, () => describe(s));
    for (const ev of ['mouseleave', 'blur']) b.addEventListener(ev, () => describe(picked));
    list.append(b);
  }
  describe(picked);
  row.append(list); box.append(row, detail);
}
export function renderOutfit() {
  const box = $('outfitBox'); box.replaceChildren();
  const c = outfit.choice;
  const sel = (label, options, value, on) => {
    const wrap = el('label', 'osel', `<span>${label}</span>`), s = el('select');
    for (const [v, t] of options) { const o = el('option'); o.value = v; o.textContent = t; if (v === value) o.selected = true; s.append(o); }
    s.onchange = () => on(s.value); wrap.append(s); box.append(wrap);
  };
  sel('의상 색', Object.keys(PALETTES).map(k => [k, k]), c.palette, v => setOutfitChoice({ ...c, palette: v }));
  sel('피부', SKINS.map((s, i) => [String(i), `피부 ${i + 1}`]), String(c.skin), v => setOutfitChoice({ ...c, skin: Number(v) }));
  const SLOT_NAMES = { hair: '헤어스타일', upper: '상의', lower: '하의', head: '모자', acc1: '액세서리 1', acc2: '액세서리 2', back: '등', feet: '신발', hands: '장갑', waist: '허리' };
  let any = false;
  for (const [slot, name] of Object.entries(SLOT_NAMES)) {
    const items = [...ITEMS.values()].filter(it => it.slot === slot);
    if (!items.length) continue;
    any = true;
    sel(name, [['', '기본'], ['-', '없음'], ...items.map(it => [it.id, it.name || it.id])], c.items[slot] === null ? '-' : c.items[slot] || '', v => equipOutfit(slot, v === '' ? undefined : v === '-' ? null : v));
  }
  if (!any) box.append(el('p', 'dim', '헤어·의상·액세서리 아이템은 스튜디오 옷장에서 등록하면 여기에 나옵니다.'));
}
for (const b of document.querySelectorAll('.kt')) b.onclick = () => { locker.kit = b.dataset.lt; if (b.dataset.slot !== undefined) locker.slot = Number(b.dataset.slot); renderLoadout(); };
